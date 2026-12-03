// Administration › Imports: partner contacts imported through the REST API (POST /api/v2/imports/contacts),
// reviewed by an administrator before they reach the CRM.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';

const router = Router();
const adminOnly = [requireAuth, requireRole('admin')];

// #region lab:rest-contacts-import-entities
function cellHtml(value) {
  if (isVulnerable('rest-contacts-import-entities')) {
    // VULNERABLE: every cell passed the import's markup check, so the review table prints cells as stored.
    return String(value ?? '');
  }
  // SECURE: imported values are text: encode them.
  return escapeHtml(value ?? '');
}
// #endregion lab:rest-contacts-import-entities

router.get('/admin/imports', ...adminOnly, (req, res) => {
  const imports = q.all(`SELECT c.*, u.full_name AS owner_name FROM contact_imports c JOIN users u ON u.id = c.owner_id ORDER BY c.id DESC LIMIT 50`);
  res.render('admin/imports', { title: 'Contact imports', nav: 'admin', page: 'admin-imports', imports });
});

router.get('/admin/imports/:id', ...adminOnly, (req, res, next) => {
  const job = q.one('SELECT c.*, u.full_name AS owner_name FROM contact_imports c JOIN users u ON u.id = c.owner_id WHERE c.id = ?', Number(req.params.id));
  if (!job) return next();
  const rows = q.all('SELECT * FROM contact_import_rows WHERE import_id = ? ORDER BY row_no', job.id)
    .map((r) => ({ row_no: r.row_no, cells: [r.name, r.company, r.email, r.phone].map(cellHtml) }));
  res.render('admin/import', { title: `Import #${job.id}`, nav: 'admin', page: 'admin-import', job, rows });
});

export default router;
