import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { jsonForScript, str } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { fmt } from '../lib/format.js';

const router = Router();

export const REPORTS = {
  'delivery-throughput': { name: 'Delivery throughput', description: 'Work items opened vs closed per week across delivery teams.', teams: ['platform', 'product', 'design'] },
  'support-sla': { name: 'Support SLA', description: 'Ticket volume, resolution and customer satisfaction for the support desk.', teams: ['support'] },
  'project-health': { name: 'Project health', description: 'Cycle time and completion trends for every active project team.', teams: ['platform', 'product', 'design', 'support'] }
};
const RANGES = { '4w': 4, '8w': 8, '12w': 12 };

function reportRows(reportId, range) {
  const report = REPORTS[reportId];
  const weeks = RANGES[range] || 12;
  const placeholders = report.teams.map(() => '?').join(',');
  return q.all(
    `SELECT week_start, SUM(opened) AS opened, SUM(closed) AS closed, ROUND(AVG(cycle_time_hours), 1) AS cycle_time_hours, ROUND(AVG(csat), 2) AS csat
       FROM metrics_weekly WHERE team_slug IN (${placeholders})
      GROUP BY week_start ORDER BY week_start DESC LIMIT ?`, ...report.teams, weeks).reverse();
}

router.get('/reports', requireAuth, (req, res) => {
  const cards = Object.entries(REPORTS).map(([id, r]) => {
    const rows = reportRows(id, '12w');
    const max = Math.max(1, ...rows.map((x) => Math.max(x.opened, x.closed)));
    const last = rows[rows.length - 1] || {};
    return { id, ...r, rows, max, last };
  });
  res.render('reports/index', { title: 'Reports', nav: 'reports', page: 'reports', cards });
});

router.get('/api/reports/:id/data', requireAuth, (req, res) => {
  if (!REPORTS[req.params.id]) return res.status(404).json({ error: 'Unknown report' });
  res.json({ report: req.params.id, rows: reportRows(req.params.id, str(req.query.range)).map((r) => ({ ...r, label: fmt.shortDate(r.week_start) })) });
});

// #region lab:reflected-report-js-string
// The report builder passes its settings to the page script in a small
// inline configuration object.
function reportConfigScript(config) {
  if (isVulnerable('reflected-report-js-string')) {
    // VULNERABLE: quotes are backslash-escaped and angle brackets
    // HTML-encoded, but the backslash itself is not escaped.
    const jsString = (v) => "'" + String(v).replace(/'/g, "\\'").replace(/</g, '&lt;').replace(/>/g, '&gt;') + "'";
    return `var reportRequest = { report: ${jsString(config.report)}, title: ${jsString(config.title)}, range: ${jsString(config.range)} };`;
  }
  // SECURE: serialise data with a JSON encoder that is safe inside <script>.
  return `var reportRequest = ${jsonForScript(config)};`;
}
// #endregion lab:reflected-report-js-string

router.get('/reports/generate', requireAuth, (req, res) => {
  const report = REPORTS[str(req.query.report)] ? str(req.query.report) : 'delivery-throughput';
  const range = RANGES[str(req.query.range)] ? str(req.query.range) : '12w';
  const title = str(req.query.title).slice(0, 160) || REPORTS[report].name;
  res.render('reports/generate', {
    title: 'Report builder', nav: 'reports', page: 'report-builder', report, range, reportTitle: title, reports: REPORTS,
    configScript: reportConfigScript({ report, title, range })
  });
});

// #region lab:reflected-report-css
// Shared print views can be branded with an accent colour (?accent=1f6feb).
function accentStyle(accent) {
  if (isVulnerable('reflected-report-css')) {
    // VULNERABLE: removing ; { } stops someone adding CSS rules, but the
    // value is still written inside a <style> element, where "</style>"
    // ends the element and returns the parser to HTML.
    return `.report-brand { --accent: #${accent.replace(/[;{}]/g, '')}; }`;
  }
  // SECURE: values placed in CSS are validated against a strict format.
  const safe = /^[0-9a-f]{3}(?:[0-9a-f]{3})?$/i.test(accent) ? accent : '4f46e5';
  return `.report-brand { --accent: #${safe}; }`;
}
// #endregion lab:reflected-report-css

router.get('/reports/:id/print', requireAuth, (req, res, next) => {
  const report = REPORTS[req.params.id];
  if (!report) return next();
  const accent = str(req.query.accent, '4f46e5').slice(0, 200);
  const rows = reportRows(req.params.id, str(req.query.range) || '12w');
  const max = Math.max(1, ...rows.map((x) => Math.max(x.opened, x.closed)));
  res.render('reports/print', { title: `${report.name} · Print`, nav: 'reports', page: 'report-print', report, reportId: req.params.id, rows, max, accentCss: accentStyle(accent), accent });
});

router.get('/reports/custom', requireAuth, (req, res) => {
  res.render('reports/custom', { title: 'Custom metric', nav: 'reports', page: 'report-custom', reports: REPORTS });
});

export default router;
