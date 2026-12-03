// XSS Academy — training dashboard for the NexaConnect lab.
//
// Runs on its own origin, separate from the intentionally vulnerable business
// application. It never shares cookies or storage with NexaConnect, sends a
// strict Content-Security-Policy, and only accepts state-changing requests
// that come from its own origin as JSON.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import yaml from 'js-yaml';
import { marked } from 'marked';
import sanitizeHtml from 'sanitize-html';
import { createSolveFeed } from './solve.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, '..');

const config = {
  host: process.env.BIND_HOST || '127.0.0.1',
  port: Number(process.env.PORT || 4000),
  labsDir: process.env.LABS_DIR || path.resolve(ROOT, '..', '..', 'labs'),
  appSourceDir: process.env.APP_SOURCE_DIR || path.resolve(ROOT, '..', 'app'),
  dataDir: process.env.DATA_DIR || path.join(ROOT, 'data'),
  controlUrl: (process.env.CONTROL_URL || 'http://127.0.0.1:9100').replace(/\/$/, ''),
  controlToken: process.env.LAB_CONTROL_TOKEN || 'local-development-control-token',
  validatorUrl: (process.env.VALIDATOR_URL || 'http://127.0.0.1:7000').replace(/\/$/, ''),
  publicAppOrigin: (process.env.PUBLIC_APP_ORIGIN || 'http://localhost:8280').replace(/\/$/, ''),
  allowedOrigins: String(process.env.DASHBOARD_ORIGINS || 'http://localhost:8290,http://127.0.0.1:8290').split(',').map((s) => s.trim().replace(/\/$/, '')),
  labPassword: process.env.LAB_ACCOUNT_PASSWORD || 'nexa-lab-2026'
};

const CATEGORIES = {
  reflected: { name: 'Reflected XSS', order: 1 },
  stored: { name: 'Stored XSS', order: 2 },
  dom: { name: 'DOM-based XSS', order: 3 },
  context: { name: 'Context-specific XSS', order: 4 },
  'filter-bypass': { name: 'Filter & sanitization bypass', order: 5 },
  mutation: { name: 'Mutation XSS', order: 6 },
  'second-order': { name: 'Second-order XSS', order: 7 },
  framework: { name: 'Framework-specific XSS', order: 8 },
  // API labs: the category names the API; the lab's `technique` (one of the categories above) is its XSS class.
  'rest-api': { name: 'REST API', order: 9 },
  'soap-api': { name: 'SOAP API', order: 10 },
  'graphql-api': { name: 'GraphQL API', order: 11 }
};

const API_TYPES = { rest: 'REST API', soap: 'SOAP API', graphql: 'GraphQL API' };

// Difficulty levels, easiest first. On the two hard levels the lab page does not name the vulnerable input: the
// input, sink, data flow, root cause and source excerpts are shown once the lab is solved or its walkthrough opened.
const DIFFICULTIES = ['beginner', 'intermediate', 'advanced', 'very-hard', 'insane'];
const HARD_LEVELS = new Set(['very-hard', 'insane']);
const detailsRevealed = (lab, p) => !HARD_LEVELS.has(lab.difficulty) || p.solutionViewed || p.status === 'solved';

const ACCOUNTS = [
  { username: 'alex.rivera', name: 'Alex Rivera', role: 'Member — Senior Product Designer, Product Design team lead', use: 'Your account (attacker)' },
  { username: 'priya.shah', name: 'Priya Shah', role: 'Member — Engineering Manager', use: 'Simulated colleague (victim)' },
  { username: 'marcus.oyelaran', name: 'Marcus Oyelaran', role: 'Support agent — Support Team Lead', use: 'Simulated support agent (victim)' },
  { username: 'dana.whitfield', name: 'Dana Whitfield', role: 'Workspace administrator', use: 'Simulated administrator (victim)' }
];

// ---------- Lab manifests ----------

function loadLabs() {
  return fs.readdirSync(config.labsDir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(config.labsDir, d.name, 'lab-manifest.yaml')))
    .map((d) => yaml.load(fs.readFileSync(path.join(config.labsDir, d.name, 'lab-manifest.yaml'), 'utf8')))
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999));
}
const LABS = loadLabs();
const LAB_BY_ID = new Map(LABS.map((lab) => [lab.id, lab]));

function markdown(text) {
  const html = marked.parse(String(text || ''), { async: false, gfm: true });
  return sanitizeHtml(html, {
    allowedTags: ['p', 'br', 'strong', 'em', 'code', 'pre', 'ul', 'ol', 'li', 'a', 'blockquote', 'h3', 'h4'],
    allowedAttributes: { a: ['href'] },
    allowedSchemes: ['http', 'https']
  });
}

