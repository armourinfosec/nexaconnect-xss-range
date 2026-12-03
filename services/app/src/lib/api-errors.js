// Error answers of the newer API endpoints. Each 4xx answer is logged with a reference the caller can quote to the
// support desk (API-10001, …); the reference also links to the error's page in Administration › API errors.
import { q } from '../db/index.js';

/** Header values as the edge passes them on: angle brackets removed, at most 120 characters. */
export function cleanHeader(value) {
  return String(value ?? '').replace(/[<>]/g, '').slice(0, 120);
}

export function apiFail(req, res, status, code, message, details) {
  const info = q.run('INSERT INTO api_errors (ref, user_id, method, path, status, code, message, client_name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
    `pending-${Date.now()}-${Math.random()}`, req.user?.id ?? null, req.method, req.originalUrl.split('?')[0].slice(0, 200), status, code, String(message).slice(0, 300),
    cleanHeader(req.get('x-client-name')));
  const ref = `API-${10000 + Number(info.lastInsertRowid)}`;
  q.run('UPDATE api_errors SET ref = ? WHERE id = ?', ref, info.lastInsertRowid);
  res.set('Link', `</admin/api-errors/${ref}>; rel="help"`);
  return res.status(status).json({ error: { code, message, ...(details ? { details } : {}), support_ref: ref } });
}
