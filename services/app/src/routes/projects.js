import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml, str, truncate } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { sanitizeProjectDescription, sanitizeDocumentHtml, sanitizeRichText, htmlToText } from '../lib/sanitizers.js';
import { recordActivity, projectActivitySummary } from '../lib/activity.js';
import { notifyMentions } from '../lib/notify.js';
import { fmt } from '../lib/format.js';

const router = Router();
const STATUSES = ['planning', 'active', 'at_risk', 'on_hold', 'completed'];
const PRIORITIES = ['low', 'medium', 'high', 'critical'];

function loadProject(code) {
  return q.one(
    `SELECT p.*, t.name AS team_name, t.slug AS team_slug, t.color AS team_color,
            u.full_name AS owner_name, u.handle AS owner_handle, u.avatar_color AS owner_color
       FROM projects p LEFT JOIN teams t ON t.id = p.team_id JOIN users u ON u.id = p.owner_id
      WHERE p.code = ?`, code);
}

function canEdit(user, project) {
  if (user.role === 'admin' || project.owner_id === user.id) return true;
  return !!q.one(`SELECT 1 FROM project_members WHERE project_id = ? AND user_id = ? AND role IN ('owner','contributor')`, project.id, user.id);
}

function projectCounts(project) {
  return {
    comments: q.one('SELECT COUNT(*) AS n FROM comments WHERE project_id = ?', project.id).n,
    docs: q.one('SELECT COUNT(*) AS n FROM project_docs WHERE project_id = ?', project.id).n
  };
}

// #region lab:reflected-project-filter
function ownerFilterAttribute(owner) {
  if (isVulnerable('reflected-project-filter')) {
    // VULNERABLE: only angle brackets are encoded. Inside a quoted attribute
    // value the dangerous character is the quote itself.
    return owner.replace(/</g, '&lt;').replace(/>/g, '&gt;');
  }
  // SECURE: encode for a quoted attribute value (&, <, >, " and ').
  return escapeHtml(owner);
}
// #endregion lab:reflected-project-filter

router.get('/projects', requireAuth, (req, res) => {
  const status = STATUSES.includes(str(req.query.status)) ? str(req.query.status) : '';
  const owner = str(req.query.owner).trim().slice(0, 120);
  const sort = ['updated', 'due', 'name', 'progress'].includes(str(req.query.sort)) ? str(req.query.sort) : 'updated';
  const orderBy = { updated: 'p.updated_at DESC', due: 'p.due_date ASC', name: 'p.name COLLATE NOCASE ASC', progress: 'p.progress DESC' }[sort];
  const where = [];
  const params = [];
  if (status) { where.push('p.status = ?'); params.push(status); }
  if (owner) { where.push('(u.full_name LIKE ? OR u.handle LIKE ?)'); params.push(`%${owner}%`, `%${owner}%`); }
  const projects = q.all(
    `SELECT p.*, t.name AS team_name, t.color AS team_color, u.full_name AS owner_name, u.avatar_color, u.handle AS owner_handle,
            (SELECT COUNT(*) FROM tasks WHERE project_id = p.id AND status <> 'done') AS open_tasks,
            (SELECT COUNT(*) FROM comments WHERE project_id = p.id) AS comment_count
       FROM projects p LEFT JOIN teams t ON t.id = p.team_id JOIN users u ON u.id = p.owner_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${orderBy}`, ...params);
  const counts = Object.fromEntries(STATUSES.map((s) => [s, q.one('SELECT COUNT(*) AS n FROM projects WHERE status = ?', s).n]));
  res.render('projects/index', {
    title: 'Projects', nav: 'projects', page: 'projects', projects, status, owner, sort, counts,
    ownerAttr: ownerFilterAttribute(owner),
    nestedOnclickVulnerable: isVulnerable('context-nested-onclick')
  });
});

router.get('/projects/new', requireAuth, (req, res) => {
  const teams = q.all('SELECT id, name FROM teams ORDER BY name');
  res.render('projects/new', { title: 'New project', nav: 'projects', page: 'project-form', teams, error: '' });
});