/** Extract the `#region lab:<id>` blocks from the app source files. */
function codeExcerpts(lab) {
  const marker = `lab:${lab.id}`;
  const out = [];
  for (const rel of lab.implementation?.files || []) {
    const local = String(rel).replace(/^services\/app\//, '');
    const file = path.resolve(config.appSourceDir, local);
    if (!file.startsWith(path.resolve(config.appSourceDir) + path.sep) || !fs.existsSync(file)) continue;
    const lines = fs.readFileSync(file, 'utf8').split('\n');
    let start = -1;
    lines.forEach((line, i) => {
      if (line.includes(`#region ${marker}`)) start = i;
      else if (line.includes(`#endregion ${marker}`) && start >= 0) {
        out.push({ file: rel, startLine: start + 1, endLine: i + 1, code: lines.slice(start, i + 1).join('\n') });
        start = -1;
      }
    });
  }
  return out;
}

// ---------- Progress store ----------

const PROGRESS_FILE = path.join(config.dataDir, 'progress.json');

function readProgress() {
  try { return JSON.parse(fs.readFileSync(PROGRESS_FILE, 'utf8')); } catch { return { labs: {} }; }
}

function writeProgress(progress) {
  fs.mkdirSync(config.dataDir, { recursive: true });
  const tmp = PROGRESS_FILE + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(progress, null, 2));
  fs.renameSync(tmp, PROGRESS_FILE);
}

function labProgress(progress, id) {
  return progress.labs[id] || { status: 'not_started', attempts: 0, hintsRevealed: 0, solutionViewed: false };
}

function updateLab(id, fn) {
  const progress = readProgress();
  const entry = labProgress(progress, id);
  fn(entry);
  progress.labs[id] = entry;
  writeProgress(progress);
  return entry;
}

// ---------- Backends ----------

async function control(pathname, body) {
  const res = await fetch(config.controlUrl + pathname, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Lab-Control-Token': config.controlToken },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(15000)
  });
  if (!res.ok) throw new Error(`Application control API returned ${res.status}`);
  return res.json();
}

async function environment() {
  const env = { app: { reachable: false }, validator: { reachable: false } };
  try {
    const state = await control('/control/state');
    env.app = { reachable: true, activeLab: state.activeLab, profile: state.profile, activatedAt: state.activatedAt };
  } catch (err) {
    env.app.error = err.message;
  }
  try {
    const res = await fetch(config.validatorUrl + '/health', { signal: AbortSignal.timeout(5000) });
    env.validator.reachable = res.ok;
  } catch (err) {
    env.validator.error = err.message;
  }
  return env;
}

function labSummary(lab, progress) {
  const p = labProgress(progress, lab.id);
  return {
    id: lab.id, order: lab.order, title: lab.title, category: lab.category, categoryName: CATEGORIES[lab.category]?.name || lab.category,
    difficulty: lab.difficulty, summary: lab.summary, route: lab.application?.route, delivery: lab.completion?.delivery,
    cwe: [lab.cwe?.primary, ...(lab.cwe?.related || []).map((r) => r.id)].filter(Boolean), status: p.status,
    technique: lab.technique || null, techniqueName: lab.technique ? CATEGORIES[lab.technique]?.name || lab.technique : null,
    api: lab.api || null, apiName: lab.api ? API_TYPES[lab.api] || lab.api : null,
    apiEntry: lab.api_entry ? { endpoint: lab.api_entry.endpoint || null, docs: lab.api_entry.docs || null } : null
  };
}

// ---------- HTTP ----------

const app = express();
app.disable('x-powered-by');
app.use((req, res, next) => {
  res.set({
    'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; font-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin',
    'Cross-Origin-Resource-Policy': 'same-origin',
    'X-Frame-Options': 'DENY'
  });
  next();
});
app.get('/healthz', (req, res) => res.json({ ok: true, labs: LABS.length }));

// Solve notification (/__solve/): served here for the academy, and proxied by the gateway for NexaConnect.
const solveFeed = createSolveFeed({
  dataDir: config.dataDir,
  solveDir: path.join(ROOT, 'solve'),
  allowedOrigins: config.allowedOrigins,
  // A launch or reset gives NexaConnect a new instance id; only solves of the current one are replayed.
  currentInstance: async () => {
    const res = await fetch(`${config.controlUrl}/control/state`, {
      headers: { 'X-Lab-Control-Token': config.controlToken }, signal: AbortSignal.timeout(3000)
    });
    return res.ok ? (await res.json()).instanceId || null : null;
  }
});
app.use(solveFeed.router);

