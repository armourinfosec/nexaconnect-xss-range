// Administration › Sync log: failed WS-Security sign-ins to the legacy sync services, and the weekly report an
// administrator builds from them (stored as HTML, like the other admin reports).
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { fmt } from '../lib/format.js';
import { SOAP_SERVICES } from './soap.js';

const router = Router();
const adminOnly = [requireAuth, requireRole('admin')];

// #region lab:soap-wsse-username
// The report lists every failed sign-in: which service and operation, the account name that was tried, and why.
function buildSyncReportHtml(failures) {
  const vulnerable = isVulnerable('soap-wsse-username');
  // VULNERABLE: the account names "come from our own sync log", so the generator writes them into the HTML as
  // they are. They were typed by whoever sent the request — signed in or not.
  // SECURE: every value is encoded when it is written into HTML.
  const cell = (value) => (vulnerable ? String(value ?? '') : escapeHtml(value ?? ''));
  const rows = failures.map((f) => `<tr><td>${cell(fmt.dateTime(f.created_at))}</td><td>${cell(f.service)}</td><td>${cell(f.operation)}</td><td>${cell(f.username || '(none)')}</td><td>${cell(f.reason)}</td><td>${cell(f.client_ip)}</td></tr>`).join('');
  return `<table class="table"><thead><tr><th>When</th><th>Service</th><th>Operation</th><th>Account name</th><th>Reason</th><th>Client</th></tr></thead><tbody>${rows || '<tr><td colspan="6">No failed sign-ins.</td></tr>'}</tbody></table>`;
}
// #endregion lab:soap-wsse-username

router.get('/admin/sync', ...adminOnly, (req, res) => {
  const failures = q.all('SELECT * FROM sync_failures ORDER BY created_at DESC, id DESC LIMIT 20');
  const reports = q.all(`SELECT r.id, r.title, r.row_count, r.created_at, u.full_name AS generated_by_name FROM sync_reports r JOIN users u ON u.id = r.generated_by ORDER BY r.created_at DESC, r.id DESC`);
  const counts = Object.fromEntries(SOAP_SERVICES.map((s) => [s.name, q.one('SELECT COUNT(*) AS n FROM sync_failures WHERE service = ?', s.name).n]));
  res.render('admin/sync', { title: 'Sync log', nav: 'admin', page: 'admin-sync', failures, reports, services: SOAP_SERVICES, counts });
});

router.post('/admin/sync/reports', ...adminOnly, (req, res) => {
  const failures = q.all(`SELECT * FROM sync_failures WHERE created_at >= datetime('now', '-7 days') ORDER BY created_at DESC, id DESC LIMIT 500`);
  const title = `Failed sync sign-ins — week of ${fmt.date(new Date().toISOString())}`;
  const info = q.run('INSERT INTO sync_reports (title, generated_by, html, row_count) VALUES (?, ?, ?, ?)', title, req.user.id, buildSyncReportHtml(failures), failures.length);
  res.redirect(`/admin/sync/reports/${info.lastInsertRowid}`);
});

router.get('/admin/sync/reports/:id', ...adminOnly, (req, res, next) => {
  const report = q.one('SELECT r.*, u.full_name AS generated_by_name FROM sync_reports r JOIN users u ON u.id = r.generated_by WHERE r.id = ?', Number(req.params.id));
  if (!report) return next();
  res.render('admin/sync-report', { title: report.title, nav: 'admin', page: 'admin-sync-report', report });
});

export default router;
