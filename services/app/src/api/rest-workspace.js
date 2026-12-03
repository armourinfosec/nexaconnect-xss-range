// REST API v2, newer endpoints: release notes, status page incidents (and the v1 status badge script), bookmarks,
// contact imports, team handbook revisions, and the web client's task views and incident postmortems under
// /api/v2/internal. Documented in openapi.js; error answers are logged with a support reference (lib/api-errors.js).
import express, { Router } from 'express';
import sanitizeHtml from 'sanitize-html';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml, safeUrl } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { RICH_TEXT_POLICY } from '../lib/sanitizers.js';
import { MARKUP_RULES, URL_RULES, edgeBlock, edgeReadJson, hasDuplicateKeys, matchRules, stringsIn } from '../lib/edge-rules.js';
import { apiFail } from '../lib/api-errors.js';
import { decodeEntities } from '../lib/entities.js';

const router = Router();
const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isPlain = (v, max) => typeof v === 'string' && v.trim().length > 0 && v.length <= max && !/[<>]/.test(v);
const person = (id) => {
  const u = q.one('SELECT id, handle, full_name FROM users WHERE id = ?', id);
  return u ? { id: u.id, handle: u.handle, name: u.full_name } : null;
};
const needJson = (req, res) => (req.is('application/json') ? false : (apiFail(req, res, 415, 'unsupported_media_type', 'Send the request body as application/json.'), true));

// ---------- Release notes ----------

const VERSION = /^\d{1,3}\.\d{1,3}(?:\.\d{1,3})?$/;
const releaseJson = (r) => ({ id: r.id, version: r.version, title: r.title, notes: r.notes, author: person(r.author_id), created_at: `${r.created_at.replace(' ', 'T')}Z` });

/** Removes inline scripts and event-handler attributes from release notes (both builds). */
export function stripActiveContent(text) {
  return String(text).replace(/<script\b[\s\S]*?<\/script\s*>/gi, '').replace(/\son\w+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '');
}

router.get('/api/v2/releases', requireAuth, (req, res) => {
  res.json({ data: q.all('SELECT * FROM releases ORDER BY created_at DESC, id DESC LIMIT 50').map(releaseJson) });
});

router.post('/api/v2/releases', requireAuth, (req, res) => {
  if (needJson(req, res)) return;
  const raw = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body ?? {});
  // #region lab:rest-release-notes-duplicate-keys
  if (isVulnerable('rest-release-notes-duplicate-keys')) {
    // VULNERABLE: the edge rules read the body with their own JSON reader, which keeps the first of two equal keys;
    // the API reads it with JSON.parse, which keeps the last. A key sent twice is checked in one form and stored
    // in the other.
    if (matchRules(stringsIn(edgeReadJson(raw)))) return edgeBlock(res);
  } else {
    // SECURE: a body that names a key twice is refused, so the rules and the API read the same values.
    if (hasDuplicateKeys(raw)) return apiFail(req, res, 400, 'duplicate_key', 'A JSON object may name each key only once.');
    if (matchRules(stringsIn(req.body))) return edgeBlock(res);
  }
  // #endregion lab:rest-release-notes-duplicate-keys
  const body = isObject(req.body) ? req.body : {};
  if (typeof body.version !== 'string' || !VERSION.test(body.version)) return apiFail(req, res, 422, 'validation_failed', 'version must look like 3.15 or 3.15.2.');
  if (!isPlain(body.title, 80)) return apiFail(req, res, 422, 'validation_failed', 'title is required: plain text, at most 80 characters.');
  const notes = stripActiveContent(typeof body.notes === 'string' ? body.notes : '').trim();
  if (notes.length > 48) return apiFail(req, res, 422, 'validation_failed', 'notes must be at most 48 characters.');
  const info = q.run('INSERT INTO releases (author_id, version, title, notes) VALUES (?, ?, ?, ?)', req.user.id, body.version, body.title.trim(), notes);
  res.status(201).json({ data: releaseJson(q.one('SELECT * FROM releases WHERE id = ?', info.lastInsertRowid)) });
});

// ---------- Status page incidents ----------

export const COMPONENTS = ['Carrier portal', 'Shipment events', 'Mobile app', 'Public API', 'Notifications'];
const SEVERITIES = ['minor', 'major', 'critical'];
const incidentJson = (i) => ({
  id: i.id, title: i.title, component: i.component, severity: i.severity, status: i.status, update: i.update_html,
  commander: person(i.commander_id), created_at: `${i.created_at.replace(' ', 'T')}Z`, resolved_at: i.resolved_at ? `${i.resolved_at.replace(' ', 'T')}Z` : null
});