// Each lab's page is its own document so its solve-notification script carries data-lab (the script reads it
// once, at load). The rest of the academy keeps its hash routes; old #/labs/<id> links redirect here.
const INDEX_HTML = fs.readFileSync(path.join(ROOT, 'public', 'index.html'), 'utf8');
const NOTIFY_TAG = '<script src="/__solve/notify.js" data-surface="academy" defer></script>';
if (!INDEX_HTML.includes(NOTIFY_TAG)) throw new Error('public/index.html must load /__solve/notify.js');
app.get('/labs/:id', (req, res, next) => {
  const lab = LAB_BY_ID.get(req.params.id);
  if (!lab) return next();
  res.type('html').send(INDEX_HTML.replace(NOTIFY_TAG, `<script src="/__solve/notify.js" data-surface="academy" data-lab="${lab.id}" defer></script>`));
});

app.use(express.static(path.join(ROOT, 'public'), { index: 'index.html', maxAge: 0 }));
app.use(express.json({ limit: '20kb' }));

// State-changing requests must come from the dashboard itself. The vulnerable
// application runs on a different port of the same host (same site, different
// origin), so XSS payloads there must not be able to drive the dashboard.
app.use('/api', (req, res, next) => {
  if (req.method === 'GET') return next();
  const origin = req.get('origin');
  if (!origin || !config.allowedOrigins.includes(origin)) return res.status(403).json({ error: 'Cross-origin request refused' });
  if (!req.is('application/json')) return res.status(415).json({ error: 'JSON required' });
  next();
});

app.get('/api/overview', async (req, res) => {
  const progress = readProgress();
  const labs = LABS.map((lab) => labSummary(lab, progress));
  const categories = Object.entries(CATEGORIES).map(([id, c]) => ({
    id, name: c.name, total: labs.filter((l) => l.category === id).length, solved: labs.filter((l) => l.category === id && l.status === 'solved').length
  }));
  res.json({
    labs, categories,
    difficulties: DIFFICULTIES.map((d) => ({ id: d, total: labs.filter((l) => l.difficulty === d).length, solved: labs.filter((l) => l.difficulty === d && l.status === 'solved').length })),
    totals: { total: labs.length, solved: labs.filter((l) => l.status === 'solved').length, inProgress: labs.filter((l) => l.status === 'in_progress').length },
    environment: await environment(),
    appOrigin: config.publicAppOrigin
  });
});

app.get('/api/labs/:id', async (req, res) => {
  const lab = LAB_BY_ID.get(req.params.id);
  if (!lab) return res.status(404).json({ error: 'Unknown lab' });
  const progress = readProgress();
  const p = labProgress(progress, lab.id);
  const index = LABS.indexOf(lab);
  const revealed = detailsRevealed(lab, p);
  res.json({
    lab: {
      ...labSummary(lab, progress),
      descriptionHtml: markdown(lab.description),
      // Very Hard and Insane labs keep the request that carries the payload to themselves until solved or the walkthrough is opened.
      application: revealed ? lab.application : { feature: lab.application?.feature, route: lab.application?.route }, detailsHidden: !revealed,
      vulnerableInput: revealed ? lab.vulnerable_input : null, outputContext: revealed ? lab.output_context : null, sink: revealed ? lab.sink : null,
      cwe: lab.cwe, learningObjectives: lab.learning_objectives, prerequisites: lab.prerequisites,
      completion: { condition: lab.completion?.condition, delivery: lab.completion?.delivery, victim: lab.completion?.victim, urlPattern: lab.completion?.url_pattern },
      reset: lab.reset, implementation: revealed ? lab.implementation : null, hintCount: (lab.hints || []).length,
      hints: (lab.hints || []).slice(0, p.hintsRevealed),
      solution: p.solutionViewed || p.status === 'solved' ? { payload: lab.solution?.payload, walkthroughHtml: markdown(lab.solution?.walkthrough) } : null,
      code: revealed ? codeExcerpts(lab) : [],
      previous: LABS[index - 1]?.id || null, next: LABS[index + 1]?.id || null
    },
    progress: p,
    accounts: ACCOUNTS.map((a) => ({ ...a, password: config.labPassword, involved: a.username === lab.accounts?.attacker || a.username === lab.completion?.victim })),
    environment: await environment(),
    appOrigin: config.publicAppOrigin
  });
});

