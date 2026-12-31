import {randomUUID} from 'node:crypto';
import {writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import type {FastifyInstance, FastifyReply, FastifyRequest} from 'fastify';
import {AI_MAX_QUESTIONS} from '../shared/ai.ts';
import {MAX_ANSWERS} from '../shared/test.ts';

type Preview = {user: number; expires: number; data: Buffer; ext: string; saved?: Promise<string>};
const MAX_BYTES = 48 * 1024 * 1024;
const TTL = 30 * 60_000;

// Preview images are private, bounded and short lived. Only accepted questions need permanent files.
export function photoStore(app: FastifyInstance, uploads: string,
    need: (req: FastifyRequest, reply: FastifyReply) => {id: number} | null) {
  const entries = new Map<string, Preview>();
  let bytes = 0;
  function prune() {
    for (const [path, p] of entries) {
      if (p.expires > Date.now() && bytes <= MAX_BYTES) break;
      entries.delete(path);
      bytes -= p.data.length;
    }
  }
  const timer = setInterval(prune, 60_000).unref();
  app.addHook('onClose', async () => { clearInterval(timer); entries.clear(); });
  app.get<{Params: {id: string}}>('/api/ai/photos/:id', (req, reply) => {
    const user = need(req, reply);
    if (!user) return;
    const p = entries.get('/api/ai/photos/' + req.params.id);
    if (!p || p.user !== user.id || p.expires <= Date.now()) return reply.code(404).send({error: 'No photo'});
    return reply.header('Cache-Control', 'private, no-store').type('image/' + (p.ext === 'jpg' ? 'jpeg' : p.ext)).send(p.data);
  });
  async function save(p: Preview) {
    const filename = randomUUID() + '.' + p.ext;
    await writeFile(join(uploads, filename), p.data, {flag: 'wx'});
    return '/uploads/' + filename;
  }
  app.post<{Body: {images: string[]}}>('/api/ai/photos', {schema: {body: {type: 'object', required: ['images'],
    properties: {images: {type: 'array', minItems: 1, maxItems: AI_MAX_QUESTIONS + MAX_ANSWERS,
      items: {type: 'string', pattern: '^/api/ai/photos/[a-f0-9-]{36}$'}}}}}}, async (req, reply) => {
    const user = need(req, reply);
    if (!user) return;
    const selected = new Map<string, Preview>();
    for (const path of req.body.images) {
      const p = entries.get(path);
      if (!p || p.user !== user.id || p.expires <= Date.now()) return reply.code(410).send({error: 'Preview expired'});
      selected.set(path, p);
    }
    const images: Record<string, string> = {};
    for (const [path, p] of selected) {
      // Reusing a preview is safe after a failed quiz save or two taps on the same button.
      p.saved ??= save(p).catch(e => { p.saved = undefined; throw e; });
      images[path] = await p.saved;
    }
    return {images};
  });
  return (user: number, data: Buffer, ext: string) => {
    const path = '/api/ai/photos/' + randomUUID();
    entries.set(path, {user, expires: Date.now() + TTL, data, ext});
    bytes += data.length;
    prune();
    return path;
  };
}
