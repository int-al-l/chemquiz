// Who is editing what right now. It is kept only in memory: a mark lives while the page keeps asking.
import type {FastifyInstance, FastifyReply, FastifyRequest} from 'fastify';
import type {User} from './study.ts';

type What = 'deck' | 'quiz';
interface Mark {user: number; name: string; avatar: number; item: string; until: number}
export const MARK_MS = 12_000;

export function presence(app: FastifyInstance, {need, open}: {
  need: (req: FastifyRequest, reply: FastifyReply) => User | null;
  /** When the thing was changed last, and whether this person may edit it; null if it is not open to them. */
  open: (kind: What, id: string, u: User) => {at: number; edit: boolean} | null;
}) {
  // One mark for a page: the same person can have the deck open on two devices.
  const marks = new Map<string, Map<string, Mark>>();
  const clear = (key: string) => {
    const list = marks.get(key), now = Date.now();
    if (!list) return;
    for (const [page, m] of list) if (m.until < now) list.delete(page);
    if (!list.size) marks.delete(key);
  };
  app.post('/api/presence', {schema: {body: {type: 'object', additionalProperties: false, required: ['kind', 'id', 'page'], properties: {
    kind: {enum: ['deck', 'quiz']}, id: {type: 'string', maxLength: 60}, page: {type: 'string', maxLength: 60}, item: {type: 'string', maxLength: 60}}}}}, (req, reply) => {
    const u = need(req, reply); if (!u) return;
    const b = req.body as {kind: What; id: string; page: string; item?: string};
    const thing = open(b.kind, b.id, u);
    if (!thing) return reply.code(404).send({error: 'Not found'});
    if (!thing.edit) return reply.send({at: thing.at, editing: []});
    const key = `${b.kind}:${b.id}`;
    clear(key);
    if (b.item) {
      if (!marks.has(key)) marks.set(key, new Map());
      marks.get(key)!.set(`${u.id}:${b.page}`, {user: u.id, name: u.name, avatar: u.avatar, item: b.item, until: Date.now() + MARK_MS});
    } else marks.get(key)?.delete(`${u.id}:${b.page}`);
    reply.send({at: thing.at, editing: [...marks.get(key)?.values() ?? []].filter((m) => m.user !== u.id).map(({item, name, avatar}) => ({item, name, avatar}))});
  });
  return {/** The person has left the group: their marks go at once. */ gone: (userId: number) => {
    for (const list of marks.values()) for (const [page, m] of list) if (m.user === userId) list.delete(page);
  }};
}
