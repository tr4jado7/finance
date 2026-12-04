import { scryptSync, randomBytes, timingSafeEqual } from 'node:crypto';
import { Router, type Request, type Response, type NextFunction } from 'express';
import { getSetting, setSetting, deleteSetting, bad, HttpError } from './db.ts';

const sessions = new Set<string>();
const COOKIE = 'fin_session';

const hash = (password: string, salt = randomBytes(16).toString('hex')) => `${salt}$${scryptSync(password, salt, 64).toString('hex')}`;
function verify(password: string, stored: string) {
  const [salt, h] = stored.split('$');
  const a = Buffer.from(h, 'hex'), b = scryptSync(password, salt, 64);
  return a.length === b.length && timingSafeEqual(a, b);
}
const tokenOf = (req: Request) => req.headers.cookie?.split(';').map((c) => c.trim().split('=')).find(([k]) => k === COOKIE)?.[1];
const authed = (req: Request) => { const t = tokenOf(req); return !!t && sessions.has(t); };
function startSession(res: Response) {
  const t = randomBytes(32).toString('hex');
  sessions.add(t);
  res.setHeader('Set-Cookie', `${COOKIE}=${t}; HttpOnly; SameSite=Strict; Path=/`);
}

export function requireAuth(req: Request, _res: Response, next: NextFunction) {
  if (!getSetting('password_hash') || authed(req)) return next();
  next(new HttpError(401, 'Sessão bloqueada. Informe a senha.'));
}

export const authRouter = Router();
authRouter.get('/status', (req, res) => {
  const required = !!getSetting('password_hash');
  res.json({ required, authenticated: !required || authed(req) });
});
authRouter.post('/login', (req, res) => {
  const stored = getSetting('password_hash');
  if (!stored) return res.json({ ok: true });
  if (typeof req.body?.password !== 'string' || !verify(req.body.password, stored)) throw new HttpError(401, 'Senha incorreta');
  startSession(res);
  res.json({ ok: true });
});
authRouter.post('/logout', (req, res) => {
  const t = tokenOf(req);
  if (t) sessions.delete(t);
  res.setHeader('Set-Cookie', `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`);
  res.json({ ok: true });
});
authRouter.post('/password', (req, res) => {
  const stored = getSetting('password_hash');
  const { current, password } = req.body ?? {};
  if (stored && (typeof current !== 'string' || !verify(current, stored))) throw bad('Senha atual incorreta');
  if (password === null) { deleteSetting('password_hash'); sessions.clear(); return res.json({ ok: true }); }
  if (typeof password !== 'string' || password.length < 4) throw bad('A senha precisa ter pelo menos 4 caracteres');
  setSetting('password_hash', hash(password));
  sessions.clear();
  startSession(res);
  res.json({ ok: true });
});
