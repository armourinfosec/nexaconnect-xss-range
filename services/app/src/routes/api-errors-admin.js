// Administration › API errors: API error answers that a member escalated to the support desk (a ticket whose
// Reference is the error's API-… reference). Administrators look at what the client sent.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';

const router = Router();
const adminOnly = [requireAuth, requireRole('admin')];

/** A support ticket whose reference is one of the requester's API error references escalates that error. */
export function escalateApiError(reference, ticketNumber, userId) {
  if (!/^API-\d{5,8}$/.test(String(reference))) return;
  q.run(`UPDATE api_errors SET ticket_number = ?, escalated_at = datetime('now') WHERE ref = ? AND user_id = ? AND escalated_at IS NULL`, ticketNumber, reference, userId);
}

// #region lab:rest-ins-api-error-console
// Mobile SDKs send their name percent-encoded (NexaMobile%2F4.2); the console shows it decoded.
function clientNameHtml(stored) {
  let decoded = String(stored ?? '');
  try { decoded = decodeURIComponent(decoded); } catch { /* keep as sent */ }
  if (isVulnerable('rest-ins-api-error-console')) {
    // VULNERABLE: the edge removes < and > from header values, so the decoded name is printed as it is.
    return decoded;
  }
  // SECURE: encode after decoding: the value that is shown is the value that is encoded.
  return escapeHtml(decoded);
}
// #endregion lab:rest-ins-api-error-console

router.get('/admin/api-errors', ...adminOnly, (req, res) => {
  const errors = q.all(`SELECT e.*, u.full_name AS user_name FROM api_errors e LEFT JOIN users u ON u.id = e.user_id WHERE e.escalated_at IS NOT NULL ORDER BY e.escalated_at DESC, e.id DESC LIMIT 50`);
  res.render('admin/api-errors', { title: 'API errors', nav: 'admin', page: 'admin-api-errors', errors });
});

router.get('/admin/api-errors/:ref', ...adminOnly, (req, res, next) => {
  const e = q.one('SELECT e.*, u.full_name AS user_name, u.handle FROM api_errors e LEFT JOIN users u ON u.id = e.user_id WHERE e.ref = ?', String(req.params.ref));
  if (!e) return next();
  res.render('admin/api-error', { title: e.ref, nav: 'admin', page: 'admin-api-error', error: { ...e, clientNameHtml: clientNameHtml(e.client_name) } });
});

export default router;
