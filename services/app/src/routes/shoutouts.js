// Shout-outs: short messages to the whole workspace. The feed is drawn by the page from the GraphQL API; shout-outs
// imported from the old intranet are listed below it once a team lead has approved the import.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { isTeamLead } from '../graphql/workspace.js';

const router = Router();

// #region lab:graphql-ins-introspection-import
function importedShoutoutHtml(text) {
  if (isVulnerable('graphql-ins-introspection-import')) {
    // VULNERABLE: imported shout-outs were checked for < and > when they were imported, so they are printed as stored.
    return text;
  }
  // SECURE: imported shout-outs are text, HTML-encoded at output.
  return escapeHtml(text);
}
// #endregion lab:graphql-ins-introspection-import

router.get('/shoutouts', requireAuth, (req, res) => {
  const imported = q.all(`SELECT s.*, u.full_name AS author_name FROM shoutouts s JOIN shoutout_imports i ON i.id = s.import_id JOIN users u ON u.id = s.author_id
                           WHERE i.status = 'approved' ORDER BY COALESCE(s.posted_on, s.created_at) DESC, s.id DESC LIMIT 30`)
    .map((s) => ({ ...s, textHtml: importedShoutoutHtml(s.text) }));
  res.render('shoutouts/index', { title: 'Shout-outs', nav: 'shoutouts', page: 'shoutouts', imported });
});

router.get('/shoutouts/imports/:id', requireAuth, (req, res, next) => {
  const imp = q.one('SELECT i.*, u.full_name AS owner_name FROM shoutout_imports i JOIN users u ON u.id = i.owner_id WHERE i.id = ?', Number(req.params.id));
  const lead = isTeamLead(req.user.id);
  if (!imp || (imp.owner_id !== req.user.id && !lead)) return next();
  const items = q.all('SELECT s.*, u.full_name AS author_name FROM shoutouts s JOIN users u ON u.id = s.author_id WHERE s.import_id = ? ORDER BY s.id', imp.id);
  res.render('shoutouts/import', { title: `Import ${imp.id}`, nav: 'shoutouts', page: 'shoutout-import', imp, items, canApprove: lead && imp.status === 'pending', approved: req.query.approved === '1' });
});

router.post('/shoutouts/imports/:id/approve', requireAuth, (req, res, next) => {
  const imp = q.one('SELECT * FROM shoutout_imports WHERE id = ?', Number(req.params.id));
  if (!imp) return next();
  if (!isTeamLead(req.user.id)) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: '' });
  if (imp.status === 'pending') q.run(`UPDATE shoutout_imports SET status = 'approved', approved_by = ? WHERE id = ?`, req.user.id, imp.id);
  res.redirect(`/shoutouts/imports/${imp.id}?approved=1`);
});

export default router;
