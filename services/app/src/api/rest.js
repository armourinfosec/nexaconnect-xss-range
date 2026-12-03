// NexaConnect REST API: v2 (current, documented by /api/v2/openapi.json), the web client's internal endpoints
// (/api/v2/internal) and v1 (deprecated, still answering for the old mobile app).
//
// v2 operations are declared once in OPERATIONS and served both as routes and through POST /api/v2/batch.
// Each operation can have `prepare` (normalise the body, always run), `validate` (the API's input rules) and
// `run` (do the work and return { status, body }).
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { safeUrl, str } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { sanitizeRichText, htmlToText } from '../lib/sanitizers.js';
import { openApiDocument, internalOpenApiDocument } from './openapi.js';

const router = Router();

const ok = (body, status = 200) => ({ status, body });
const apiError = (status, code, message, details) => ({ status, body: { error: { code, message, ...(details ? { details } : {}) } } });
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TASK_STATUSES = ['todo', 'in_progress', 'review', 'done'];
const UPDATE_STATUSES = ['on_track', 'at_risk', 'off_track'];
const AVAILABILITY = ['available', 'busy', 'away', 'out_of_office'];

function originOf(req) {
  return `${req.protocol}://${req.get('host')}`;
}

// ---------- Shapes ----------

function personJson(u) {
  return {
    id: u.id, handle: u.handle, name: u.full_name, title: u.job_title, department: u.department, location: u.location,
    availability: { state: u.availability_state, until: u.availability_until || null, note: u.availability_note }
  };
}

function personRef(id) {
  const u = id ? q.one('SELECT id, handle, full_name FROM users WHERE id = ?', id) : null;
  return u ? { id: u.id, handle: u.handle, name: u.full_name } : null;
}

function projectJson(p) {
  const team = p.team_id ? q.one('SELECT slug FROM teams WHERE id = ?', p.team_id) : null;
  return { code: p.code, name: p.name, status: p.status, priority: p.priority, progress: p.progress, due: p.due_date || null, team: team?.slug || null };
}

function parseLabels(json) {
  try {
    const labels = JSON.parse(json || '[]');
    return Array.isArray(labels) ? labels.map(String) : [];
  } catch {
    return [];
  }
}

const TASK_SELECT = `SELECT tk.*, p.code AS project_code, p.name AS project_name,
       (SELECT COUNT(*) FROM task_comments c WHERE c.task_id = tk.id) AS comment_count
  FROM tasks tk JOIN projects p ON p.id = tk.project_id`;

export function taskJson(t) {
  return {
    id: t.id, title: t.title, status: t.status, due: t.due_date || null, labels: parseLabels(t.labels),
    project: { code: t.project_code, name: t.project_name }, assignee: personRef(t.assignee_id),
    comments: t.comment_count ?? 0, url: `/tasks/${t.id}`
  };
}

function loadTask(id) {
  return Number.isInteger(Number(id)) ? q.one(`${TASK_SELECT} WHERE tk.id = ?`, Number(id)) : null;
}

function commentJson(c) {
  return { id: c.id, body: c.body, author: personRef(c.author_id), client: c.client, created_at: c.created_at.replace(' ', 'T') + 'Z' };
}

function plainTextProblem(field, value, max) {
  if (typeof value !== 'string' || !value.trim()) return apiError(422, 'invalid_field', `${field} is required and must be a string`);
  if (value.length > max) return apiError(422, 'invalid_field', `${field} must be at most ${max} characters`);
  if (/[<>]/.test(value)) return apiError(422, 'invalid_field', `${field} must be plain text (no < or >)`);
  return null;
}

// ---------- Activity cursors ----------

/** Cursors are base64url-encoded JSON: {"v":1,"before":"<ISO time>","team":"<slug>"|null}. */
export function encodeCursor(state) {
  return Buffer.from(JSON.stringify({ v: 1, before: state.before, team: state.team || null })).toString('base64url');
}

