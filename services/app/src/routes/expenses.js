// Expenses: claims arrive from the Halcyon mobile app (ExpenseSync, SOAP) as drafts; the member sends a draft for
// approval here, and administrators review it under Administration › Approvals.
import { Router } from 'express';
import { q } from '../db/index.js';
import { requireAuth, requireRole } from '../lib/auth.js';
import { jsonForScript } from '../lib/html.js';
import { isVulnerable } from '../lib/labs.js';
import { notify } from '../lib/notify.js';

const router = Router();
const adminOnly = [requireAuth, requireRole('admin')];
const amount = (c) => `${(c.amount_cents / 100).toFixed(2)} ${c.currency}`;

router.get('/expenses', requireAuth, (req, res) => {
  const claims = q.all('SELECT * FROM expense_claims WHERE user_id = ? ORDER BY created_at DESC, id DESC', req.user.id).map((c) => ({ ...c, amount: amount(c) }));
  res.render('expenses/index', { title: 'Expenses', nav: 'expenses', page: 'expenses', claims });
});

router.get('/expenses/:id', requireAuth, (req, res, next) => {
  const claim = q.one('SELECT * FROM expense_claims WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
  if (!claim) return next();
  res.render('expenses/show', { title: `Claim ${claim.id}`, nav: 'expenses', page: 'expense', claim: { ...claim, amount: amount(claim) }, sent: req.query.sent === '1' });
});

router.post('/expenses/:id/submit', requireAuth, (req, res, next) => {
  const claim = q.one('SELECT * FROM expense_claims WHERE id = ? AND user_id = ?', Number(req.params.id), req.user.id);
  if (!claim) return next();
  if (claim.status === 'draft') {
    q.run(`UPDATE expense_claims SET status = 'submitted', submitted_at = datetime('now') WHERE id = ?`, claim.id);
    for (const admin of q.all(`SELECT id FROM users WHERE role = 'admin'`)) {
      notify({ userId: admin.id, actorId: req.user.id, kind: 'expense', title: `${req.user.full_name} sent an expense claim for approval`, excerpt: amount(claim), link: `/admin/approvals/${claim.id}` });
    }
  }
  res.redirect(`/expenses/${claim.id}?sent=1`);
});

router.get('/admin/approvals', ...adminOnly, (req, res) => {
  const claims = q.all(`SELECT c.*, u.full_name AS claimant FROM expense_claims c JOIN users u ON u.id = c.user_id
                         WHERE c.status IN ('submitted', 'approved', 'rejected') ORDER BY c.submitted_at DESC, c.id DESC`).map((c) => ({ ...c, amount: amount(c) }));
  res.render('admin/approvals', { title: 'Approvals', nav: 'admin', page: 'admin-approvals', tab: 'approvals', claims });
});

// #region lab:soap-ins-expense-approval
// The approval page hands the claim to the approval widget in an inline script.
function merchantForScript(merchant) {
  if (isVulnerable('soap-ins-expense-approval')) {
    // VULNERABLE: ExpenseSync refuses < and >, so "nothing can end the script": quotes are escaped and the value is
    // written into a single-quoted string. A backslash is not escaped, so \' becomes \\' and the quote ends the string.
    return `'${merchant.replace(/'/g, "\\'")}'`;
  }
  // SECURE: the value is serialised as a JSON string literal that is safe inside a script element.
  return jsonForScript(merchant);
}
// #endregion lab:soap-ins-expense-approval

router.get('/admin/approvals/:id', ...adminOnly, (req, res, next) => {
  const claim = q.one(`SELECT c.*, u.full_name AS claimant, u.department FROM expense_claims c JOIN users u ON u.id = c.user_id
                        WHERE c.id = ? AND c.status IN ('submitted', 'approved', 'rejected')`, Number(req.params.id));
  if (!claim) return next();
  res.render('admin/approval', {
    title: `Claim ${claim.id}`, nav: 'admin', page: 'admin-approval', tab: 'approvals', claim: { ...claim, amount: amount(claim) },
    merchantJs: merchantForScript(claim.merchant), done: req.query.done || ''
  });
});

router.post('/admin/approvals/:id', ...adminOnly, (req, res, next) => {
  const claim = q.one(`SELECT * FROM expense_claims WHERE id = ? AND status = 'submitted'`, Number(req.params.id));
  if (!claim) return next();
  const decision = req.body.decision === 'approve' ? 'approved' : req.body.decision === 'reject' ? 'rejected' : null;
  if (!decision) return res.redirect(`/admin/approvals/${claim.id}`);
  q.run('UPDATE expense_claims SET status = ? WHERE id = ?', decision, claim.id);
  res.redirect(`/admin/approvals/${claim.id}?done=${decision}`);
});

export default router;
