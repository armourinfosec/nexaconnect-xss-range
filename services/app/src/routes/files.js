import crypto from 'node:crypto';
import path from 'node:path';
import { Router } from 'express';
import multer from 'multer';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { str } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { recordActivity, fileActivitySummary } from '../lib/activity.js';
import { fmt } from '../lib/format.js';
import { config } from '../config.js';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: config.maxUploadBytes, files: 1 } });
const DEFAULT_FOLDERS = ['Brand Assets', 'Engineering', 'Contracts', 'Reports', 'Onboarding'];

const TYPES = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp',
  '.svg': 'image/svg+xml', '.pdf': 'application/pdf', '.txt': 'text/plain', '.log': 'text/plain', '.md': 'text/markdown',
  '.csv': 'text/csv', '.json': 'application/json', '.zip': 'application/zip',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
};
const INLINE_SAFE = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp', 'application/pdf', 'text/plain', 'text/csv', 'text/markdown']);

function mimeFor(name) {
  return TYPES[path.extname(name).toLowerCase()] || 'application/octet-stream';
}

function cleanFileName(name) {
  // Strip path separators and control characters; keep the rest of the name.
  return String(name || '').replace(/[\\/\u0000-\u001f]/g, '').trim().slice(0, 120) || 'untitled';
}

router.get('/files', requireAuth, (req, res) => {
  const folders = q.all('SELECT folder AS name, COUNT(*) AS n FROM files GROUP BY folder');
  const all = [...new Set([...DEFAULT_FOLDERS, ...folders.map((f) => f.name)])].sort()
    .map((name) => ({ name, n: folders.find((f) => f.name === name)?.n || 0 }));
  const projects = q.all(`SELECT id, code, name FROM projects WHERE status <> 'completed' ORDER BY name`);
  const total = q.one('SELECT COUNT(*) AS n, COALESCE(SUM(size_bytes), 0) AS bytes FROM files');
  res.render('files', { title: 'Files', nav: 'files', page: 'files', folders: all, projects, total, uploaded: str(req.query.uploaded), error: str(req.query.error) });
});

router.get('/api/files', requireAuth, (req, res) => {
  const folder = str(req.query.folder);
  const rows = q.all(
    `SELECT f.public_id, f.name, f.folder, f.mime_type, f.size_bytes, f.created_at, f.owner_id, u.full_name AS owner_name, p.code AS project_code, p.name AS project_name
       FROM files f JOIN users u ON u.id = f.owner_id LEFT JOIN projects p ON p.id = f.project_id
      ${folder ? 'WHERE f.folder = ?' : ''} ORDER BY f.created_at DESC, f.id DESC`, ...(folder ? [folder] : []));
  res.json(rows.map((f) => ({
    id: f.public_id, name: f.name, folder: f.folder, type: f.mime_type, size: fmt.bytes(f.size_bytes),
    owner: f.owner_name, mine: f.owner_id === req.user.id, when: fmt.relative(f.created_at),
    project: f.project_code ? { code: f.project_code, name: f.project_name } : null,
    openable: f.mime_type.startsWith('image/') || INLINE_SAFE.has(f.mime_type)
  })));
});

router.post('/files', requireAuth, (req, res, next) => {
  upload.single('file')(req, res, (err) => {
    if (err) return res.redirect('/files?error=' + encodeURIComponent(err.code === 'LIMIT_FILE_SIZE' ? 'too-large' : 'upload-failed'));
    if (!req.file) return res.redirect('/files?error=no-file');
    const folder = str(req.body.folder).trim().slice(0, 40) || 'General';
    const projectId = Number(req.body.project_id) || null;
    const name = cleanFileName(req.file.originalname);
    const publicId = 'fl_' + crypto.randomBytes(5).toString('hex');
    q.run(`INSERT INTO files (public_id, owner_id, project_id, folder, name, mime_type, size_bytes, content) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      publicId, req.user.id, projectId, folder, name, mimeFor(name), req.file.size, req.file.buffer);
    recordActivity(req.user.id, 'uploaded', 'file', publicId, fileActivitySummary('uploaded', { name, folder }));
    return res.redirect(`/files?uploaded=${encodeURIComponent(publicId)}#/folder/${encodeURIComponent(folder)}`);
  });
});

router.post('/api/files/:publicId/rename', requireAuth, (req, res) => {
  const file = q.one('SELECT * FROM files WHERE public_id = ?', req.params.publicId);
  if (!file) return res.status(404).json({ error: 'Not found' });
  if (file.owner_id !== req.user.id && req.user.role !== 'admin') return res.status(403).json({ error: 'Only the owner can rename this file' });
  const name = cleanFileName(req.body?.name);
  q.run(`UPDATE files SET name = ?, updated_at = datetime('now') WHERE id = ?`, name, file.id);
  recordActivity(req.user.id, 'renamed', 'file', file.public_id, fileActivitySummary('renamed a file to', { name, folder: file.folder }));
  res.json({ ok: true, name });
});

// #region lab:context-svg-document
router.get('/files/:publicId/raw', requireAuth, (req, res, next) => {
  const file = q.one('SELECT * FROM files WHERE public_id = ?', req.params.publicId);
  if (!file || !file.content) return next();
  const body = Buffer.from(file.content);
  const asciiName = file.name.replace(/[^\x20-\x7e]|"/g, '_');
  if (isVulnerable('context-svg-document')) {
    // VULNERABLE: every upload is rendered inline on the application's own
    // origin. An SVG is an XML document that can contain script.
    res.set('Content-Disposition', `inline; filename="${asciiName}"`);
    return res.type(file.mime_type).send(body);
  }
  // SECURE: user content can never run script on the app origin.
  //  - CSP sandbox gives the response an opaque origin with scripts disabled
  //  - active types (SVG, HTML, XML) are downloaded instead of rendered
  res.set('Content-Security-Policy', "sandbox; default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'");
  const inline = INLINE_SAFE.has(file.mime_type);
  res.set('Content-Disposition', `${inline ? 'inline' : 'attachment'}; filename="${asciiName}"`);
  return res.type(inline ? file.mime_type : 'application/octet-stream').send(body);
});
// #endregion lab:context-svg-document

router.get('/files/:publicId/download', requireAuth, (req, res, next) => {
  const file = q.one('SELECT * FROM files WHERE public_id = ?', req.params.publicId);
  if (!file) return next();
  const asciiName = file.name.replace(/[^\x20-\x7e]|"/g, '_');
  res.set('Content-Disposition', `attachment; filename="${asciiName}"`);
  res.set('Content-Security-Policy', "sandbox; default-src 'none'");
  res.type('application/octet-stream').send(file.content ? Buffer.from(file.content) : Buffer.from('Synthetic placeholder file.'));
});

export default router;
