// Team handbooks: each team publishes a short handbook. Revisions are written through the REST API
// (POST /api/v2/teams/:slug/handbook/revisions); the team lead reviews and publishes them here. The handbook text
// may use {{ team.members }} and {{ team.projects }}, filled in by the page script.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { jsonForScript } from '../lib/html.js';

const router = Router();
const isLead = (teamId, userId) => !!q.one(`SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ? AND role = 'lead'`, teamId, userId);
const loadTeam = (slug) => q.one('SELECT * FROM teams WHERE slug = ?', String(slug));
const published = (teamId) => q.one(`SELECT r.*, u.full_name AS author_name FROM handbook_revisions r JOIN users u ON u.id = r.author_id
  WHERE r.team_id = ? AND r.published_at IS NOT NULL ORDER BY r.published_at DESC, r.id DESC LIMIT 1`, teamId);
const teamScope = (team) => ({
  team: {
    name: team.name,
    members: q.one('SELECT COUNT(*) AS n FROM team_members WHERE team_id = ?', team.id).n,
    projects: q.one(`SELECT COUNT(*) AS n FROM projects WHERE team_id = ? AND status IN ('active', 'at_risk')`, team.id).n
  }
});

router.get('/handbooks', requireAuth, (req, res) => {
  const teams = q.all('SELECT * FROM teams ORDER BY name').map((t) => ({ ...t, handbook: published(t.id) }));
  res.render('handbooks/index', { title: 'Handbooks', nav: 'handbooks', page: 'handbooks', teams });
});

router.get('/teams/:slug/handbook', requireAuth, (req, res, next) => {
  const team = loadTeam(req.params.slug);
  if (!team) return next();
  res.render('handbooks/show', {
    title: `${team.name} handbook`, nav: 'handbooks', page: 'handbook', team, revision: published(team.id),
    lead: isLead(team.id, req.user.id), scopeJson: jsonForScript(teamScope(team)), publishedNow: req.query.published === '1'
  });
});

router.get('/teams/:slug/handbook/revisions', requireAuth, (req, res, next) => {
  const team = loadTeam(req.params.slug);
  if (!team) return next();
  if (!isLead(team.id, req.user.id)) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: '' });
  const revisions = q.all('SELECT r.*, u.full_name AS author_name FROM handbook_revisions r JOIN users u ON u.id = r.author_id WHERE r.team_id = ? ORDER BY r.id DESC', team.id);
  res.render('handbooks/revisions', { title: `${team.name} handbook revisions`, nav: 'handbooks', page: 'handbook-revisions', team, revisions });
});

router.get('/teams/:slug/handbook/revisions/:id', requireAuth, (req, res, next) => {
  const team = loadTeam(req.params.slug);
  if (!team) return next();
  if (!isLead(team.id, req.user.id)) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: '' });
  const revision = q.one('SELECT r.*, u.full_name AS author_name FROM handbook_revisions r JOIN users u ON u.id = r.author_id WHERE r.id = ? AND r.team_id = ?', Number(req.params.id), team.id);
  if (!revision) return next();
  res.render('handbooks/revision', { title: `Revision #${revision.id}`, nav: 'handbooks', page: 'handbook-revision', team, revision });
});

router.post('/teams/:slug/handbook/revisions/:id/publish', requireAuth, (req, res, next) => {
  const team = loadTeam(req.params.slug);
  if (!team) return next();
  if (!isLead(team.id, req.user.id)) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: '' });
  const revision = q.one('SELECT * FROM handbook_revisions WHERE id = ? AND team_id = ?', Number(req.params.id), team.id);
  if (!revision) return next();
  q.run(`UPDATE handbook_revisions SET published_at = datetime('now') WHERE id = ?`, revision.id);
  res.redirect(`/teams/${team.slug}/handbook?published=1`);
});

export default router;
