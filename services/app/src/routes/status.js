// Status page (public, its own strict Content-Security-Policy), incident pages, and Administration › Reliability:
// the weekly reliability report, an SVG timeline of resolved incidents with their postmortems.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { sanitizeRichText } from '../lib/sanitizers.js';
import { fmt } from '../lib/format.js';

const router = Router();
const adminOnly = [requireAuth, requireRole('admin')];

export const STATUS_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";

// #region lab:rest-status-csp-callback
function incidentUpdateHtml(stored) {
  if (isVulnerable('rest-status-csp-callback')) {
    // VULNERABLE: updates are filtered when they are saved (no inline scripts, handlers or script URLs), and the page
    // sends script-src 'self', so the update is printed as stored: "anything left cannot run".
    return String(stored ?? '');
  }
  // SECURE: updates are sanitised with the rich-text policy at output; the CSP is defence in depth, not the fix.
  return sanitizeRichText(stored);
}
// #endregion lab:rest-status-csp-callback

router.get('/status', (req, res) => {
  const open = q.all(`SELECT * FROM incidents WHERE status <> 'resolved' ORDER BY created_at DESC, id DESC`);
  const recent = q.all(`SELECT * FROM incidents WHERE status = 'resolved' ORDER BY resolved_at DESC, id DESC LIMIT 5`);
  const shape = (i) => ({ ...i, updateHtml: incidentUpdateHtml(i.update_html), when: fmt.relative(i.created_at) });
  res.set('Content-Security-Policy', STATUS_CSP);
  res.render('status', { open: open.map(shape), recent: recent.map(shape), origin: `${req.protocol}://${req.get('host')}` });
});

router.get('/incidents/:id', requireAuth, (req, res, next) => {
  const i = q.one('SELECT i.*, u.full_name AS commander_name FROM incidents i JOIN users u ON u.id = i.commander_id WHERE i.id = ?', Number(req.params.id));
  if (!i) return next();
  res.render('incident', { title: i.title, nav: 'status', page: 'incident', incident: { ...i, updateHtml: sanitizeRichText(i.update_html), postmortemHtml: sanitizeRichText(i.postmortem_html) }, isCommander: i.commander_id === req.user.id, resolved: req.query.resolved === '1' });
});

router.post('/incidents/:id/resolve', requireAuth, (req, res, next) => {
  const i = q.one('SELECT * FROM incidents WHERE id = ?', Number(req.params.id));
  if (!i) return next();
  if (i.commander_id !== req.user.id) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: '' });
  q.run(`UPDATE incidents SET status = 'resolved', resolved_at = datetime('now') WHERE id = ?`, i.id);
  res.redirect(`/incidents/${i.id}?resolved=1`);
});

// #region lab:rest-ins-postmortem-svg
// The timeline is one SVG: a lane per resolved incident, with the postmortem summary as the lane's note.
function buildReliabilityHtml(incidents) {
  const vulnerable = isVulnerable('rest-ins-postmortem-svg');
  const lanes = incidents.map((i, n) => {
    const y = 30 + n * 60;
    // VULNERABLE: the postmortem was sanitised when it was saved, so it goes into the lane's note group as it is.
    // SECURE: the note is written as encoded text in an SVG <text> element; the full postmortem stays on its page.
    const note = vulnerable ? `<g class="note">${i.postmortem_html}</g>` : `<text class="note" x="220" y="${y + 18}">${escapeHtml(i.postmortem_html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120))}</text>`;
    return `<g class="lane"><rect x="10" y="${y}" width="200" height="40" rx="6"></rect><text x="20" y="${y + 24}">${escapeHtml(i.title)}</text>${note}</g>`;
  }).join('');
  return `<svg class="timeline" viewBox="0 0 800 ${Math.max(80, 40 + incidents.length * 60)}" role="img" aria-label="Resolved incidents">${lanes}</svg>`;
}
// #endregion lab:rest-ins-postmortem-svg

router.get('/admin/reliability', ...adminOnly, (req, res) => {
  const reports = q.all(`SELECT r.id, r.title, r.incident_count, r.created_at, u.full_name AS generated_by_name FROM reliability_reports r JOIN users u ON u.id = r.generated_by ORDER BY r.created_at DESC, r.id DESC`);
  const resolved = q.one(`SELECT COUNT(*) AS n FROM incidents WHERE status = 'resolved' AND resolved_at >= datetime('now', '-7 days')`).n;
  res.render('admin/reliability', { title: 'Reliability', nav: 'admin', page: 'admin-reliability', reports, resolved });
});

router.post('/admin/reliability', ...adminOnly, (req, res) => {
  const incidents = q.all(`SELECT * FROM incidents WHERE status = 'resolved' AND resolved_at >= datetime('now', '-7 days') ORDER BY resolved_at, id`);
  const title = `Reliability report — week of ${fmt.date(new Date().toISOString())}`;
  const info = q.run('INSERT INTO reliability_reports (title, generated_by, html, incident_count) VALUES (?, ?, ?, ?)', title, req.user.id, buildReliabilityHtml(incidents), incidents.length);
  res.redirect(`/admin/reliability/${info.lastInsertRowid}`);
});

router.get('/admin/reliability/:id', ...adminOnly, (req, res, next) => {
  const report = q.one('SELECT r.*, u.full_name AS generated_by_name FROM reliability_reports r JOIN users u ON u.id = r.generated_by WHERE r.id = ?', Number(req.params.id));
  if (!report) return next();
  res.render('admin/reliability-report', { title: report.title, nav: 'admin', page: 'admin-reliability-report', report });
});

export default router;