/** Incident updates allow basic formatting; inline scripts, event handlers and script URLs are removed (both builds). */
export function filterIncidentUpdate(text) {
  return String(text)
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '').replace(/<\/?script\b[^>]*>/gi, '')
    .replace(/\bon[a-z]+\s*=/gi, 'data-removed=').replace(/javascript\s*:/gi, '');
}

router.get('/api/v2/incidents', requireAuth, (req, res) => {
  res.json({ data: q.all('SELECT * FROM incidents ORDER BY created_at DESC, id DESC LIMIT 50').map(incidentJson) });
});

router.get('/api/v2/incidents/:id', requireAuth, (req, res) => {
  const i = q.one('SELECT * FROM incidents WHERE id = ?', Number(req.params.id));
  if (!i) return apiFail(req, res, 404, 'not_found', 'No such incident.');
  res.json({ data: incidentJson(i) });
});

router.post('/api/v2/incidents', requireAuth, (req, res) => {
  if (needJson(req, res)) return;
  const b = isObject(req.body) ? req.body : {};
  if (!isPlain(b.title, 100)) return apiFail(req, res, 422, 'validation_failed', 'title is required: plain text, at most 100 characters.');
  if (!COMPONENTS.includes(b.component)) return apiFail(req, res, 422, 'validation_failed', `component must be one of: ${COMPONENTS.join(', ')}.`);
  if (!SEVERITIES.includes(b.severity)) return apiFail(req, res, 422, 'validation_failed', 'severity must be minor, major or critical.');
  const update = filterIncidentUpdate(typeof b.update === 'string' ? b.update : '').trim();
  if (update.length > 600) return apiFail(req, res, 422, 'validation_failed', 'update must be at most 600 characters.');
  const info = q.run('INSERT INTO incidents (commander_id, title, component, severity, update_html) VALUES (?, ?, ?, ?, ?)', req.user.id, b.title.trim(), b.component, b.severity, update);
  res.status(201).json({ data: incidentJson(q.one('SELECT * FROM incidents WHERE id = ?', info.lastInsertRowid)) });
});

// The status badge for other sites (API v1, deprecated but still served): a script that calls a function of the
// embedding page with the current status.
router.get('/api/v1/status.js', (req, res) => {
  const callback = String(req.query.callback ?? 'renderStatus');
  res.type('application/javascript').set('Cache-Control', 'no-store');
  if (!/^[A-Za-z_$][\w$.]{0,63}$/.test(callback)) return res.status(400).send('/* callback: letters, digits, _, $ and . only */');
  const open = q.one(`SELECT COUNT(*) AS n FROM incidents WHERE status <> 'resolved'`).n;
  res.send(`/**/ ${callback}(${JSON.stringify({ status: open ? 'degraded' : 'operational', open_incidents: open, page: '/status' })});`);
});

// ---------- Bookmarks ----------

const bookmarkJson = (b) => ({ id: b.id, title: b.title, url: b.url, owner: person(b.owner_id), created_at: `${b.created_at.replace(' ', 'T')}Z` });

router.get('/api/v2/bookmarks', requireAuth, (req, res) => {
  res.json({ data: q.all('SELECT * FROM bookmarks ORDER BY created_at DESC, id DESC LIMIT 100').map(bookmarkJson) });
});

router.post('/api/v2/bookmarks', requireAuth, (req, res) => {
  if (needJson(req, res)) return;
  if (matchRules(stringsIn(req.body), URL_RULES)) return edgeBlock(res);
  const b = isObject(req.body) ? req.body : {};
  if (!isPlain(b.title, 60)) return apiFail(req, res, 422, 'validation_failed', 'title is required: plain text, at most 60 characters.');
  if (typeof b.url !== 'string' || b.url.length > 200) return apiFail(req, res, 422, 'validation_failed', 'url is required, at most 200 characters.');
  // #region lab:rest-bookmark-scheme-tab
  let url;
  if (isVulnerable('rest-bookmark-scheme-tab')) {
    // VULNERABLE: "a link is anything with a scheme": the check looks for "://" in the text it received.
    if (!b.url.includes('://')) return apiFail(req, res, 422, 'validation_failed', 'url must be an absolute URL.');
    url = b.url;
  } else {
    // SECURE: the URL is parsed the way the browser will parse it, and only http(s) URLs are kept, as parsed.
    url = safeUrl(b.url, { allowRelative: false, schemes: ['https:', 'http:'] });
    if (!url) return apiFail(req, res, 422, 'validation_failed', 'url must be an absolute http(s) URL.');
  }
  // #endregion lab:rest-bookmark-scheme-tab
  const info = q.run('INSERT INTO bookmarks (owner_id, title, url) VALUES (?, ?, ?)', req.user.id, b.title.trim(), url);
  res.status(201).json({ data: bookmarkJson(q.one('SELECT * FROM bookmarks WHERE id = ?', info.lastInsertRowid)) });
});