export function decodeCursor(cursor) {
  try {
    const state = JSON.parse(Buffer.from(String(cursor), 'base64url').toString('utf8'));
    return isObject(state) ? state : null;
  } catch {
    return null;
  }
}

const ISO_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;
const toSqlTime = (iso) => iso.replace('T', ' ').replace(/(\.\d{3})?Z$/, '');
const toIsoTime = (sql) => sql.replace(' ', 'T') + 'Z';

export function activityPage({ before, team, limit = 10 }) {
  const params = [];
  let where = '1 = 1';
  if (before) { where += ' AND a.created_at < ?'; params.push(ISO_TIME.test(before) ? toSqlTime(before) : String(before)); }
  if (team) {
    where += ' AND a.actor_id IN (SELECT tm.user_id FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE t.slug = ?)';
    params.push(team);
  }
  const rows = q.all(
    `SELECT a.id, a.summary_html, a.created_at, u.id AS uid, u.handle, u.full_name, u.avatar_color
       FROM activity a JOIN users u ON u.id = a.actor_id WHERE ${where} ORDER BY a.created_at DESC, a.id DESC LIMIT ?`, ...params, limit + 1);
  const page = rows.slice(0, limit);
  const more = rows.length > limit;
  return {
    items: page,
    next: more ? encodeCursor({ before: toIsoTime(page[page.length - 1].created_at), team }) : null
  };
}

// ---------- Operations ----------

const SORTABLE = { due: 'tk.due_date', title: 'tk.title', status: 'tk.status', project: 'p.code', created: 'tk.created_at' };

