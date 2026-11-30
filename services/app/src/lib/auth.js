// Cookie sessions and CSRF protection.
import crypto from 'node:crypto';
import { q } from '../db/index.js';
import { config } from '../config.js';

export const SESSION_COOKIE = 'nc_session';

function token(bytes = 32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function createSession(res, userId, userAgent = '') {
  const id = token();
  const csrf = token(24);
  q.run(
    `INSERT INTO sessions (id, user_id, csrf_token, user_agent, expires_at)
     VALUES (?, ?, ?, ?, datetime('now', ?))`,
    id, userId, csrf, String(userAgent).slice(0, 200), `+${config.sessionTtlHours} hours`
  );
  q.run(`UPDATE users SET last_seen_at = datetime('now') WHERE id = ?`, userId);
  // HttpOnly: page scripts (including injected ones) cannot read the session.
  res.cookie(SESSION_COOKIE, id, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: config.sessionTtlHours * 3600 * 1000 });
}

export function destroySession(req, res) {
  const id = req.cookies?.[SESSION_COOKIE];
  if (id) q.run('DELETE FROM sessions WHERE id = ?', id);
  res.clearCookie(SESSION_COOKIE, { path: '/' });
}

/** Attach req.user / res.locals.user when a valid session cookie is present. */
export function loadSession(req, res, next) {
  const id = req.cookies?.[SESSION_COOKIE];
  req.user = null;
  if (id) {
    const row = q.one(
      `SELECT s.id AS session_id, s.csrf_token, u.*
         FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.id = ? AND s.expires_at > datetime('now')`,
      id
    );
    if (row) {
      req.csrfToken = row.csrf_token;
      delete row.password_hash;
      req.user = row;
    }
  }
  res.locals.user = req.user;
  res.locals.csrfToken = req.csrfToken || '';
  next();
}

export function requireAuth(req, res, next) {
  if (req.user) return next();
  if (req.path.startsWith('/api/')) return res.status(401).json({ error: 'Authentication required' });
  const nextUrl = req.originalUrl.startsWith('/') ? req.originalUrl : '/dashboard';
  return res.redirect(`/login?next=${encodeURIComponent(nextUrl)}`);
}

export function requireRole(...roles) {
  return (req, res, next) => {
    if (req.user && roles.includes(req.user.role)) return next();
    if (req.path.startsWith('/api/')) return res.status(403).json({ error: 'Forbidden' });
    return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: '' });
  };
}

/** Synchroniser-token CSRF check for state-changing requests. */
export function csrfProtect(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!req.user) return next(); // unauthenticated forms (login/register) have no session yet
  // Multipart bodies are parsed later by multer, so upload forms carry the
  // token in the query string instead.
  const supplied = String(req.get('x-csrf-token') || req.body?._csrf ||
    (req.is('multipart/form-data') ? req.query._csrf : '') || '');
  const expected = req.csrfToken || '';
  const ok = supplied.length === expected.length && supplied.length > 0 &&
    crypto.timingSafeEqual(Buffer.from(supplied), Buffer.from(expected));
  if (ok) return next();
  if (req.path.startsWith('/api/')) return res.status(403).json({ error: 'Invalid CSRF token' });
  return res.status(403).render('errors/forbidden', { title: 'Session expired', nav: '', message: 'Your session expired or the form was out of date. Please go back and try again.' });
}