// ---------- Contact imports (CSV) ----------

const CELL_RULES = [/<[A-Za-z!/?]/, /\bon[a-z]+\s*=/i, /javascript\s*:/i, /&lt;|&#60;|&#x3c;/i];
const cellRejected = (cell) => cell.length > 120 || CELL_RULES.some((re) => re.test(cell));

/** RFC 4180 CSV: quoted fields, doubled quotes, CRLF or LF. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  const s = String(text).replace(/^﻿/, '');
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"' && s[i + 1] === '"') { cell += '"'; i++; } else if (c === '"') quoted = false; else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((v) => v.trim() !== ''));
}

router.post('/api/v2/imports/contacts', requireAuth, express.text({ type: ['text/csv', 'text/plain'], limit: '64kb' }), (req, res) => {
  if (typeof req.body !== 'string') return apiFail(req, res, 415, 'unsupported_media_type', 'Send the contacts as text/csv.');
  const rows = parseCsv(req.body);
  const header = (rows.shift() || []).map((h) => h.trim().toLowerCase()).join(',');
  if (header !== 'name,company,email,phone') return apiFail(req, res, 422, 'validation_failed', 'The first line must be the header name,company,email,phone.');
  if (!rows.length || rows.length > 200) return apiFail(req, res, 422, 'validation_failed', 'Import 1 to 200 contacts at a time.');
  const job = Number(q.run('INSERT INTO contact_imports (owner_id, rows_total) VALUES (?, ?)', req.user.id, rows.length).lastInsertRowid);
  let imported = 0;
  rows.forEach((cells, index) => {
    const values = [0, 1, 2, 3].map((i) => String(cells[i] ?? '').trim());
    // #region lab:rest-contacts-import-entities
    let clean;
    if (isVulnerable('rest-contacts-import-entities')) {
      // VULNERABLE: the CRM exports names HTML-encoded (O&#39;Brien), so each cell is checked and then decoded. A
      // markup character spelled in a way the rules do not list is decoded after the check.
      clean = values.some(cellRejected) ? null : values.map(decodeEntities);
    } else {
      // SECURE: decode first, then check the decoded value — the check sees what will be stored.
      const decoded = values.map(decodeEntities);
      clean = decoded.some((v) => v.length > 120 || /[<>]/.test(v)) ? null : decoded;
    }
    // #endregion lab:rest-contacts-import-entities
    if (!clean || !clean[0]) return;
    q.run('INSERT INTO contact_import_rows (import_id, row_no, name, company, email, phone) VALUES (?, ?, ?, ?, ?, ?)', job, index + 1, ...clean);
    imported++;
  });
  q.run('UPDATE contact_imports SET imported = ?, rejected = ? WHERE id = ?', imported, rows.length - imported, job);
  res.status(202).set('Location', `/api/v2/imports/${job}`).json({ data: { id: job, status: 'queued', location: `/api/v2/imports/${job}` } });
});

router.get('/api/v2/imports/:id', requireAuth, (req, res) => {
  const job = q.one('SELECT * FROM contact_imports WHERE id = ? AND owner_id = ?', Number(req.params.id), req.user.id);
  if (!job) return apiFail(req, res, 404, 'not_found', 'No such import.');
  res.json({ data: { id: job.id, status: 'done', rows: job.rows_total, imported: job.imported, rejected: job.rejected } });
});

// ---------- Team handbooks ----------

function teamFor(req, res) {
  const team = q.one('SELECT * FROM teams WHERE slug = ?', String(req.params.slug));
  if (!team) { apiFail(req, res, 404, 'not_found', 'No such team.'); return null; }
  return team;
}
const isLead = (teamId, userId) => !!q.one(`SELECT 1 FROM team_members WHERE team_id = ? AND user_id = ? AND role = 'lead'`, teamId, userId);
const revisionJson = (r) => ({ id: r.id, body_html: r.body_html, author: person(r.author_id), published_at: r.published_at ? `${r.published_at.replace(' ', 'T')}Z` : null, created_at: `${r.created_at.replace(' ', 'T')}Z` });

/** Handbook text to HTML: every paragraph is HTML-encoded (both builds). */
export function handbookHtml(text) {
  return String(text).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean).map((p) => `<p>${escapeHtml(p).replace(/\n/g, '<br>')}</p>`).join('');
}