const OPERATIONS = [
  {
    method: 'GET', path: '/me',
    run: (ctx) => ok(personJson(q.one('SELECT * FROM users WHERE id = ?', ctx.user.id)))
  },
  {
    method: 'PUT', path: '/me/availability',
    validate(ctx) {
      const a = ctx.body.availability;
      if (!isObject(a)) return apiError(422, 'invalid_body', 'availability is required and must be an object: {"availability": {"state": …, "until": …, "note": …}}');
      if (!AVAILABILITY.includes(a.state)) return apiError(422, 'invalid_field', `availability.state must be one of ${AVAILABILITY.join(', ')}`);
      if (a.until !== undefined && a.until !== null && !(typeof a.until === 'string' && DATE.test(a.until))) return apiError(422, 'invalid_field', 'availability.until must be a date (YYYY-MM-DD) or null');
      if (a.note !== undefined && (typeof a.note !== 'string' || a.note.length > 140)) return apiError(422, 'invalid_field', 'availability.note must be a string of at most 140 characters');
      return null;
    },
    run(ctx) {
      const a = isObject(ctx.body.availability) ? ctx.body.availability : {};
      q.run('UPDATE users SET availability_state = ?, availability_until = ?, availability_note = ? WHERE id = ?',
        AVAILABILITY.includes(a.state) ? a.state : 'available', typeof a.until === 'string' ? a.until.slice(0, 10) : null, str(a.note).slice(0, 140), ctx.user.id);
      return ok(personJson(q.one('SELECT * FROM users WHERE id = ?', ctx.user.id)));
    }
  },
  {
    method: 'GET', path: '/people',
    run(ctx) {
      const department = str(ctx.query.department);
      const rows = department ? q.all('SELECT * FROM users WHERE department = ? ORDER BY full_name', department) : q.all('SELECT * FROM users ORDER BY full_name');
      return ok({ data: rows.map(personJson) });
    }
  },
  {
    method: 'GET', path: '/people/:handle',
    run(ctx) {
      const u = q.one('SELECT * FROM users WHERE handle = ?', ctx.params.handle);
      return u ? ok(personJson(u)) : apiError(404, 'not_found', 'No member with that handle');
    }
  },
  {
    method: 'GET', path: '/projects',
    run(ctx) {
      const status = str(ctx.query.status);
      const rows = status ? q.all('SELECT * FROM projects WHERE status = ? ORDER BY code', status) : q.all('SELECT * FROM projects ORDER BY code');
      return ok({ data: rows.map(projectJson) });
    }
  },
  {
    method: 'GET', path: '/projects/:code',
    run(ctx) {
      const p = q.one('SELECT * FROM projects WHERE code = ?', ctx.params.code);
      if (p) return ok(projectJson(p));
      // #region lab:rest-project-error-html
      if (isVulnerable('rest-project-error-html')) {
        // VULNERABLE: the legacy "not found" helper answers with a string. Express sends a string body as
        // text/html, so the project code from the path is parsed as HTML when the URL is opened in a browser.
        return { status: 404, html: `<h1>Not found</h1><p>Project <b>${ctx.params.code}</b> does not exist or was archived.</p>`, body: { error: { code: 'not_found', message: 'Project not found' } } };
      }
      // SECURE: errors are JSON like every other answer (application/json, nosniff); the value stays data.
      return apiError(404, 'not_found', 'Project not found', { code: ctx.params.code });
      // #endregion lab:rest-project-error-html
    }
  },
  {
    method: 'GET', path: '/projects/:code/updates',
    run(ctx) {
      const p = q.one('SELECT id FROM projects WHERE code = ?', ctx.params.code);
      if (!p) return apiError(404, 'not_found', 'Project not found');
      const rows = q.all('SELECT * FROM project_updates WHERE project_id = ? ORDER BY created_at DESC, id DESC', p.id);
      return ok({ data: rows.map((u) => ({ id: u.id, status: u.status, body_html: u.body_html, author: personRef(u.author_id), created_at: toIsoTime(u.created_at) })) });
    }
  },
  {
    method: 'POST', path: '/projects/:code/updates',
    // #region lab:rest-update-content-type
    prepare(ctx) {
      if (isVulnerable('rest-update-content-type')) {
        // VULNERABLE: the rich-text sanitizer was written as part of the JSON schema step, so it only runs for
        // JSON bodies. The endpoint also accepts form bodies (the old mobile client posts forms), and those
        // reach the database as typed.
        if (/^application\/json\b/i.test(ctx.contentType)) ctx.body.body = sanitizeRichText(str(ctx.body.body));
        return;
      }
      // SECURE: sanitise after parsing, whatever the content type was.
      ctx.body.body = sanitizeRichText(str(ctx.body.body));
    },
    // #endregion lab:rest-update-content-type
    validate(ctx) {
      if (typeof ctx.body.body !== 'string' || !ctx.body.body.trim()) return apiError(422, 'invalid_field', 'body is required');
      if (ctx.body.body.length > 4000) return apiError(422, 'invalid_field', 'body must be at most 4000 characters');
      if (ctx.body.status !== undefined && !UPDATE_STATUSES.includes(ctx.body.status)) return apiError(422, 'invalid_field', `status must be one of ${UPDATE_STATUSES.join(', ')}`);
      return null;
    },
    run(ctx) {
      const p = q.one('SELECT id FROM projects WHERE code = ?', ctx.params.code);
      if (!p) return apiError(404, 'not_found', 'Project not found');
      const status = UPDATE_STATUSES.includes(ctx.body.status) ? ctx.body.status : 'on_track';
      const info = q.run('INSERT INTO project_updates (project_id, author_id, status, body_html) VALUES (?, ?, ?, ?)', p.id, ctx.user.id, status, str(ctx.body.body).slice(0, 4000));
      const u = q.one('SELECT * FROM project_updates WHERE id = ?', info.lastInsertRowid);
      return ok({ id: u.id, status: u.status, body_html: u.body_html, author: personRef(u.author_id), created_at: toIsoTime(u.created_at) }, 201);
    }
  },
  {
    method: 'GET', path: '/tasks',
    run(ctx) {
      const where = [];
      const params = [];
      const assignee = str(ctx.query.assignee, 'me');
      if (assignee === 'me') { where.push('tk.assignee_id = ?'); params.push(ctx.user.id); }
      else if (assignee !== 'all') { where.push('tk.assignee_id = (SELECT id FROM users WHERE handle = ?)'); params.push(assignee); }
      if (ctx.query.project) { where.push('p.code = ?'); params.push(str(ctx.query.project)); }
      const status = str(ctx.query.status);
      if (status === 'open') where.push(`tk.status <> 'done'`);
      else if (TASK_STATUSES.includes(status)) { where.push('tk.status = ?'); params.push(status); }
      const order = [];
      for (const raw of str(ctx.query.sort, 'due').split(',').map((s) => s.trim()).filter(Boolean)) {
        const field = raw.replace(/^-/, '');
        if (!SORTABLE[field]) return apiError(400, 'invalid_sort', `Cannot sort by '${field}'. Sortable fields: ${Object.keys(SORTABLE).join(', ')}.`);
        order.push(`${SORTABLE[field]} ${raw.startsWith('-') ? 'DESC' : 'ASC'}`);
      }
      const rows = q.all(`${TASK_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY ${order.join(', ') || 'tk.due_date ASC'}, tk.id ASC`, ...params);
      return ok({ data: rows.map(taskJson), meta: { count: rows.length, sort: str(ctx.query.sort, 'due') } });
    }
  },
  {
    method: 'POST', path: '/tasks',
    validate(ctx) {
      const b = ctx.body;
      if (typeof b.project !== 'string' || !q.one('SELECT 1 FROM projects WHERE code = ?', b.project)) return apiError(422, 'invalid_field', 'project must be the code of an existing project, for example "P-1042"');
      const titleProblem = plainTextProblem('title', b.title, 120);
      if (titleProblem) return titleProblem;
      if (b.assignee_id !== undefined && b.assignee_id !== null) {
        if (!Number.isInteger(b.assignee_id)) return apiError(422, 'invalid_field', 'assignee_id must be an integer user id (not a string)');
        if (!q.one('SELECT 1 FROM users WHERE id = ?', b.assignee_id)) return apiError(422, 'invalid_field', 'assignee_id does not match a member');
      }
      if (b.due !== undefined && !(typeof b.due === 'string' && DATE.test(b.due))) return apiError(422, 'invalid_field', 'due must be a date (YYYY-MM-DD)');
      if (b.status !== undefined && !TASK_STATUSES.includes(b.status)) return apiError(422, 'invalid_field', `status must be one of ${TASK_STATUSES.join(', ')}`);
      if (b.labels !== undefined && !(Array.isArray(b.labels) && b.labels.length <= 6 && b.labels.every((l) => typeof l === 'string' && l.length <= 60))) {
        return apiError(422, 'invalid_field', 'labels must be an array of at most 6 strings (60 characters each)');
      }
      return null;
    },
    run(ctx) {
      const b = ctx.body;
      const p = q.one('SELECT id FROM projects WHERE code = ?', str(b.project));
      if (!p) return apiError(404, 'not_found', 'Project not found');
      const assignee = Number(b.assignee_id) || null;
      const labels = Array.isArray(b.labels) ? b.labels.slice(0, 6).map((l) => String(l).slice(0, 60)) : [];
      const info = q.run('INSERT INTO tasks (project_id, title, status, assignee_id, due_date, labels, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
        p.id, str(b.title).slice(0, 120) || 'Untitled task', TASK_STATUSES.includes(b.status) ? b.status : 'todo',
        assignee && q.one('SELECT 1 FROM users WHERE id = ?', assignee) ? assignee : null, typeof b.due === 'string' ? b.due.slice(0, 10) : null,
        JSON.stringify(labels), ctx.user.id);
      return ok(taskJson(loadTask(info.lastInsertRowid)), 201);
    }
  },
  {
    method: 'GET', path: '/tasks/:id',
    run(ctx) {
      const t = loadTask(ctx.params.id);
      return t ? ok(taskJson(t)) : apiError(404, 'not_found', 'Task not found');
    }
  },
  {
    method: 'PATCH', path: '/tasks/:id',
    validate(ctx) {
      const b = ctx.body;
      if (b.status !== undefined && !TASK_STATUSES.includes(b.status)) return apiError(422, 'invalid_field', `status must be one of ${TASK_STATUSES.join(', ')}`);
      if (b.due !== undefined && !(typeof b.due === 'string' && DATE.test(b.due))) return apiError(422, 'invalid_field', 'due must be a date (YYYY-MM-DD)');
      return null;
    },
    run(ctx) {
      const t = loadTask(ctx.params.id);
      if (!t) return apiError(404, 'not_found', 'Task not found');
      const status = TASK_STATUSES.includes(ctx.body.status) ? ctx.body.status : t.status;
      const due = typeof ctx.body.due === 'string' && DATE.test(ctx.body.due) ? ctx.body.due : t.due_date;
      q.run('UPDATE tasks SET status = ?, due_date = ? WHERE id = ?', status, due, t.id);
      return ok(taskJson(loadTask(t.id)));
    }
  },
  {
    method: 'GET', path: '/tasks/:id/comments',
    run(ctx) {
      const t = loadTask(ctx.params.id);
      if (!t) return apiError(404, 'not_found', 'Task not found');
      return ok({ data: q.all('SELECT * FROM task_comments WHERE task_id = ? ORDER BY created_at, id', t.id).map(commentJson) });
    }
  },
  {
    method: 'POST', path: '/tasks/:id/comments',
    validate: (ctx) => plainTextProblem('body', ctx.body.body, 2000),
    run(ctx) {
      const t = loadTask(ctx.params.id);
      if (!t) return apiError(404, 'not_found', 'Task not found');
      const info = q.run(`INSERT INTO task_comments (task_id, author_id, body, client) VALUES (?, ?, ?, 'api-v2')`, t.id, ctx.user.id, str(ctx.body.body).trim().slice(0, 2000));
      return ok(commentJson(q.one('SELECT * FROM task_comments WHERE id = ?', info.lastInsertRowid)), 201);
    }
  },
  {
    method: 'GET', path: '/activity',
    run(ctx) {
      const limit = Math.min(Math.max(Number(ctx.query.limit) || 10, 1), 50);
      let before = null;
      let team = str(ctx.query.team) || null;
      if (ctx.query.cursor) {
        const state = decodeCursor(ctx.query.cursor);
        if (!state || state.v !== 1) return apiError(400, 'invalid_cursor', 'cursor is not a cursor returned by this API');
        before = typeof state.before === 'string' ? state.before : null;
        team = typeof state.team === 'string' ? state.team : null;
      }
      const page = activityPage({ before, team, limit });
      return ok({
        data: page.items.map((a) => ({ id: a.id, actor: { id: a.uid, handle: a.handle, name: a.full_name }, summary: htmlToText(a.summary_html), created_at: toIsoTime(a.created_at) })),
        next_cursor: page.next
      });
    }
  }
];

