// Recognition: nominations for the monthly recognition award. A member nominates a colleague and submits the
// nomination; administrators build the monthly recognition report from the submitted nominations.
import { Router } from 'express';
import { DomUtils, parseDocument } from 'htmlparser2';
import { q } from '../db/index.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { sanitizeRichText } from '../lib/sanitizers.js';

const router = Router();
const adminOnly = [requireAuth, requireRole('admin')];

const citationHtml = (n) => (n.citation_html ? sanitizeRichText(n.citation_html) : `<p>${escapeHtml(n.citation)}</p>`);

// #region lab:graphql-ins-recognition-report
/** A citation as the report shows it: the report's classes added to the citation's HTML. */
function reportCitation(n) {
  const doc = parseDocument(n.citation_html || `<p>${escapeHtml(n.citation)}</p>`);
  for (const el of DomUtils.findAll((e) => e.name === 'p' || e.name === 'a', doc.children)) {
    el.attribs.class = el.name === 'p' ? 'citation' : 'citation-link';
  }
  if (isVulnerable('graphql-ins-recognition-report')) {
    // VULNERABLE: the citation is parsed (entities decoded) and written back without encoding entities, so names
    // keep their accents in the report. Text the sanitiser kept as &lt;…&gt; is written back as markup.
    return DomUtils.getOuterHTML(doc, { encodeEntities: false });
  }
  // SECURE: the serialiser encodes text and attribute values, and the result is sanitised again.
  return sanitizeRichText(DomUtils.getOuterHTML(doc));
}
// #endregion lab:graphql-ins-recognition-report

router.get('/recognition', requireAuth, (req, res) => {
  const mine = q.all('SELECT n.*, u.full_name AS nominee_name FROM nominations n JOIN users u ON u.id = n.nominee_id WHERE n.nominator_id = ? ORDER BY n.id DESC', req.user.id);
  res.render('recognition/index', { title: 'Recognition', nav: 'recognition', page: 'recognition', mine, error: req.query.error || '' });
});

router.post('/recognition', requireAuth, (req, res) => {
  const nominee = q.one('SELECT id FROM users WHERE handle = ?', String(req.body.handle || '').trim().replace(/^@/, '').toLowerCase());
  const citation = String(req.body.citation || '').trim();
  if (!nominee || nominee.id === req.user.id) return res.redirect('/recognition?error=nominee');
  if (!citation || citation.length > 280 || /[<>]/.test(citation)) return res.redirect('/recognition?error=citation');
  const id = q.run('INSERT INTO nominations (nominator_id, nominee_id, citation) VALUES (?, ?, ?)', req.user.id, nominee.id, citation).lastInsertRowid;
  res.redirect(`/recognition/${id}`);
});

router.get('/recognition/:id', requireAuth, (req, res, next) => {
  const n = q.one('SELECT n.*, u.full_name AS nominee_name FROM nominations n JOIN users u ON u.id = n.nominee_id WHERE n.id = ? AND n.nominator_id = ?', Number(req.params.id), req.user.id);
  if (!n) return next();
  res.render('recognition/show', { title: `Nomination ${n.id}`, nav: 'recognition', page: 'nomination', n: { ...n, html: citationHtml(n) }, submitted: req.query.submitted === '1' });
});

router.post('/recognition/:id/submit', requireAuth, (req, res, next) => {
  const n = q.one('SELECT * FROM nominations WHERE id = ? AND nominator_id = ?', Number(req.params.id), req.user.id);
  if (!n) return next();
  if (n.status === 'draft') q.run(`UPDATE nominations SET status = 'submitted', submitted_at = datetime('now') WHERE id = ?`, n.id);
  res.redirect(`/recognition/${n.id}?submitted=1`);
});

router.get('/admin/recognition', ...adminOnly, (req, res) => {
  const nominations = q.all(`SELECT n.*, a.full_name AS nominee_name, b.full_name AS nominator_name FROM nominations n JOIN users a ON a.id = n.nominee_id JOIN users b ON b.id = n.nominator_id
                              WHERE n.status = 'submitted' ORDER BY n.submitted_at DESC, n.id DESC`);
  const reports = q.all('SELECT r.id, r.created_at, u.full_name AS built_by_name FROM recognition_reports r JOIN users u ON u.id = r.built_by ORDER BY r.id DESC LIMIT 10');
  res.render('admin/recognition', { title: 'Recognition', nav: 'admin', page: 'admin-recognition', tab: 'recognition', nominations, reports });
});

router.post('/admin/recognition', ...adminOnly, (req, res) => {
  const nominations = q.all(`SELECT n.*, a.full_name AS nominee_name FROM nominations n JOIN users a ON a.id = n.nominee_id WHERE n.status = 'submitted' ORDER BY a.full_name, n.id`);
  const html = nominations.map((n) => `<article class="recognition-entry"><h3>${escapeHtml(n.nominee_name)}</h3>${reportCitation(n)}</article>`).join('\n');
  const id = q.run('INSERT INTO recognition_reports (built_by, html) VALUES (?, ?)', req.user.id, html).lastInsertRowid;
  res.redirect(`/admin/recognition/${id}`);
});

router.get('/admin/recognition/:id', ...adminOnly, (req, res, next) => {
  const r = q.one('SELECT r.*, u.full_name AS built_by_name FROM recognition_reports r JOIN users u ON u.id = r.built_by WHERE r.id = ?', Number(req.params.id));
  if (!r) return next();
  res.render('admin/recognition-report', { title: `Recognition report ${r.id}`, nav: 'admin', page: 'admin-recognition-report', tab: 'recognition', r });
});

export default router;
