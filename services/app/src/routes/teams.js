import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { jsonForScript, str, escapeHtml } from '../lib/html.js';
import { filterAnnouncementHtml } from '../lib/sanitizers.js';
import { recordActivity } from '../lib/activity.js';
import { fmt } from '../lib/format.js';

const router = Router();

function loadTeam(slug) {
  return q.one('SELECT * FROM teams WHERE slug = ?', slug);
}

function membership(team, user) {
  return q.one('SELECT role FROM team_members WHERE team_id = ? AND user_id = ?', team.id, user.id);
}

router.get('/teams', requireAuth, (req, res) => {
  const teams = q.all(
    `SELECT t.*, (SELECT COUNT(*) FROM team_members WHERE team_id = t.id) AS member_count,
            (SELECT COUNT(*) FROM projects WHERE team_id = t.id AND status IN ('active','at_risk')) AS active_projects
       FROM teams t ORDER BY t.name`);
  const mine = new Set(q.all('SELECT team_id FROM team_members WHERE user_id = ?', req.user.id).map((r) => r.team_id));
  for (const t of teams) {
    t.mine = mine.has(t.id);
    t.preview = q.all(`SELECT u.full_name, u.avatar_color FROM team_members tm JOIN users u ON u.id = tm.user_id WHERE tm.team_id = ? LIMIT 5`, t.id);
  }
  res.render('teams/index', { title: 'Teams', nav: 'teams', page: 'teams', teams });
});

router.get('/teams/:slug', requireAuth, (req, res, next) => {
  const team = loadTeam(req.params.slug);
  if (!team) return next();
  const member = membership(team, req.user);
  const announcements = q.all(
    `SELECT a.*, u.full_name AS author_name, u.avatar_color, u.handle AS author_handle FROM announcements a JOIN users u ON u.id = a.author_id
      WHERE a.team_id = ? ORDER BY a.pinned DESC, a.created_at DESC`, team.id);
  const projects = q.all(`SELECT code, name, status, progress FROM projects WHERE team_id = ? ORDER BY status = 'completed', updated_at DESC`, team.id);
  const stats = {
    members: q.one('SELECT COUNT(*) AS n FROM team_members WHERE team_id = ?', team.id).n,
    openProjects: projects.filter((p) => ['active', 'at_risk'].includes(p.status)).length,
    openTasks: q.one(`SELECT COUNT(*) AS n FROM tasks tk JOIN projects p ON p.id = tk.project_id WHERE p.team_id = ? AND tk.status <> 'done'`, team.id).n,
    updatedLabel: fmt.relative(announcements[0]?.created_at || team.created_at)
  };
  res.render('teams/show', {
    title: team.name, nav: 'teams', page: 'team', team, member, announcements, projects,
    scopeJson: jsonForScript({ team: { name: team.name, slug: team.slug }, stats }),
    posted: req.query.posted === '1', updated: req.query.updated === '1'
  });
});

// Member directory used by the team page's people grid.
router.get('/api/teams/:slug/members', requireAuth, (req, res) => {
  const team = loadTeam(req.params.slug);
  if (!team) return res.status(404).json({ error: 'Not found' });
  const rows = q.all(
    `SELECT u.handle, u.full_name, u.job_title, u.bio, u.location, u.avatar_color, u.status_text, tm.role
       FROM team_members tm JOIN users u ON u.id = tm.user_id WHERE tm.team_id = ?
      ORDER BY tm.role = 'lead' DESC, u.full_name`, team.id);
  res.json(rows.map((r) => ({
    handle: r.handle, name: r.full_name, title: r.job_title, role: r.role, location: r.location,
    bio: r.bio.slice(0, 160), status: r.status_text, color: r.avatar_color, initials: fmt.initials(r.full_name)
  })));
});

router.post('/teams/:slug/announcements', requireAuth, (req, res, next) => {
  const team = loadTeam(req.params.slug);
  if (!team) return next();
  if (!membership(team, req.user)) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: 'teams', message: 'Only team members can post announcements.' });
  const title = str(req.body.title).trim().slice(0, 140);
  const body = filterAnnouncementHtml(str(req.body.body_html).slice(0, 8000));
  const pinned = req.body.pinned === 'on' && membership(team, req.user).role === 'lead' ? 1 : 0;
  if (title && body.trim()) {
    q.run('INSERT INTO announcements (team_id, author_id, title, body_html, pinned) VALUES (?, ?, ?, ?, ?)', team.id, req.user.id, title, body, pinned);
    recordActivity(req.user.id, 'announced', 'team', team.slug, `posted an announcement in <a href="/teams/${escapeHtml(team.slug)}">${escapeHtml(team.name)}</a>`);
  }
  res.redirect(`/teams/${team.slug}?posted=1`);
});

router.post('/teams/:slug/details', requireAuth, (req, res, next) => {
  const team = loadTeam(req.params.slug);
  if (!team) return next();
  const member = membership(team, req.user);
  if (!member || member.role !== 'lead') return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: 'teams', message: 'Only team leads can edit team details.' });
  const description = str(req.body.description).trim().slice(0, 400);
  q.run('UPDATE teams SET description = ? WHERE id = ?', description, team.id);
  res.redirect(`/teams/${team.slug}?updated=1`);
});

export default router;
