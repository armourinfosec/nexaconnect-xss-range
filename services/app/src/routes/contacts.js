// Contacts: partner contacts from the CRM (ContactExchange, SOAP). A contact's owner can share the card.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth } from '../lib/auth.js';
import { escapeHtml } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { notify } from '../lib/notify.js';

const router = Router();

// #region lab:soap-ins-vcard-import
function contactNameHtml(name) {
  if (isVulnerable('soap-ins-vcard-import')) {
    // VULNERABLE: ContactExchange refuses < and > in every contact it stores, so the name is printed as stored.
    return name;
  }
  // SECURE: the name is HTML-encoded at output as well.
  return escapeHtml(name);
}
// #endregion lab:soap-ins-vcard-import

const canSee = (contact, userId) => contact.owner_id === userId || Boolean(q.one('SELECT 1 FROM contact_shares WHERE contact_id = ? AND user_id = ?', contact.id, userId));

router.get('/contacts', requireAuth, (req, res) => {
  const own = q.all('SELECT * FROM contacts WHERE owner_id = ? ORDER BY full_name, id', req.user.id);
  const shared = q.all(`SELECT c.*, u.full_name AS owner_name FROM contacts c JOIN contact_shares s ON s.contact_id = c.id JOIN users u ON u.id = c.owner_id
                         WHERE s.user_id = ? ORDER BY s.shared_at DESC, s.rowid DESC`, req.user.id);
  res.render('contacts/index', { title: 'Contacts', nav: 'contacts', page: 'contacts', own, shared });
});

router.get('/contacts/:id', requireAuth, (req, res, next) => {
  const contact = q.one('SELECT c.*, u.full_name AS owner_name FROM contacts c JOIN users u ON u.id = c.owner_id WHERE c.id = ?', Number(req.params.id));
  if (!contact || !canSee(contact, req.user.id)) return next();
  const shares = q.all('SELECT u.full_name, u.handle FROM contact_shares s JOIN users u ON u.id = s.user_id WHERE s.contact_id = ? ORDER BY s.shared_at, s.rowid', contact.id);
  res.render('contacts/show', {
    title: contact.full_name, nav: 'contacts', page: 'contact', contact: { ...contact, nameHtml: contactNameHtml(contact.full_name) }, shares,
    isOwner: contact.owner_id === req.user.id, shared: req.query.shared === '1', shareError: req.query.error === '1'
  });
});

router.post('/contacts/:id/share', requireAuth, (req, res, next) => {
  const contact = q.one('SELECT * FROM contacts WHERE id = ?', Number(req.params.id));
  if (!contact) return next();
  if (contact.owner_id !== req.user.id) return res.status(403).render('errors/forbidden', { title: 'Access denied', nav: '' });
  const target = q.one('SELECT id FROM users WHERE handle = ?', String(req.body.handle || '').trim().replace(/^@/, '').toLowerCase());
  if (!target || target.id === req.user.id) return res.redirect(`/contacts/${contact.id}?error=1`);
  if (!q.one('SELECT 1 FROM contact_shares WHERE contact_id = ? AND user_id = ?', contact.id, target.id)) {
    q.run('INSERT INTO contact_shares (contact_id, user_id) VALUES (?, ?)', contact.id, target.id);
    notify({ userId: target.id, actorId: req.user.id, kind: 'contact', title: `${req.user.full_name} shared a contact card with you`, excerpt: contact.organisation.slice(0, 160), link: `/contacts/${contact.id}` });
  }
  res.redirect(`/contacts/${contact.id}?shared=1`);
});

export default router;