/** Match a request path such as /tasks/19/comments against an operation path such as /tasks/:id/comments. */
function matchPath(pattern, path) {
  const want = pattern.split('/');
  const got = path.split('/');
  if (want.length !== got.length) return null;
  const params = {};
  for (let i = 0; i < want.length; i++) {
    if (want[i].startsWith(':')) {
      if (!got[i]) return null;
      try { params[want[i].slice(1)] = decodeURIComponent(got[i]); } catch { return null; }
    } else if (want[i] !== got[i]) return null;
  }
  return params;
}

function contextOf(req) {
  return {
    user: req.user, params: { ...req.params }, query: req.query || {},
    body: isObject(req.body) ? { ...req.body } : {}, contentType: String(req.get('content-type') || '')
  };
}

function send(res, out) {
  if (out.html !== undefined) return res.status(out.status).send(out.html);
  return res.status(out.status).json(out.body);
}

function runOperation(op, ctx, { skipValidation = false } = {}) {
  op.prepare?.(ctx);
  if (!skipValidation) {
    const problem = op.validate?.(ctx);
    if (problem) return problem;
  }
  return op.run(ctx);
}

// ---------- Routes ----------

router.get(['/api/v2', '/api/v2/'], (req, res) => {
  res.json({ name: 'NexaConnect API', version: '2.6.0', documentation: '/api/v2/openapi.json' });
});
router.get('/api/v2/openapi.json', (req, res) => res.json(openApiDocument(originOf(req))));
router.get('/api/v2/internal/openapi.json', (req, res) => res.json(internalOpenApiDocument(originOf(req))));

