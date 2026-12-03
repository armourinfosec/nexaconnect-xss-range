// Administration › Report schedules: the scheduled e-mail reports created through ReportingService (SOAP).
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';

const router = Router();

// #region lab:soap-reporting-multiref
function scheduleNameHtml(name) {
  if (isVulnerable('soap-reporting-multiref')) {
    // VULNERABLE: ReportingService only accepts plain-text names, so the name is printed as stored.
    return name;
  }
  // SECURE: the name is HTML-encoded at output as well.
  return escapeHtml(name);
}
// #endregion lab:soap-reporting-multiref

router.get('/admin/report-schedules', requireAuth, requireRole('admin'), (req, res) => {
  const schedules = q.all(`SELECT s.*, u.full_name AS owner_name FROM report_schedules s JOIN users u ON u.id = s.owner_id ORDER BY s.created_at DESC, s.id DESC`)
    .map((s) => ({ ...s, nameHtml: scheduleNameHtml(s.name) }));
  res.render('admin/report-schedules', { title: 'Report schedules', nav: 'admin', page: 'admin-report-schedules', tab: 'report-schedules', schedules });
});

export default router;
