// Sign in. With ODAN_ISSUER set the site uses OpenID Connect (authorization code + PKCE).
// Without it a demo form is shown instead, so the site can be tried before Odan gives access.
import {createHash, randomBytes} from 'node:crypto';
import Database from 'better-sqlite3';
import type {FastifyInstance, FastifyReply, FastifyRequest} from 'fastify';
import * as oidc from 'openid-client';
import {FREE_AVATARS, starterAvatar} from '../shared/level.ts';
import type {DB} from './db.ts';
import type {User} from './study.ts';

const SESSION_DAYS = 60;
const hash = (t: string) => createHash('sha256').update(t).digest('hex');
/** Only local paths, so the sign-in link cannot send people to another site. */
export const safePath = (p: unknown) => (typeof p === 'string' && /^\/(?![/\\])/.test(p) && !/[\x00-\x1f]/.test(p) ? p : '/');
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

type LoginParams = {lang?: string; to?: string; avatar?: string};
const readAvatar = (value: unknown) => FREE_AVATARS.find(id => value === String(id) || value === id);
type Login = {verifier: string; state: string; nonce: string; to: string; avatar?: number; expires: number};
const LOGIN_SECONDS = 900;
const destination = (to: unknown) => {
  const path = safePath(to);
  return /^\/sign-in-error(?:[/?#]|$)/.test(path) ? '/' : path;
};
// The proxy forwards just one login cookie. A second tab must not overwrite
// the first tab's verifier or extend its original expiry.
function pendingLogins(raw?: string): Login[] {
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    // Accept an existing single-attempt cookie across an update.
    const entries = Array.isArray(data) ? data : [{...data, expires: Date.now() + LOGIN_SECONDS * 1000}];
    return entries.filter(x => x && Number.isFinite(x.expires) && x.expires > Date.now() &&
      [x.verifier, x.state, x.nonce].every(v => typeof v === 'string' && v.length > 0 && v.length <= 128));
  } catch { return []; }
}

// Provider messages, error causes and request URLs may contain credentials.
function failureReason(e: unknown) {
  if (e instanceof oidc.ResponseBodyError || e instanceof oidc.AuthorizationResponseError) {
    return ['invalid_grant', 'invalid_client', 'invalid_scope', 'invalid_request', 'login_required',
      'interaction_required', 'temporarily_unavailable', 'server_error'].includes(e.error) ? e.error : 'provider_error';
  }
  if (e instanceof oidc.ClientError && e.code) return e.code;
  if (e instanceof TypeError) return 'configuration_or_network';
  return 'unexpected_error';
}
function logFailure(req: FastifyRequest, stage: string, reason: string) {
  console.error(JSON.stringify({event: 'sso_error', time: new Date().toISOString(), requestId: req.id, stage, reason}));
}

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
  const open = (who: {sub: string; name: string; email: string}, guestAvatar?: number) => {
    const name = who.name.trim().slice(0, 80) || 'User';
    // Only the first sign-in inherits the browser's avatar. Recheck the cookie against the free list.
    db.prepare(`INSERT INTO users (sub, name, email, avatar, created_at) VALUES (?,?,?,?,?)
      ON CONFLICT (sub) DO UPDATE SET name = excluded.name, email = excluded.email`).run(who.sub, name, who.email, starterAvatar(guestAvatar), Date.now());
    const u = db.prepare('SELECT * FROM users WHERE sub = ?').get(who.sub) as User;
    const token = randomBytes(32).toString('base64url');
    db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?,?,?)').run(hash(token), u.id, Date.now() + SESSION_DAYS * 86_400_000);
    return {u, token};
  };
  const finish = (reply: FastifyReply, {u, token}: ReturnType<typeof open>, to: string) => {
    reply.setCookie('sid', token, {...cookie, maxAge: SESSION_DAYS * 86_400});
    return reply.redirect(to, demo ? 303 : 302);
  };

  app.post('/auth/logout', (req, reply) => {
    if (req.cookies.sid) db.prepare('DELETE FROM sessions WHERE hash = ?').run(hash(req.cookies.sid));
    reply.clearCookie('sid', cookie).send({ok: true});
  });

  if (demo) {
    app.get<{Querystring: LoginParams}>('/auth/login', (req, reply) => {
      const to = safePath(req.query.to);
      const ru = req.query.lang === 'ru';
      const avatar = readAvatar(req.query.avatar);
      const title = ru ? 'Демонстрационный вход' : 'Demo sign in';
      reply.type('text/html').send(`<!doctype html><html lang="${ru ? 'ru' : 'en'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>${title}</title>
<body style="font:16px Inter,Arial,sans-serif;max-width:360px;margin:15vh auto;padding:0 16px"><h1 style="font-size:24px">${title}</h1><p>${ru ? 'В демоверсии вход через Odan отключён. Введите любое имя. Пароль не нужен.' : 'This form stands in for Odan. Any name works, no password is needed.'}</p>
<form method="post" action="/auth/demo"><input type="hidden" name="to" value="${esc(to)}"><input type="hidden" name="lang" value="${ru ? 'ru' : 'en'}"><input type="hidden" name="avatar" value="${avatar ?? ''}"><label>${ru ? 'Имя' : 'Name'}<br><input name="name" required maxlength="40" autofocus style="font:inherit;width:100%;box-sizing:border-box;height:48px;padding:0 14px;margin:6px 0 12px"></label>
<button style="font:inherit;font-weight:600;width:100%;height:52px;border:0;border-radius:10px;background:#ffbe5c">${ru ? 'Продолжить' : 'Continue'}</button></form>`);
    });
    app.post('/auth/demo', (req, reply) => {
      const b = req.body as LoginParams & {name?: string};
      const name = String(b?.name ?? '').trim().slice(0, 40);
      const avatar = readAvatar(b?.avatar);
      if (!name) return reply.redirect('/auth/login?' + new URLSearchParams({lang: b?.lang === 'ru' ? 'ru' : 'en', to: safePath(b?.to), avatar: String(avatar ?? '')}));
      const id = name.toLowerCase();
      return finish(reply, open({sub: `demo:${id}`, name, email: ''}, avatar), safePath(b.to));
    });
  } else {
    // Odan's login page builds these links on the quiz origin. Both pages live on OdanChem.
    for (const path of ['/register', '/privacy-policy']) {
      app.get(path, (_req, reply) => reply.redirect('https://odanchem.org' + path));
    }

    let config: Promise<oidc.Configuration> | null = null;
    const opts = env.ODAN_ISSUER!.startsWith('http://localhost') ? {execute: [oidc.allowInsecureRequests]} : undefined;
    const conf = () => (config ??= oidc.discovery(new URL(env.ODAN_ISSUER!), env.ODAN_CLIENT_ID!, env.ODAN_CLIENT_SECRET, undefined, opts)
      .catch((e) => { config = null; throw e; }));
    const redirect_uri = `${base}/auth/callback`;
    const loginCookie = {...cookie, path: '/auth'};
    const savePending = (reply: FastifyReply, pending: Login[]) => {
      const entries = pending.slice(0, 4);
      // Keep the encoded value below the browser's cookie size limit.
      while (entries.length && encodeURIComponent(JSON.stringify(entries)).length > 3800) entries.pop();
      if (!entries.length) return reply.clearCookie('login', loginCookie);
      return reply.setCookie('login', JSON.stringify(entries), {...loginCookie, maxAge: LOGIN_SECONDS});
    };
    // Even in verbose mode, don't include callback query strings in access logs.
    app.get<{Querystring: LoginParams}>('/auth/login', {logLevel: 'warn'}, async (req, reply) => {
      try {
        const verifier = oidc.randomPKCECodeVerifier(), state = oidc.randomState(), nonce = oidc.randomNonce();
        const ui_locales = req.query.lang === 'ru' ? 'ru' : 'en';
        const url = oidc.buildAuthorizationUrl(await conf(), {redirect_uri, ui_locales, scope: env.ODAN_SCOPE ?? 'openid profile email', state, nonce,
          code_challenge: await oidc.calculatePKCECodeChallenge(verifier), code_challenge_method: 'S256'});
        const path = destination(req.query.to);
        const to = encodeURIComponent(path).length <= 3000 ? path : '/';
        const avatar = readAvatar(req.query.avatar);
        savePending(reply, [{verifier, state, nonce, to, avatar, expires: Date.now() + LOGIN_SECONDS * 1000}, ...pendingLogins(req.cookies.login)]);
        return reply.redirect(url.href);
      } catch (e) { logFailure(req, 'login', failureReason(e)); return reply.redirect('/sign-in-error'); }
    });
    // Share only identical requests while the one-time code is being redeemed.
    // Once settled, no token is retained here or reissued on a later visit.
    const inFlight = new Map<string, Promise<ReturnType<typeof open>>>();
    const exchange = async (url: URL, saved: Login) => {
      const t = await oidc.authorizationCodeGrant(await conf(), url, {pkceCodeVerifier: saved.verifier, expectedState: saved.state, expectedNonce: saved.nonce, idTokenExpected: true});
      const c = t.claims()!;
      return open({sub: `odan:${c.sub}`, name: String(c.name ?? c.preferred_username ?? c.given_name ?? ''), email: String(c.email ?? '')}, saved.avatar);
    };
    app.get('/auth/callback', {logLevel: 'warn'}, async (req, reply) => {
      const pending = pendingLogins(req.cookies.login);
      const {state, code, error} = req.query as {state?: string; code?: string; error?: string};
      const saved = pending.find(x => x.state === state);
      const to = destination((saved ?? pending[0])?.to);
      const fail = (stage: string, reason: string) => {
        logFailure(req, stage, reason);
        return reply.redirect(`/sign-in-error?to=${encodeURIComponent(to)}`);
      };
      try {
        if (saved) savePending(reply, pending.filter(x => x !== saved));
        if (error === 'access_denied') return reply.redirect(to);
        if (!saved) {
          // A reload after success has no matching attempt. Leave other tabs
          // alone and rely solely on a live session, never on this code.
          if (!error && typeof state === 'string' && state && typeof code === 'string' && code) {
            const current = user(req);
            if (current) return reply.redirect('/');
          }
          return fail('callback', pending.length ? 'state_mismatch' : req.cookies.login ? 'invalid_login' : 'missing_login');
        }
        if (!error && !code) return fail('callback', 'missing_code');
        const key = hash(JSON.stringify([req.url, saved.verifier, saved.nonce]));
        let session = inFlight.get(key);
        if (!session) {
          session = exchange(new URL(req.url, base), saved).finally(() => inFlight.delete(key));
          inFlight.set(key, session);
        }
        return finish(reply, await session, to);
      } catch (e) {
        if (e instanceof Database.SqliteError) return fail('session', 'storage_error');
        return fail(e instanceof oidc.AuthorizationResponseError ? 'callback' : 'exchange', failureReason(e));
      }
    });
  }
  return {user, demo};
}
