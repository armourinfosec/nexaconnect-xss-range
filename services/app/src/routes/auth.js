import { Router } from 'express';
import { q } from '../db/index.js';
import { createSession, destroySession } from '../lib/auth.js';
import { hashPassword, verifyPassword } from '../lib/passwords.js';
import { str } from '../lib/html.js';

const router = Router();

function safeNext(value) {
  const next = str(value);
  return next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : '/dashboard';
}

router.get('/', (req, res) => res.redirect(req.user ? '/dashboard' : '/login'));

router.get('/login', (req, res) => {
  if (req.user) return res.redirect('/dashboard');
  res.render('auth/login', { title: 'Sign in', next: safeNext(req.query.next), error: '', email: '' });
});

router.post('/login', (req, res) => {
  const login = str(req.body.email).trim().toLowerCase();
  const password = str(req.body.password);
  const user = q.one('SELECT * FROM users WHERE lower(email) = ? OR lower(handle) = ?', login, login);
  if (!user || !verifyPassword(password, user.password_hash)) {
    return res.status(401).render('auth/login', { title: 'Sign in', next: safeNext(req.body.next), error: 'Incorrect email or password.', email: login });
  }
  createSession(res, user.id, req.get('user-agent'));
  q.run(`INSERT INTO audit_log (actor_id, action, detail) VALUES (?, 'auth.login', 'Signed in')`, user.id);
  return res.redirect(safeNext(req.body.next));
});

router.get('/register', (req, res) => {
  if (req.user) return res.redirect('/dashboard');
  res.render('auth/register', { title: 'Create account', error: '', values: {} });
});

router.post('/register', (req, res) => {
  const values = {
    full_name: str(req.body.full_name).trim().slice(0, 80),
    email: str(req.body.email).trim().toLowerCase().slice(0, 120),
    job_title: str(req.body.job_title).trim().slice(0, 80)
  };
  const password = str(req.body.password);
  let error = '';
  if (!values.full_name || !values.email || !password) error = 'Please fill in all required fields.';
  else if (!/^[^@\s]+@halcyon-logistics\.test$/.test(values.email)) error = 'Use your @halcyon-logistics.test work e-mail address.';
  else if (password.length < 10) error = 'Passwords must be at least 10 characters.';
  else if (q.one('SELECT id FROM users WHERE email = ?', values.email)) error = 'An account with that e-mail already exists.';
  if (error) return res.status(400).render('auth/register', { title: 'Create account', error, values });

  let handle = values.email.split('@')[0].replace(/[^a-z0-9.]/g, '').slice(0, 30) || 'member';
  if (q.one('SELECT id FROM users WHERE handle = ?', handle)) handle = `${handle}${Math.floor(Math.random() * 900 + 100)}`;
  const palette = ['#4f46e5', '#0891b2', '#16a34a', '#ea580c', '#db2777', '#7c3aed', '#0f766e'];
  const info = q.run(
    `INSERT INTO users (handle, email, password_hash, full_name, job_title, department, avatar_color)
     VALUES (?, ?, ?, ?, ?, '', ?)`,
    handle, values.email, hashPassword(password), values.full_name, values.job_title, palette[Math.floor(Math.random() * palette.length)]
  );
  createSession(res, Number(info.lastInsertRowid), req.get('user-agent'));
  return res.redirect('/dashboard');
});

router.post('/logout', (req, res) => {
  destroySession(req, res);
  res.redirect('/login');
});

export default router;
