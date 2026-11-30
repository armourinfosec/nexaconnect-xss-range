import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { fmt } from '../lib/format.js';

const router = Router();

router.get('/dashboard', requireAuth, (req, res) => {
  const uid = req.user.id;
  const myProjects = q.all(
    `SELECT p.*, t.name AS team_name, t.color AS team_color,
            (SELECT COUNT(*) FROM tasks WHERE project_id = p.id AND status <> 'done') AS open_tasks
       FROM projects p JOIN project_members pm ON pm.project_id = p.id
       LEFT JOIN teams t ON t.id = p.team_id
      WHERE pm.user_id = ? AND p.status <> 'completed'
      ORDER BY p.updated_at DESC LIMIT 5`, uid);
  const myTasks = q.all(
    `SELECT tk.*, p.code, p.name AS project_name FROM tasks tk JOIN projects p ON p.id = tk.project_id
      WHERE tk.assignee_id = ? AND tk.status <> 'done' ORDER BY tk.due_date LIMIT 6`, uid);
  const announcements = q.all(
    `SELECT a.*, t.name AS team_name, t.slug AS team_slug, u.full_name AS author_name
       FROM announcements a JOIN teams t ON t.id = a.team_id JOIN users u ON u.id = a.author_id
      WHERE a.team_id IN (SELECT team_id FROM team_members WHERE user_id = ?) OR a.pinned = 1
      ORDER BY a.pinned DESC, a.created_at DESC LIMIT 3`, uid);
  const kpis = {
    openTasks: q.one(`SELECT COUNT(*) AS n FROM tasks WHERE assignee_id = ? AND status <> 'done'`, uid).n,
    myTickets: q.one(`SELECT COUNT(*) AS n FROM tickets WHERE requester_id = ? AND status NOT IN ('resolved','closed')`, uid).n,
    activeProjects: q.one(`SELECT COUNT(*) AS n FROM projects WHERE status IN ('active','at_risk')`).n,
    atRisk: q.one(`SELECT COUNT(*) AS n FROM projects WHERE status = 'at_risk'`).n
  };
  res.render('dashboard', { title: 'Home', nav: 'dashboard', page: 'dashboard', myProjects, myTasks, announcements, kpis });
});

// Activity feed consumed by the dashboard widget.
router.get('/api/activity', requireAuth, (req, res) => {
  const rows = q.all(
    `SELECT a.id, a.verb, a.target_type, a.summary_html, a.created_at,
            u.full_name, u.handle, u.avatar_color
       FROM activity a JOIN users u ON u.id = a.actor_id
      ORDER BY a.created_at DESC, a.id DESC LIMIT 15`);
  res.json(rows.map((r) => ({
    id: r.id,
    actor: { name: r.full_name, handle: r.handle, color: r.avatar_color, initials: fmt.initials(r.full_name) },
    summary: r.summary_html,
    when: fmt.relative(r.created_at)
  })));
});

export default router;
