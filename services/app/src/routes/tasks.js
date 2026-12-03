// My tasks (client page on the REST API), task details with comments, and the weekly open-tasks report.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { fmt } from '../lib/format.js';
import { taskJson } from '../api/rest.js';

const router = Router();

router.get('/tasks', requireAuth, (req, res) => {
  res.render('tasks/index', { title: 'My tasks', nav: 'tasks', page: 'tasks' });
});

/** Turn http(s) URLs in comment text into links. Expects text that is already safe to place in HTML. */
function linkify(safeText) {
  return safeText.replace(/\bhttps?:\/\/[^\s<>"']+/g, (url) => `<a href="${url}" rel="nofollow noopener noreferrer">${url}</a>`).replace(/\n/g, '<br>');
}

// #region lab:rest-v1-task-comments
// Task comments are plain text: API v2 and the web form reject < and >. The page only adds links.
function commentHtml(body) {
  if (isVulnerable('rest-v1-task-comments')) {
    // VULNERABLE: the page trusts the API's plain-text rule and skips output encoding. Comments that arrive
    // through a path without that rule (API v1) are printed as HTML.
    return linkify(String(body));
  }
  // SECURE: encode at output, whatever wrote the comment, then add the links.
  return linkify(escapeHtml(body));
}
// #endregion lab:rest-v1-task-comments

router.get('/tasks/:id', requireAuth, (req, res, next) => {
  const row = q.one(
    `SELECT tk.*, p.code AS project_code, p.name AS project_name, (SELECT COUNT(*) FROM task_comments c WHERE c.task_id = tk.id) AS comment_count
       FROM tasks tk JOIN projects p ON p.id = tk.project_id WHERE tk.id = ?`, Number(req.params.id));
  if (!row) return next();
  const task = taskJson(row);
  const comments = q.all(
    `SELECT c.*, u.full_name, u.handle, u.avatar_color FROM task_comments c JOIN users u ON u.id = c.author_id
      WHERE c.task_id = ? ORDER BY c.created_at, c.id`, row.id).map((c) => ({ ...c, html: commentHtml(c.body) }));
  res.render('tasks/show', { title: task.title, nav: 'tasks', page: 'task', task, row, comments });
});

// #region lab:rest-batch-weekly-report
// The weekly report lists every open task and is stored as HTML, so it reads the same later.
function buildWeeklyTaskReportHtml(tasks) {
  const vulnerable = isVulnerable('rest-batch-weekly-report');
  // VULNERABLE: task titles "are plain text by API rule" (POST /tasks rejects < and >), so the generator
  // writes them into the report as they are.
  // SECURE: encode every value at the moment it is written into HTML.
  const cell = (value) => (vulnerable ? String(value ?? '') : escapeHtml(value ?? ''));
  const rows = tasks.map((t) => `<tr><td>${cell(t.title)}</td><td>${cell(t.project_code)}</td><td>${cell(t.assignee_name || 'Unassigned')}</td><td>${cell(fmt.statusLabel(t.status))}</td><td>${cell(t.due_date ? fmt.date(t.due_date) : '—')}</td></tr>`).join('');
  return `<table class="table"><thead><tr><th>Task</th><th>Project</th><th>Assignee</th><th>Status</th><th>Due</th></tr></thead><tbody>${rows}</tbody></table>`;
}
// #endregion lab:rest-batch-weekly-report

router.get('/reports/tasks', requireAuth, (req, res) => {
  const reports = q.all(`SELECT r.id, r.title, r.row_count, r.created_at, u.full_name AS generated_by_name FROM task_reports r JOIN users u ON u.id = r.generated_by ORDER BY r.created_at DESC, r.id DESC`);
  const openTasks = q.one(`SELECT COUNT(*) AS n FROM tasks WHERE status <> 'done'`).n;
  res.render('reports/tasks', { title: 'Weekly task report', nav: 'reports', page: 'task-reports', reports, openTasks });
});

router.post('/reports/tasks', requireAuth, (req, res) => {
  const tasks = q.all(
    `SELECT tk.*, p.code AS project_code, u.full_name AS assignee_name FROM tasks tk JOIN projects p ON p.id = tk.project_id
       LEFT JOIN users u ON u.id = tk.assignee_id WHERE tk.status <> 'done' ORDER BY p.code, tk.due_date, tk.id`);
  const title = `Open tasks — week of ${fmt.date(new Date().toISOString())}`;
  const info = q.run('INSERT INTO task_reports (title, generated_by, html, row_count) VALUES (?, ?, ?, ?)', title, req.user.id, buildWeeklyTaskReportHtml(tasks), tasks.length);
  res.redirect(`/reports/tasks/${info.lastInsertRowid}`);
});

router.get('/reports/tasks/:id', requireAuth, (req, res, next) => {
  const report = q.one(`SELECT r.*, u.full_name AS generated_by_name FROM task_reports r JOIN users u ON u.id = r.generated_by WHERE r.id = ?`, Number(req.params.id));
  if (!report) return next();
  res.render('reports/task-report', { title: report.title, nav: 'reports', page: 'task-report', report });
});

export default router;
