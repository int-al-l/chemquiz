// Sign in. With ODAN_ISSUER set the site uses OpenID Connect (authorization code + PKCE).
// Without it a demo form is shown instead, so the site can be tried before Odan gives access.
import {createHash, randomBytes} from 'node:crypto';
import type {FastifyInstance, FastifyReply, FastifyRequest} from 'fastify';
import * as oidc from 'openid-client';
import type {DB} from './db.ts';
import type {User} from './study.ts';

const SESSION_DAYS = 60;
const hash = (t: string) => createHash('sha256').update(t).digest('hex');
/** Only local paths, so the sign-in link cannot send people to another site. */
export const safePath = (p: unknown) => (typeof p === 'string' && /^\/(?![/\\])/.test(p) && !/[\x00-\x1f]/.test(p) ? p : '/');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

export function auth(app: FastifyInstance, db: DB, env: NodeJS.ProcessEnv) {
  const base = env.PUBLIC_URL ?? 'http://localhost:3000';
  const secure = base.startsWith('https:');
  const cookie = {path: '/', httpOnly: true, sameSite: 'lax' as const, secure};
  const demo = !env.ODAN_ISSUER;
  if (demo && env.NODE_ENV === 'production' && env.ALLOW_DEMO_SIGN_IN !== '1') throw new Error('Set ODAN_ISSUER, or ALLOW_DEMO_SIGN_IN=1 to open the site with the demo sign-in');

  const user = (req: FastifyRequest): User | null => {
    const t = req.cookies.sid;
    if (!t) return null;
    return (db.prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.hash = ? AND s.expires_at > ?').get(hash(t), Date.now()) as User) ?? null;
  };
  // Every device gets its own session, so signing in on one does not sign out another.
  const open = (reply: FastifyReply, who: {sub: string; name: string; email: string}) => {
    const name = who.name.trim().slice(0, 80) || 'User';
    db.prepare(`INSERT INTO users (sub, name, email, created_at) VALUES (?,?,?,?)
      ON CONFLICT (sub) DO UPDATE SET name = excluded.name, email = excluded.email`).run(who.sub, name, who.email, Date.now());
    const u = db.prepare('SELECT * FROM users WHERE sub = ?').get(who.sub) as User;
    const token = randomBytes(32).toString('base64url');
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(token), u.id, Date.now() + SESSION_DAYS * 86_400_000);
    reply.setCookie('sid', token, {...cookie, maxAge: SESSION_DAYS * 86_400});
    return u;
  };

  app.post('/auth/logout', (req, reply) => {
    if (req.cookies.sid) db.prepare('DELETE FROM sessions WHERE hash = ?').run(hash(req.cookies.sid));
    reply.clearCookie('sid', cookie).send({ok: true});
  });

  if (demo) {
    app.get('/auth/login', (req, reply) => {
      const to = safePath((req.query as {to?: string}).to);
      const ru = (req.query as {lang?: string}).lang === 'ru';
      const title = ru ? 'Демонстрационный вход' : 'Demo sign in';
      reply.type('text/html').send(`<!doctype html><html lang="${ru ? 'ru' : 'en'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<body style="font:16px Inter,Arial,sans-serif;max-width:360px;margin:15vh auto;padding:0 16px"><h1 style="font-size:24px">${title}</h1><p>${ru ? 'В демоверсии вход через Odan отключён. Введите любое имя. Пароль не нужен.' : 'This form stands in for Odan. Any name works, no password is needed.'}</p>
<form method="post" action="/auth/demo"><input type="hidden" name="to" value="${esc(to)}"><input type="hidden" name="lang" value="${ru ? 'ru' : 'en'}"><label>${ru ? 'Имя' : 'Name'}<br><input name="name" required maxlength="40" autofocus style="font:inherit;width:100%;box-sizing:border-box;height:48px;padding:0 14px;margin:6px 0 12px"></label>
<button style="font:inherit;font-weight:600;width:100%;height:52px;border:0;border-radius:10px;background:#ffbe5c">${ru ? 'Продолжить' : 'Continue'}</button></form>`);
    });
    app.post('/auth/demo', (req, reply) => {
      const b = req.body as {name?: string; to?: string; lang?: string};
      const name = String(b?.name ?? '').trim().slice(0, 40);
      if (!name) return reply.redirect('/auth/login?' + new URLSearchParams({lang: b?.lang === 'ru' ? 'ru' : 'en', to: safePath(b?.to)}));
      const id = name.toLowerCase();
      const u = open(reply, {sub: `demo:${id}`, name, email: ''});
      return reply.redirect(after(u, safePath(b.to)), 303);
    });
  } else {
    let config: Promise<oidc.Configuration> | null = null;
    const opts = env.ODAN_ISSUER!.startsWith('http://localhost') ? {execute: [oidc.allowInsecureRequests]} : undefined;
    const conf = () => (config ??= oidc.discovery(new URL(env.ODAN_ISSUER!), env.ODAN_CLIENT_ID!, env.ODAN_CLIENT_SECRET, undefined, opts)
      .catch((e) => { config = null; throw e; }));
    const redirect_uri = `${base}/auth/callback`;
    app.get('/auth/login', async (req, reply) => {
      try {
        const verifier = oidc.randomPKCECodeVerifier(), state = oidc.randomState(), nonce = oidc.randomNonce();
        const ui_locales = (req.query as {lang?: string}).lang === 'ru' ? 'ru' : 'en';
        const url = oidc.buildAuthorizationUrl(await conf(), {redirect_uri, ui_locales, scope: env.ODAN_SCOPE ?? 'openid profile email', state, nonce,
          code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256'});
        const to = safePath((req.query as {to?: string}).to);
        reply.setCookie('login', JSON.stringify({verifier, state, nonce, to}), {...cookie, path: '/auth', maxAge: 900});
        return reply.redirect(url.href);
      } catch (e) { req.log.error(e); return reply.redirect('/sign-in-error'); }
    });
    app.get('/auth/callback', async (req, reply) => {
      let saved: {verifier: string; state: string; nonce: string; to: string} | null = null;
      try { saved = JSON.parse(req.cookies.login ?? ''); } catch { /* no cookie */ }
      reply.clearCookie('login', {...cookie, path: '/auth'});
      const to = safePath(saved?.to);
      // The person pressed Cancel at Odan: no error, back to where they were.
      if ((req.query as {error?: string}).error === 'access_denied') return reply.redirect(to);
      try {
        if (!saved) throw new Error('No sign-in in progress');
        const t = await oidc.authorizationCodeGrant(await conf(), new URL(req.url, base), {pkceCodeVerifier: saved.verifier, expectedState: saved.state, expectedNonce: saved.nonce, idTokenExpected: true});
        const c = t.claims()!;
        const u = open(reply, {sub: `odan:${c.sub}`, name: String(c.name ?? c.preferred_username ?? c.given_name ?? ''), email: String(c.email ?? '')});
        return reply.redirect(after(u, to));
      } catch (e) { req.log.error(e); return reply.redirect(`/sign-in-error?to=${encodeURIComponent(to)}`); }
    });
  }
  return {user, demo};
}
/** The first sign-in asks for the number of new cards per day before anything else. */
const after = (u: User, to: string) => (u.new_per_day === null ? `/welcome?to=${encodeURIComponent(to)}` : to);