router.post('/api/v2/batch', requireAuth, (req, res) => {
  const operations = req.body?.operations;
  if (!Array.isArray(operations) || !operations.length || operations.length > 20) {
    return res.status(400).json({ error: { code: 'invalid_batch', message: 'operations must be an array of 1 to 20 operations' } });
  }
  const results = operations.map((item, index) => {
    const id = isObject(item) && item.id !== undefined ? String(item.id) : String(index);
    if (!isObject(item) || typeof item.path !== 'string' || typeof item.method !== 'string') {
      return { id, status: 400, body: { error: { code: 'invalid_operation', message: 'Each operation needs a method and a path' } } };
    }
    const url = new URL(item.path.startsWith('/') ? item.path : `/${item.path}`, 'http://batch.invalid');
    const method = item.method.toUpperCase();
    let found = null;
    for (const op of OPERATIONS) {
      const params = op.method === method ? matchPath(op.path, url.pathname) : null;
      if (params) { found = { op, params }; break; }
    }
    if (!found) return { id, status: 404, body: { error: { code: 'not_found', message: `No operation ${method} ${url.pathname}` } } };
    const ctx = {
      user: req.user, params: found.params, query: Object.fromEntries(url.searchParams),
      body: isObject(item.body) ? { ...item.body } : {}, contentType: 'application/json'
    };
    // #region lab:rest-batch-weekly-report
    let out;
    if (isVulnerable('rest-batch-weekly-report')) {
      // VULNERABLE: the batch dispatcher calls the operation's handler directly. The input rules live in the
      // route's validation step, which a batched call never passes through.
      out = runOperation(found.op, ctx, { skipValidation: true });
    } else {
      // SECURE: a batched call goes through exactly the same steps as the route, validation included.
      out = runOperation(found.op, ctx);
    }
    // #endregion lab:rest-batch-weekly-report
    return { id, status: out.status, body: out.body };
  });
  res.json({ results });
});

