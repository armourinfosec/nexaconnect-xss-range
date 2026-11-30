import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { jsonForScript, str, truncate } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { fmt } from '../lib/format.js';

const router = Router();

function isMember(conversationId, userId) {
  return !!q.one('SELECT 1 FROM conversation_members WHERE conversation_id = ? AND user_id = ?', conversationId, userId);
}

function findOrCreateDirect(a, b) {
  const existing = q.one(
    `SELECT c.id FROM conversations c
      WHERE c.kind = 'direct'
        AND EXISTS (SELECT 1 FROM conversation_members WHERE conversation_id = c.id AND user_id = ?)
        AND EXISTS (SELECT 1 FROM conversation_members WHERE conversation_id = c.id AND user_id = ?)
        AND (SELECT COUNT(*) FROM conversation_members WHERE conversation_id = c.id) = 2`, a, b);
  if (existing) return existing.id;
  const info = q.run(`INSERT INTO conversations (title, kind) VALUES ('', 'direct')`);
  q.run('INSERT INTO conversation_members (conversation_id, user_id, last_read_at) VALUES (?, ?, datetime(\'now\')), (?, ?, NULL)', info.lastInsertRowid, a, info.lastInsertRowid, b);
  return Number(info.lastInsertRowid);
}

function renderMessenger(req, res) {
  res.render('messages/index', {
    title: 'Messages', nav: 'messages', page: 'messages',
    bootJson: jsonForScript({ me: req.user.handle, initialConversation: Number(req.params.id) || null })
  });
}

router.get('/messages', requireAuth, renderMessenger);

// #region lab:context-template-literal
// "Share" buttons across the app link to /messages/new?to=…&body=… so the
// composer opens pre-filled. Multi-line drafts are passed to the page script
// in a template literal.
function composeDraftScript(body) {
  if (isVulnerable('context-template-literal')) {
    // VULNERABLE: backslashes, backticks and "</" are escaped, but inside a
    // template literal ${...} is evaluated as JavaScript.
    const escaped = body.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/<\//g, '<\\/');
    return `window.composeDraft = { body: \`${escaped}\` };`;
  }
  // SECURE: serialise data as JSON (with <, > and & escaped for the HTML
  // parser) instead of building JavaScript source from user input.
  return `window.composeDraft = { body: ${jsonForScript(body)} };`;
}
// #endregion lab:context-template-literal

router.get('/messages/new', requireAuth, (req, res) => {
  const to = str(req.query.to).toLowerCase();
  const body = str(req.query.body).slice(0, 2000);
  const people = q.all('SELECT handle, full_name, job_title FROM users WHERE id <> ? ORDER BY full_name', req.user.id);
  res.render('messages/new', { title: 'New message', nav: 'messages', page: 'compose', people, to, draftScript: composeDraftScript(body), error: '' });
});

router.post('/messages/new', requireAuth, (req, res) => {
  const recipient = q.one('SELECT id FROM users WHERE handle = ?', str(req.body.to).toLowerCase());
  const body = str(req.body.body).trim().slice(0, 4000);
  if (!recipient || !body || recipient.id === req.user.id) {
    const people = q.all('SELECT handle, full_name, job_title FROM users WHERE id <> ? ORDER BY full_name', req.user.id);
    return res.status(400).render('messages/new', { title: 'New message', nav: 'messages', page: 'compose', people, to: str(req.body.to), draftScript: composeDraftScript(body), error: 'Choose a recipient and write a message.' });
  }
  const conversationId = findOrCreateDirect(req.user.id, recipient.id);
  q.run('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)', conversationId, req.user.id, body);
  res.redirect(`/messages/${conversationId}`);
});

router.get('/messages/:id', requireAuth, (req, res, next) => {
  const id = Number(req.params.id);
  if (!id || !isMember(id, req.user.id)) return next();
  renderMessenger(req, res);
});

// ---------- JSON API for the messenger ----------

router.get('/api/conversations', requireAuth, (req, res) => {
  const rows = q.all(
    `SELECT c.id, c.title, c.kind, cm.last_read_at,
            (SELECT body FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC, id DESC LIMIT 1) AS last_body,
            (SELECT created_at FROM messages WHERE conversation_id = c.id ORDER BY created_at DESC, id DESC LIMIT 1) AS last_at,
            (SELECT COUNT(*) FROM messages m WHERE m.conversation_id = c.id AND m.sender_id <> ? AND (cm.last_read_at IS NULL OR m.created_at > cm.last_read_at)) AS unread
       FROM conversations c JOIN conversation_members cm ON cm.conversation_id = c.id AND cm.user_id = ?
      ORDER BY last_at DESC`, req.user.id, req.user.id);
  res.json(rows.map((r) => {
    const members = q.all(
      `SELECT u.full_name, u.handle, u.avatar_color FROM conversation_members cm JOIN users u ON u.id = cm.user_id WHERE cm.conversation_id = ? AND u.id <> ?`, r.id, req.user.id);
    return {
      id: r.id, kind: r.kind,
      title: r.kind === 'group' ? `#${r.title}` : (members[0]?.full_name || 'Conversation'),
      with: r.kind === 'direct' ? members[0]?.handle : null,
      members: members.map((m) => ({ name: m.full_name, handle: m.handle, color: m.avatar_color, initials: fmt.initials(m.full_name) })),
      preview: truncate(r.last_body || '', 90), when: r.last_at ? fmt.relative(r.last_at) : '', unread: r.unread
    };
  }));
});

router.get('/api/conversations/:id/messages', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!isMember(id, req.user.id)) return res.status(404).json({ error: 'Not found' });
  const rows = q.all(
    `SELECT m.id, m.body, m.created_at, u.full_name, u.handle, u.avatar_color FROM messages m JOIN users u ON u.id = m.sender_id
      WHERE m.conversation_id = ? ORDER BY m.created_at ASC, m.id ASC`, id);
  q.run(`UPDATE conversation_members SET last_read_at = datetime('now') WHERE conversation_id = ? AND user_id = ?`, id, req.user.id);
  res.json(rows.map((r) => ({
    id: r.id, body: r.body, when: fmt.dateTime(r.created_at), mine: r.handle === req.user.handle,
    sender: { name: r.full_name, handle: r.handle, color: r.avatar_color, initials: fmt.initials(r.full_name) }
  })));
});

router.post('/api/conversations/:id/messages', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  if (!isMember(id, req.user.id)) return res.status(404).json({ error: 'Not found' });
  const body = str(req.body?.body).trim().slice(0, 4000);
  if (!body) return res.status(400).json({ error: 'Message is empty' });
  const info = q.run('INSERT INTO messages (conversation_id, sender_id, body) VALUES (?, ?, ?)', id, req.user.id, body);
  q.run(`UPDATE conversation_members SET last_read_at = datetime('now') WHERE conversation_id = ? AND user_id = ?`, id, req.user.id);
  res.status(201).json({ id: Number(info.lastInsertRowid) });
});

export default router;