router.post('/projects', requireAuth, (req, res) => {
  const name = str(req.body.name).trim().slice(0, 120);
  const teamId = Number(req.body.team_id) || null;
  if (!name) {
    const teams = q.all('SELECT id, name FROM teams ORDER BY name');
    return res.status(400).render('projects/new', { title: 'New project', nav: 'projects', page: 'project-form', teams, error: 'Give the project a name.' });
  }
  const last = q.one(`SELECT code FROM projects ORDER BY id DESC LIMIT 1`);
  const nextNumber = Number(String(last?.code || 'P-1000').slice(2)) + 1;
  const code = `P-${nextNumber}`;
  const description = sanitizeProjectDescription(str(req.body.description_html));
  const info = q.run(
    `INSERT INTO projects (code, name, team_id, owner_id, status, priority, description_html, start_date, due_date)
     VALUES (?, ?, ?, ?, 'planning', 'medium', ?, date('now'), ?)`,
    code, name, teamId, req.user.id, description, str(req.body.due_date) || null);
  q.run(`INSERT INTO project_members (project_id, user_id, role) VALUES (?, ?, 'owner')`, info.lastInsertRowid, req.user.id);
  recordActivity(req.user.id, 'created', 'project', code, projectActivitySummary('created', { code, name }));
  res.redirect(`/projects/${code}`);
});

// #region lab:rest-update-content-type
// Status updates are posted through the API (POST /api/v2/projects/:code/updates), which sanitises the rich
// text before storing it.
function projectUpdateHtml(storedHtml) {
  if (isVulnerable('rest-update-content-type')) {
    // VULNERABLE: stored update HTML is printed as-is, trusting the API's input step.
    return storedHtml;
  }
  // SECURE: sanitise again at output with the documented rich-text policy.
  return sanitizeRichText(storedHtml);
}
// #endregion lab:rest-update-content-type

router.get('/projects/:code', requireAuth, (req, res) => {
  const code = req.params.code;
  const project = loadProject(code);
  if (!project) {
    // #region lab:reflected-not-found
    let messageHtml;
    if (isVulnerable('reflected-not-found')) {
      // VULNERABLE: the identifier from the URL path is echoed into the error message.
      messageHtml = `No project matches the ID <strong>${code}</strong>. It may have been archived, or you may not have access.`;
    } else {
      // SECURE: encode the path value before it is placed into HTML.
      messageHtml = `No project matches the ID <strong>${escapeHtml(code)}</strong>. It may have been archived, or you may not have access.`;
    }
    // #endregion lab:reflected-not-found
    return res.status(404).render('errors/not-found', { title: 'Project not found', nav: 'projects', heading: 'Project not found', messageHtml, backHref: '/projects', backLabel: 'Back to projects' });
  }
  const tasks = q.all(
    `SELECT tk.*, u.full_name AS assignee_name, u.avatar_color FROM tasks tk LEFT JOIN users u ON u.id = tk.assignee_id
      WHERE tk.project_id = ? ORDER BY CASE tk.status WHEN 'in_progress' THEN 0 WHEN 'review' THEN 1 WHEN 'todo' THEN 2 ELSE 3 END, tk.due_date`, project.id);
  const members = q.all(
    `SELECT u.full_name, u.handle, u.job_title, u.avatar_color, pm.role FROM project_members pm JOIN users u ON u.id = pm.user_id
      WHERE pm.project_id = ? ORDER BY pm.role = 'owner' DESC, u.full_name`, project.id);
  const docs = q.all(`SELECT d.id, d.title, d.updated_at, u.full_name AS author_name FROM project_docs d JOIN users u ON u.id = d.author_id WHERE d.project_id = ? ORDER BY d.updated_at DESC`, project.id);
  const files = q.all(`SELECT public_id, name, mime_type, size_bytes, folder, created_at FROM files WHERE project_id = ? ORDER BY created_at DESC LIMIT 6`, project.id);
  const updates = q.all(
    `SELECT pu.*, u.full_name, u.handle, u.avatar_color FROM project_updates pu JOIN users u ON u.id = pu.author_id
      WHERE pu.project_id = ? ORDER BY pu.created_at DESC, pu.id DESC LIMIT 5`, project.id).map((u) => ({ ...u, html: projectUpdateHtml(u.body_html) }));
  res.render('projects/show', {
    title: project.name, nav: 'projects', page: 'project', project, tasks, members, docs, files, updates,
    counts: projectCounts(project), canEdit: canEdit(req.user, project), tab: 'overview'
  });
});