app.get('/api/labs/:id/manifest.yaml', (req, res) => {
  const lab = LAB_BY_ID.get(req.params.id);
  if (!lab) return res.status(404).json({ error: 'Unknown lab' });
  if (!detailsRevealed(lab, labProgress(readProgress(), lab.id))) return res.status(403).json({ error: 'The manifest of a Very Hard or Insane lab is available once the lab is solved or its walkthrough is opened.' });
  res.type('text/yaml').set('Content-Disposition', `attachment; filename="${lab.id}.lab-manifest.yaml"`)
    .send(fs.readFileSync(path.join(config.labsDir, lab.id, 'lab-manifest.yaml'), 'utf8'));
});

app.post('/api/labs/:id/launch', async (req, res) => {
  const lab = LAB_BY_ID.get(req.params.id);
  if (!lab) return res.status(404).json({ error: 'Unknown lab' });
  const profile = req.body?.profile === 'secure' ? 'secure' : 'vulnerable';
  try {
    const state = await control('/control/activate', { labId: lab.id, profile });
    const progress = updateLab(lab.id, (p) => {
      if (p.status === 'not_started') p.status = 'in_progress';
      p.startedAt = p.startedAt || new Date().toISOString();
      p.lastLaunchedAt = new Date().toISOString();
    });
    res.json({ state, progress });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.post('/api/labs/:id/reset', async (req, res) => {
  const lab = LAB_BY_ID.get(req.params.id);
  if (!lab) return res.status(404).json({ error: 'Unknown lab' });
  try {
    const current = await control('/control/state');
    const profile = current.activeLab === lab.id ? current.profile : 'vulnerable';
    res.json({ state: await control('/control/activate', { labId: lab.id, profile }) });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.post('/api/labs/:id/hint', (req, res) => {
  const lab = LAB_BY_ID.get(req.params.id);
  if (!lab) return res.status(404).json({ error: 'Unknown lab' });
  const p = updateLab(lab.id, (entry) => { entry.hintsRevealed = Math.min((entry.hintsRevealed || 0) + 1, (lab.hints || []).length); });
  res.json({ hints: (lab.hints || []).slice(0, p.hintsRevealed), hintCount: (lab.hints || []).length });
});

app.post('/api/labs/:id/solution', (req, res) => {
  const lab = LAB_BY_ID.get(req.params.id);
  if (!lab) return res.status(404).json({ error: 'Unknown lab' });
  updateLab(lab.id, (entry) => { entry.solutionViewed = true; });
  res.json({ payload: lab.solution?.payload, walkthroughHtml: markdown(lab.solution?.walkthrough) });
});

app.post('/api/labs/:id/verify', async (req, res) => {
  const lab = LAB_BY_ID.get(req.params.id);
  if (!lab) return res.status(404).json({ error: 'Unknown lab' });
  let state;
  try {
    state = await control('/control/state');
  } catch (err) {
    return res.status(502).json({ error: err.message });
  }
  if (state.activeLab !== lab.id) return res.status(409).json({ error: 'This lab is not running. Launch it first — that also resets the application.' });
  let result;
  try {
    const vr = await fetch(config.validatorUrl + '/runs', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ labId: lab.id, deliveredUrl: String(req.body?.deliveredUrl || '').slice(0, 4000) }),
      signal: AbortSignal.timeout(90000)
    });
    result = await vr.json();
    if (!vr.ok) throw new Error(result.error || `Validator returned ${vr.status}`);
  } catch (err) {
    return res.status(502).json({ error: `Validator unavailable: ${err.message}` });
  }
  const solvedNow = result.solved && state.profile === 'vulnerable';
  const progress = updateLab(lab.id, (p) => {
    p.attempts = (p.attempts || 0) + 1;
    p.lastAttemptAt = new Date().toISOString();
    if (p.status === 'not_started') p.status = 'in_progress';
    if (solvedNow && p.status !== 'solved') {
      p.status = 'solved';
      p.solvedAt = new Date().toISOString();
      p.evidence = result.executions.find((e) => e.originMatches && e.routeMatches) || null;
    }
  });
  // Announce the solve to every open academy and app page (the verdict above is unchanged by this).
  if (solvedNow) solveFeed.recordSolve(lab.id, lab.title, state.instanceId);
  res.json({ result, profile: state.profile, solvedNow, progress });
});

app.post('/api/environment/stop', async (req, res) => {
  try {
    res.json({ state: await control('/control/activate', { labId: null, profile: 'secure' }) });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
});

app.post('/api/progress/reset', (req, res) => {
  writeProgress({ labs: {} });
  res.json({ ok: true });
});

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));
app.use((req, res) => res.sendFile(path.join(ROOT, 'public', 'index.html')));

app.listen(config.port, config.host, () => {
  console.log(`[dashboard] listening on http://${config.host}:${config.port} — ${LABS.length} labs loaded`);
});
