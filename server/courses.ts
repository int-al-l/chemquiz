import type {FastifyInstance, FastifyRequest, FastifyReply} from 'fastify';
import type {DB} from './db.ts';
import type {User} from './study.ts';
import type {Course, CourseCard, Reading} from '../shared/course.ts';

type Source = {name: string; edit: boolean; cards: CourseCard[]};
type RecordRow = {draft: string | null; live: string | null; revision: number};
function valid(course: Course, pool: Set<string>, publish: boolean) {
  const title = (s: string) => typeof s === 'string' && s.length <= 180 && (!publish || !!s.trim());
  const ids = new Set<string>();
  if (!course || !title(course.title) || !Array.isArray(course.blocks) || !course.blocks.length) return false;
  for (const b of course.blocks) {
    if (!b || typeof b.id !== 'string' || !/^[\w-]{1,80}$/.test(b.id) || ids.has(b.id) || !title(b.title)
      || typeof b.intro !== 'string' || b.intro.length > 3000 || !Array.isArray(b.cards) || (publish && !b.cards.length)) return false;
    ids.add(b.id);
    for (const card of b.cards) if (!pool.delete(card)) return false;
  }
  return true;
}

export function courseRoutes(app: FastifyInstance, db: DB,
  need: (req: FastifyRequest, reply: FastifyReply) => User | null,
  who: (req: FastifyRequest, reply: FastifyReply) => User | null,
  source: (kind: string, id: string, u: User | null, req: FastifyRequest) => Source | undefined) {
  app.route<{Params: {kind: string; id: string}; Body: {course: Course; action: string; revision: number; block: string; current: string; seen: string; guided: boolean}}>({
    method: ['GET','PUT','POST'], url: '/api/course/:kind/:id',
    handler(req, reply) {
      const {kind, id} = req.params;
      const path = '/' + kind + '/' + id;
      const u = req.method === 'GET' ? who(req, reply) : need(req, reply);
      if (reply.sent) return;
      const src = source(kind,id,u,req);
      if (!src) return reply.code(404).send({error:'Материал недоступен'});
      const row = db.prepare('SELECT * FROM courses WHERE path=?').get(path) as RecordRow | undefined;
      const revision = row?.revision ?? 0;
      const pool = new Set(src.cards.map(c => c.id));
      const parse = (s?: string | null) => {
        if (!s) return null;
        const course: Course = JSON.parse(s);
        for (const b of course.blocks) b.cards = b.cards.filter(c => pool.has(c));
        return course;
      };
      const live = parse(row?.live);
      if (live) live.blocks = live.blocks.filter(b => b.cards.length);
      const reading = db.prepare('SELECT * FROM course_reading WHERE user_id=? AND path=?').get(u?.id ?? 0,path) as (Omit<Reading,'seen'> & {seen:string}) | undefined;
      const seen: string[] = JSON.parse(reading?.seen ?? '[]');
      if (req.method === 'GET') return {...src, revision, live: live?.blocks.length ? live : null,
        draft: src.edit ? parse(row?.draft) : null, seen: seen.filter(c => pool.has(c)),
        current: reading?.current ?? null, block: reading?.block ?? null, guided: reading?.guided ?? 0};
      const data = req.body;
      const bad = () => reply.code(400).send({error:'Проверьте названия и состав блоков'});
      if (!u || !data) return bad();
      if (req.method === 'PUT') {
        if (!src.edit) return reply.code(403).send({error:'Только для автора'});
        if (revision !== data.revision) return reply.code(409).send({error:'Курс изменился. Обновите страницу'});
        const publish = data.action === 'publish';
        if (!valid(data.course,pool,publish)) return bad();
        const json = JSON.stringify(data.course);
        db.prepare(`INSERT INTO courses VALUES (?,?,?,?) ON CONFLICT(path) DO UPDATE SET
          draft=excluded.draft,live=excluded.live,revision=excluded.revision`)
          .run(path,publish ? null : json,publish ? json : row?.live ?? null,revision+1);
        return {revision:revision+1};
      }
      if (typeof data.guided === 'boolean') {
        db.prepare(`INSERT INTO course_reading(user_id,path,guided) VALUES(?,?,?)
          ON CONFLICT(user_id,path) DO UPDATE SET guided=excluded.guided`).run(u.id,path,Number(data.guided));
      } else {
        const ids = live?.blocks.find(b=>b.id===data.block)?.cards ?? (kind==='d' && !live && data.block==='all' ? [...pool] : []);
        if (!ids.includes(data.current) || (data.seen && !ids.includes(data.seen))) return bad();
        if (data.seen && !seen.includes(data.seen)) seen.push(data.seen);
        db.prepare(`INSERT INTO course_reading(user_id,path,seen,block,current,touched) VALUES(?,?,?,?,?,?)
          ON CONFLICT(user_id,path) DO UPDATE SET seen=excluded.seen,block=excluded.block,current=excluded.current,touched=excluded.touched`)
          .run(u.id,path,JSON.stringify(seen),data.block,data.current,Date.now());
      }
      return {ok:true};
    }
  });
  app.get('/api/course/recent',(req,reply)=>{
    const u = need(req,reply);
    if (!u) return;
    const rows = db.prepare('SELECT path FROM course_reading WHERE user_id=? AND touched>0 ORDER BY touched DESC LIMIT 10').all(u.id);
    return rows;
  });
}