// Quick view data for the projects list.
router.get('/api/projects/:code/summary', requireAuth, (req, res) => {
  const project = loadProject(req.params.code);
  if (!project) return res.status(404).json({ error: 'Not found' });
  const taskStats = q.all(`SELECT status, COUNT(*) AS n FROM tasks WHERE project_id = ? GROUP BY status`, project.id);
  res.json({
    code: project.code, name: project.name, status: fmt.statusLabel(project.status), priority: project.priority,
    progress: project.progress, owner: project.owner_name, team: project.team_name, due: fmt.dueIn(project.due_date),
    summary: truncate(htmlToText(project.description_html), 220), tasks: Object.fromEntries(taskStats.map((r) => [r.status, r.n]))
  });
});

// ---------- Comments ----------

// #region lab:stored-project-comments
export function formatCommentBody(body) {
  const mention = /@([a-z0-9]+(?:\.[a-z0-9]+)*)/gi;
  if (isVulnerable('stored-project-comments')) {
    // VULNERABLE: mention links and line breaks are added to the raw comment
    // text, and the result is output as HTML.
    return body.replace(mention, '<a class="mention" href="/people/$1">@$1</a>').replace(/\n/g, '<br>');
  }
  // SECURE: encode the user's text first, then add only markup we generate.
  return escapeHtml(body).replace(mention, '<a class="mention" href="/people/$1">@$1</a>').replace(/\n/g, '<br>');
}
// #endregion lab:stored-project-comments

router.get('/projects/:code/comments', requireAuth, (req, res, next) => {
  const project = loadProject(req.params.code);
  if (!project) return next();
  const comments = q.all(
    `SELECT c.*, u.full_name, u.handle, u.avatar_color, u.job_title FROM comments c JOIN users u ON u.id = c.author_id
      WHERE c.project_id = ? ORDER BY c.created_at ASC, c.id ASC`, project.id)
    .map((c) => ({ ...c, bodyHtml: formatCommentBody(c.body) }));
  res.render('projects/comments', {
    title: `${project.name} · Comments`, nav: 'projects', page: 'project-comments', project, comments,
    counts: projectCounts(project), canEdit: canEdit(req.user, project), tab: 'comments', error: ''
  });
});

router.post('/projects/:code/comments', requireAuth, (req, res, next) => {
  const project = loadProject(req.params.code);
  if (!project) return next();
  const body = str(req.body.body).trim().slice(0, 4000);
  if (body) {
    q.run('INSERT INTO comments (project_id, author_id, body) VALUES (?, ?, ?)', project.id, req.user.id, body);
    q.run(`UPDATE projects SET updated_at = datetime('now') WHERE id = ?`, project.id);
    recordActivity(req.user.id, 'commented', 'project', project.code, projectActivitySummary('commented on', project));
    notifyMentions({ actor: req.user, text: body, title: project.name, link: `/projects/${project.code}/comments` });
  }
  res.redirect(`/projects/${project.code}/comments#latest`);
});

// ---------- Settings ----------

router.get('/projects/:code/settings', requireAuth, (req, res, next) => {
  const project = loadProject(req.params.code);
  if (!project) return next();
  if (!canEdit(req.user, project)) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: 'projects', message: 'Only project owners and contributors can change project settings.' });
  const teams = q.all('SELECT id, name FROM teams ORDER BY name');
  res.render('projects/settings', {
    title: `${project.name} · Settings`, nav: 'projects', page: 'project-form', project, teams,
    counts: projectCounts(project), canEdit: true, tab: 'settings', saved: req.query.saved === '1', statuses: STATUSES, priorities: PRIORITIES
  });
});