router.get('/api/v2/teams/:slug/handbook', requireAuth, (req, res) => {
  const team = teamFor(req, res);
  if (!team) return;
  const r = q.one('SELECT * FROM handbook_revisions WHERE team_id = ? AND published_at IS NOT NULL ORDER BY published_at DESC, id DESC LIMIT 1', team.id);
  res.json({ data: r ? revisionJson(r) : null });
});

router.get('/api/v2/teams/:slug/handbook/revisions', requireAuth, (req, res) => {
  const team = teamFor(req, res);
  if (!team) return;
  if (!isLead(team.id, req.user.id)) return apiFail(req, res, 403, 'forbidden', 'Only the team lead manages handbook revisions.');
  res.json({ data: q.all('SELECT * FROM handbook_revisions WHERE team_id = ? ORDER BY id DESC', team.id).map(revisionJson) });
});

router.post('/api/v2/teams/:slug/handbook/revisions', requireAuth, (req, res) => {
  if (needJson(req, res)) return;
  const team = teamFor(req, res);
  if (!team) return;
  if (!isLead(team.id, req.user.id)) return apiFail(req, res, 403, 'forbidden', 'Only the team lead manages handbook revisions.');
  const text = typeof req.body?.body === 'string' ? req.body.body : '';
  if (!text.trim() || text.length > 4000) return apiFail(req, res, 422, 'validation_failed', 'body is required, at most 4000 characters.');
  const info = q.run('INSERT INTO handbook_revisions (team_id, author_id, body_html) VALUES (?, ?, ?)', team.id, req.user.id, handbookHtml(text));
  res.status(201).json({ data: revisionJson(q.one('SELECT * FROM handbook_revisions WHERE id = ?', info.lastInsertRowid)) });
});

// ---------- Internal: task views (web client) ----------

export const VIEW_FIELDS = ['title', 'status', 'due', 'project', 'assignee'];
const viewJson = (v) => ({ id: v.id, name: v.name, columns: JSON.parse(v.columns_json), status: v.status_filter || null, owner: person(v.owner_id), created_at: `${v.created_at.replace(' ', 'T')}Z` });

export function viewRows(view) {
  const where = view.status_filter ? 'WHERE tk.status = ?' : '';
  return q.all(`SELECT tk.id, tk.title, tk.status, tk.due_date, p.code AS project, u.full_name AS assignee FROM tasks tk
                JOIN projects p ON p.id = tk.project_id LEFT JOIN users u ON u.id = tk.assignee_id ${where} ORDER BY tk.due_date, tk.id LIMIT 25`, ...(view.status_filter ? [view.status_filter] : []))
    .map((t) => ({ id: t.id, title: t.title, status: t.status, due: t.due_date, project: t.project, assignee: t.assignee || '' }));
}

export function canSeeView(view, userId) {
  return view.owner_id === userId || !!q.one('SELECT 1 FROM task_view_shares WHERE view_id = ? AND user_id = ?', view.id, userId);
}

router.get('/api/v2/internal/views', requireAuth, (req, res) => {
  res.json({ data: q.all('SELECT * FROM task_views WHERE owner_id = ? ORDER BY id DESC', req.user.id).map(viewJson) });
});

router.get('/api/v2/internal/views/:id', requireAuth, (req, res) => {
  const v = q.one('SELECT * FROM task_views WHERE id = ?', Number(req.params.id));
  if (!v || !canSeeView(v, req.user.id)) return apiFail(req, res, 404, 'not_found', 'No such view.');
  res.json({ data: { ...viewJson(v), rows: viewRows(v) } });
});

