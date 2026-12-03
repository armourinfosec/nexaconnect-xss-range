// Directory: notes and partner contacts kept in the legacy HR directory (DirectorySync, SOAP).
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml, jsonForScript } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { fmt } from '../lib/format.js';

const router = Router();

// #region lab:soap-note-cdata
function noteHtml(note) {
  if (isVulnerable('soap-note-cdata')) {
    // VULNERABLE: DirectorySync only accepts plain-text notes, so the page prints them as stored.
    return String(note);
  }
  // SECURE: encode at output, whatever the service checked on the way in.
  return escapeHtml(note);
}
// #endregion lab:soap-note-cdata

function extensionsOf(json) {
  try {
    const list = JSON.parse(json);
    return Array.isArray(list) ? list.filter((x) => x && typeof x === 'object').map((x) => ({ label: String(x.label ?? ''), value: String(x.value ?? '') })) : [];
  } catch {
    return [];
  }
}

router.get('/directory', requireAuth, (req, res) => {
  const notes = q.all(`SELECT u.handle, u.full_name, u.job_title, u.department, u.avatar_color, n.note, n.updated_at
                         FROM directory_notes n JOIN users u ON u.id = n.user_id ORDER BY n.updated_at DESC`)
    .map((r) => ({ ...r, noteHtml: noteHtml(r.note), updated: fmt.relative(r.updated_at) }));
  const contacts = q.all(`SELECT c.*, u.full_name AS owner_name FROM partner_contacts c JOIN users u ON u.id = c.owner_id ORDER BY c.name, c.id`)
    .map((c) => ({ name: c.name, company: c.company, email: c.email, phone: c.phone, extensions: extensionsOf(c.extensions_json), syncedBy: c.owner_name, synced: fmt.relative(c.synced_at) }));
  res.render('directory', { title: 'Directory', nav: 'people', page: 'directory', notes, dataJson: jsonForScript({ contacts }) });
});

export default router;