router.post('/projects/:code/settings', requireAuth, (req, res, next) => {
  const project = loadProject(req.params.code);
  if (!project) return next();
  if (!canEdit(req.user, project)) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: 'projects' });
  const name = str(req.body.name).trim().slice(0, 120) || project.name;
  const status = STATUSES.includes(str(req.body.status)) ? str(req.body.status) : project.status;
  const priority = PRIORITIES.includes(str(req.body.priority)) ? str(req.body.priority) : project.priority;
  const progress = Math.max(0, Math.min(100, Number(req.body.progress) || 0));
  const due = /^\d{4}-\d{2}-\d{2}$/.test(str(req.body.due_date)) ? str(req.body.due_date) : project.due_date;
  const description = sanitizeProjectDescription(str(req.body.description_html));
  q.run(`UPDATE projects SET name = ?, status = ?, priority = ?, progress = ?, due_date = ?, description_html = ?, updated_at = datetime('now') WHERE id = ?`,
    name, status, priority, progress, due, description, project.id);
  recordActivity(req.user.id, 'updated', 'project', project.code, projectActivitySummary('updated', { code: project.code, name }));
  res.redirect(`/projects/${project.code}/settings?saved=1`);
});

// ---------- Documents ----------

router.get('/projects/:code/docs/new', requireAuth, (req, res, next) => {
  const project = loadProject(req.params.code);
  if (!project) return next();
  if (!canEdit(req.user, project)) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: 'projects' });
  res.render('projects/doc-edit', { title: 'New document', nav: 'projects', page: 'project-form', project, doc: null, counts: projectCounts(project), canEdit: true, tab: 'docs' });
});

router.post('/projects/:code/docs', requireAuth, (req, res, next) => {
  const project = loadProject(req.params.code);
  if (!project) return next();
  if (!canEdit(req.user, project)) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: 'projects' });
  const title = str(req.body.title).trim().slice(0, 140) || 'Untitled document';
  const body = sanitizeDocumentHtml(str(req.body.body_html));
  const info = q.run('INSERT INTO project_docs (project_id, title, body_html, author_id) VALUES (?, ?, ?, ?)', project.id, title, body, req.user.id);
  recordActivity(req.user.id, 'published', 'doc', project.code, `published a document in <a href="/projects/${escapeHtml(project.code)}">${escapeHtml(project.name)}</a>`);
  res.redirect(`/projects/${project.code}/docs/${info.lastInsertRowid}`);
});

function loadDoc(project, id) {
  return q.one(`SELECT d.*, u.full_name AS author_name, u.avatar_color, u.handle AS author_handle FROM project_docs d JOIN users u ON u.id = d.author_id WHERE d.id = ? AND d.project_id = ?`, Number(id), project.id);
}

router.get('/projects/:code/docs/:docId', requireAuth, (req, res, next) => {
  const project = loadProject(req.params.code);
  const doc = project && loadDoc(project, req.params.docId);
  if (!doc) return next();
  const docs = q.all('SELECT id, title FROM project_docs WHERE project_id = ? ORDER BY title', project.id);
  res.render('projects/doc', { title: doc.title, nav: 'projects', page: 'project-doc', project, doc, docs, counts: projectCounts(project), canEdit: canEdit(req.user, project), tab: 'docs' });
});

router.get('/projects/:code/docs/:docId/edit', requireAuth, (req, res, next) => {
  const project = loadProject(req.params.code);
  const doc = project && loadDoc(project, req.params.docId);
  if (!doc) return next();
  if (!canEdit(req.user, project)) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: 'projects' });
  res.render('projects/doc-edit', { title: `Edit ${doc.title}`, nav: 'projects', page: 'project-form', project, doc, counts: projectCounts(project), canEdit: true, tab: 'docs' });
});

router.post('/projects/:code/docs/:docId', requireAuth, (req, res, next) => {
  const project = loadProject(req.params.code);
  const doc = project && loadDoc(project, req.params.docId);
  if (!doc) return next();
  if (!canEdit(req.user, project)) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: 'projects' });
  const title = str(req.body.title).trim().slice(0, 140) || doc.title;
  const body = sanitizeDocumentHtml(str(req.body.body_html));
  q.run(`UPDATE project_docs SET title = ?, body_html = ?, updated_at = datetime('now') WHERE id = ?`, title, body, doc.id);
  res.redirect(`/projects/${project.code}/docs/${doc.id}`);
});

export default router;