router.post('/api/v2/internal/views', requireAuth, (req, res) => {
  if (needJson(req, res)) return;
  const b = isObject(req.body) ? req.body : {};
  if (!isPlain(b.name, 60)) return apiFail(req, res, 422, 'validation_failed', 'name is required: plain text, at most 60 characters.');
  if (!Array.isArray(b.columns) || !b.columns.length || b.columns.length > 8) return apiFail(req, res, 422, 'validation_failed', 'columns must list 1 to 8 columns.');
  if (b.status !== undefined && b.status !== null && !['todo', 'in_progress', 'review', 'done'].includes(b.status)) return apiFail(req, res, 422, 'validation_failed', 'status must be todo, in_progress, review or done.');
  const columns = [];
  for (const [i, c] of b.columns.entries()) {
    if (!isObject(c) || !VIEW_FIELDS.includes(c.field)) return apiFail(req, res, 422, 'validation_failed', `columns[${i}].field must be one of: ${VIEW_FIELDS.join(', ')}.`);
    // #region lab:rest-ins-shared-view
    // A column label is plain text, or the header editor's rich label { text, html }.
    if (isObject(c.label) && isVulnerable('rest-ins-shared-view')) {
      // VULNERABLE: the plain-text rule is applied to label strings, and to the text of a rich label; its html is
      // kept as the header editor produced it.
      if (!isPlain(c.label.text, 40)) return apiFail(req, res, 422, 'validation_failed', `columns[${i}].label.text must be plain text, at most 40 characters.`);
      columns.push({ field: c.field, label: { text: c.label.text, html: String(c.label.html ?? '').slice(0, 300) } });
      continue;
    }
    // SECURE: a label is plain text only; a rich label keeps its text, and the client writes labels as text.
    const label = isObject(c.label) ? c.label.text : c.label;
    if (!isPlain(label, 40)) return apiFail(req, res, 422, 'validation_failed', `columns[${i}].label must be plain text, at most 40 characters.`);
    columns.push({ field: c.field, label });
    // #endregion lab:rest-ins-shared-view
  }
  const info = q.run('INSERT INTO task_views (owner_id, name, columns_json, status_filter) VALUES (?, ?, ?, ?)', req.user.id, b.name.trim(), JSON.stringify(columns), b.status || '');
  res.status(201).json({ data: viewJson(q.one('SELECT * FROM task_views WHERE id = ?', info.lastInsertRowid)) });
});

// ---------- Internal: incident postmortems (web client) ----------

router.get('/api/v2/internal/incidents/:id/postmortem', requireAuth, (req, res) => {
  const i = q.one('SELECT * FROM incidents WHERE id = ?', Number(req.params.id));
  if (!i) return apiFail(req, res, 404, 'not_found', 'No such incident.');
  res.json({ data: { incident: i.id, html: i.postmortem_html } });
});

router.put('/api/v2/internal/incidents/:id/postmortem', requireAuth, (req, res) => {
  if (needJson(req, res)) return;
  const i = q.one('SELECT * FROM incidents WHERE id = ?', Number(req.params.id));
  if (!i) return apiFail(req, res, 404, 'not_found', 'No such incident.');
  if (i.commander_id !== req.user.id) return apiFail(req, res, 403, 'forbidden', 'Only the incident commander writes the postmortem.');
  const html = typeof req.body?.html === 'string' ? req.body.html : '';
  if (html.length > 4000) return apiFail(req, res, 422, 'validation_failed', 'html must be at most 4000 characters.');
  // #region lab:rest-ins-postmortem-svg
  let clean;
  if (isVulnerable('rest-ins-postmortem-svg')) {
    // VULNERABLE: postmortems may carry a <style> block so teams can theme their part of the reliability timeline.
    // sanitize-html keeps a <style> element's text as it is: in an HTML page that text is CSS, never markup.
    clean = sanitizeHtml(html, { ...RICH_TEXT_POLICY, allowedTags: [...RICH_TEXT_POLICY.allowedTags, 'style'], allowVulnerableTags: true });
  } else {
    // SECURE: the documented rich-text policy, which has no <style>.
    clean = sanitizeHtml(html, RICH_TEXT_POLICY);
  }
  // #endregion lab:rest-ins-postmortem-svg
  q.run('UPDATE incidents SET postmortem_html = ? WHERE id = ?', clean, i.id);
  res.json({ data: { incident: i.id, html: clean } });
});

export default router;