for (const op of OPERATIONS) {
  router[op.method.toLowerCase()](`/api/v2${op.path}`, requireAuth, (req, res) => send(res, runOperation(op, contextOf(req))));
}

// ---------- Internal endpoints of the web client ----------

function profileLinks(userId) {
  return q.all('SELECT link_json FROM profile_links WHERE user_id = ? ORDER BY position, id', userId).map((r) => {
    try { return JSON.parse(r.link_json); } catch { return null; }
  }).filter(isObject);
}
export { profileLinks };

router.use('/api/v2/internal', (req, res, next) => {
  res.set('Link', '</api/v2/internal/openapi.json>; rel="service-desc"');
  next();
});

router.get('/api/v2/internal/profile-links', requireAuth, (req, res) => res.json({ data: profileLinks(req.user.id) }));

router.put('/api/v2/internal/profile-links', requireAuth, (req, res) => {
  const links = req.body?.links;
  if (!Array.isArray(links) || links.length > 6 || !links.every(isObject)) {
    return res.status(422).json({ error: { code: 'invalid_body', message: 'links must be an array of at most 6 link objects' } });
  }
  // #region lab:rest-internal-profile-links
  let stored;
  if (isVulnerable('rest-internal-profile-links')) {
    // VULNERABLE: "the editor may send extra attributes", so each link object is stored whole and later
    // spread into the React element as its props. Only the size is checked.
    stored = links.map((link) => JSON.stringify(link));
    if (stored.some((s) => s.length > 2000)) return res.status(422).json({ error: { code: 'invalid_body', message: 'A link is too large' } });
  } else {
    // SECURE: keep only the two fields the card needs, as plain values: a text label and an http(s) URL.
    stored = [];
    for (const link of links) {
      const label = str(link.label).trim().slice(0, 40);
      const href = safeUrl(str(link.href), { allowRelative: false, schemes: ['http:', 'https:'] });
      if (!label || !href) return res.status(422).json({ error: { code: 'invalid_field', message: 'Each link needs a label and an http(s) href' } });
      stored.push(JSON.stringify({ label, href }));
    }
  }
  // #endregion lab:rest-internal-profile-links
  q.run('DELETE FROM profile_links WHERE user_id = ?', req.user.id);
  stored.forEach((json, position) => q.run('INSERT INTO profile_links (user_id, position, link_json) VALUES (?, ?, ?)', req.user.id, position, json));
  res.json({ data: profileLinks(req.user.id) });
});

