// Administration › Standup digest: a weekly summary of everyone's standups, stored as HTML like the other admin
// reports.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { fmt } from '../lib/format.js';

const router = Router();
const adminOnly = [requireAuth, requireRole('admin')];

// #region lab:graphql-batch-digest
function buildDigestHtml(standups) {
  const vulnerable = isVulnerable('graphql-batch-digest');
  // VULNERABLE: standup text is "moderated by the API" (plain text only), so the digest writes it as it is.
  // SECURE: every value is encoded when it is written into HTML.
  const cell = (value) => (vulnerable ? String(value ?? '') : escapeHtml(value ?? ''));
  const rows = standups.map((s) => `<tr><td>${cell(s.full_name)}</td><td>${cell(fmt.date(s.created_at))}</td><td>${cell(s.yesterday)}</td><td>${cell(s.today)}</td><td>${cell(s.blockers || '—')}</td></tr>`).join('');
  return `<table class="table"><thead><tr><th>Who</th><th>Day</th><th>Yesterday</th><th>Today</th><th>Blockers</th></tr></thead><tbody>${rows || '<tr><td colspan="5">No standups this week.</td></tr>'}</tbody></table>`;
}
// #endregion lab:graphql-batch-digest

router.get('/admin/digest', ...adminOnly, (req, res) => {
  const digests = q.all(`SELECT d.id, d.title, d.row_count, d.created_at, u.full_name AS generated_by_name FROM standup_digests d JOIN users u ON u.id = d.generated_by ORDER BY d.created_at DESC, d.id DESC`);
  const thisWeek = q.one(`SELECT COUNT(*) AS n FROM standups WHERE created_at >= datetime('now', '-7 days')`).n;
  res.render('admin/digest', { title: 'Standup digest', nav: 'admin', page: 'admin-digest', digests, thisWeek });
});

router.post('/admin/digest', ...adminOnly, (req, res) => {
  const standups = q.all(`SELECT s.*, u.full_name FROM standups s JOIN users u ON u.id = s.author_id WHERE s.created_at >= datetime('now', '-7 days') ORDER BY s.created_at, s.id`);
  const title = `Standup digest — week of ${fmt.date(new Date().toISOString())}`;
  const info = q.run('INSERT INTO standup_digests (title, generated_by, html, row_count) VALUES (?, ?, ?, ?)', title, req.user.id, buildDigestHtml(standups), standups.length);
  res.redirect(`/admin/digest/${info.lastInsertRowid}`);
});

router.get('/admin/digest/:id', ...adminOnly, (req, res, next) => {
  const digest = q.one('SELECT d.*, u.full_name AS generated_by_name FROM standup_digests d JOIN users u ON u.id = d.generated_by WHERE d.id = ?', Number(req.params.id));
  if (!digest) return next();
  res.render('admin/digest-report', { title: digest.title, nav: 'admin', page: 'admin-digest-report', digest });
});

export default router;