// ---------- v1 (deprecated) ----------

router.use('/api/v1', (req, res, next) => {
  res.set({ Deprecation: 'true', Sunset: 'Wed, 31 Mar 2027 00:00:00 GMT', Link: '</api/v2/openapi.json>; rel="successor-version"' });
  next();
});

router.get(['/api/v1', '/api/v1/'], (req, res) => res.json({ name: 'NexaConnect API', version: '1.9.3', deprecated: true, successor: '/api/v2' }));

router.get('/api/v1/me', requireAuth, (req, res) => {
  res.json({ user: { id: req.user.id, username: req.user.handle, display_name: req.user.full_name, title: req.user.job_title } });
});

router.get('/api/v1/tasks/:id', requireAuth, (req, res) => {
  const t = loadTask(req.params.id);
  if (!t) return res.status(404).json({ status: 'error', message: 'task not found' });
  const comments = q.all('SELECT * FROM task_comments WHERE task_id = ? ORDER BY created_at, id', t.id);
  res.json({ status: 'ok', task: { id: t.id, name: t.title, state: t.status, due_date: t.due_date, project_code: t.project_code }, comments: comments.map((c) => ({ id: c.id, text: c.body, user_id: c.author_id })) });
});

router.post('/api/v1/tasks/:id/comments', requireAuth, (req, res) => {
  const t = loadTask(req.params.id);
  if (!t) return res.status(404).json({ status: 'error', message: 'task not found' });
  const text = req.body?.text;
  // #region lab:rest-v1-task-comments
  if (isVulnerable('rest-v1-task-comments')) {
    // VULNERABLE: v1 predates the plain-text rule that v2 enforces; it only checks that the text is there.
    // The task page relies on that rule and prints comment bodies without encoding them.
    if (typeof text !== 'string' || !text.trim()) return res.status(400).json({ status: 'error', message: 'text is required' });
  } else {
    // SECURE: v1 shares v2's input rules (and the task page encodes at output anyway).
    const problem = plainTextProblem('text', text, 2000);
    if (problem) return res.status(400).json({ status: 'error', message: problem.body.error.message });
  }
  // #endregion lab:rest-v1-task-comments
  const info = q.run(`INSERT INTO task_comments (task_id, author_id, body, client) VALUES (?, ?, ?, 'api-v1')`, t.id, req.user.id, text.trim().slice(0, 2000));
  res.status(201).json({ status: 'ok', comment: { id: Number(info.lastInsertRowid), text: text.trim().slice(0, 2000) } });
});

export default router;
