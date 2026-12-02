// Solve notification feed (templates/solve-notification.md): the range-wide in-app switch, the solves, and the
// /__solve/ routes. The gateway proxies the app origin's /__solve/ here, so both origins share it.
//
// This announces solves; it never decides them. A solve is recorded only when the existing victim run
// (POST /api/labs/:id/verify, the validator's Chromium) reports one, exactly as before. No timer runs a solve
// check: in this range a solve only ever comes from that request.
//
// One source of truth: the switch and the solves live in files next to progress.json, on the academy's volume.
// Every stream is fed from those files (read about once a second while a stream is open), so an academy process
// sharing the volume hears a solve or a switch change recorded by another one.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';

const REPLAY_MS = 10 * 60 * 1000;   // a page opened up to 10 minutes after a solve still hears about it
const KEEPALIVE_MS = 15 * 1000;     // a comment line this often keeps proxies from closing the stream
const POLL_MS = 1000;               // how often open streams look at the store
const STATIC = {
  'notify.js': 'text/javascript; charset=utf-8',
  'notify-worker.js': 'text/javascript; charset=utf-8',
  'notify.css': 'text/css; charset=utf-8'
};
const STATIC_CACHE = 'max-age=3600';  // one fetch an hour, not a revalidation per page load in a proxy history

function readJson(file, fallback) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.${Math.random().toString(36).slice(2)}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value, null, 2));
  fs.renameSync(tmp, file);
}

/**
 * @param {object} o
 * @param {string} o.dataDir           the academy's state directory (progress.json lives there)
 * @param {string} o.solveDir          the shared notify.js, notify-worker.js and notify.css
 * @param {string[]} o.allowedOrigins  the academy's published origins; the first gives the academy's port
 * @param {() => Promise<string|null>} o.currentInstance  NexaConnect's current instance id. It changes on every
 *        launch or reset, so a solve recorded in an earlier instance has been undone and is not replayed.
 */
export function createSolveFeed({ dataDir, solveDir, allowedOrigins, currentInstance }) {
  // `down` removes the volume and with it these files, which brings the switch back to On.
  const settingsFile = path.join(dataDir, 'solve-settings.json');
  const solvesFile = path.join(dataDir, 'solves.json');   // { <lab>: { instance, generation, title, solved_at, at } }
  const subscribers = new Set();
  let seen = null;      // what the open streams have been told: { inApp, solves: { <lab>: key } }
  let poller = null;

  // The academy is published on the same addresses as its allowed origins (localhost, 127.0.0.1 and the
  // address given to `up`), all on one port. academy_url follows the address the request came in on when it
  // is one of those; anything else (for example a rebound DNS name) falls back to the first.
  const origins = allowedOrigins.map((o) => new URL(o));
  const academyPort = origins[0]?.port || '80';
  const knownHosts = new Set(origins.map((o) => o.hostname));

  function inApp() {
    const stored = readJson(settingsFile, {});
    return typeof stored.in_app === 'boolean' ? stored.in_app : true;
  }

  function readSolves() {
    const stored = readJson(solvesFile, {});
    return Object.entries(stored && typeof stored === 'object' ? stored : {})
      .filter(([, s]) => s && Number.isInteger(s.generation) && s.generation > 0 && typeof s.solved_at === 'string')
      .map(([lab, s]) => ({ lab, ...s }));
  }

  const keyOf = (solve) => `${solve.generation}|${solve.solved_at}`;

  function requestHost(req) {
    let host = '';
    try { host = new URL(`http://${req.headers.host || ''}`).hostname; } catch { host = ''; }
    return knownHosts.has(host) ? host : (origins[0]?.hostname || '127.0.0.1');
  }

  // Always the same fields in the same order, so every replay of one solve is the identical event.
  function publicSolve(solve, host) {
    return {
      lab: solve.lab, title: solve.title, generation: solve.generation, solved_at: solve.solved_at,
      academy_url: `http://${host}:${academyPort}/labs/${encodeURIComponent(solve.lab)}`
    };
  }

  function send(sub, name, data) {
    const block = `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`;
    if (sub.held) sub.held.push(block); else sub.res.write(block);
  }

  /**
   * Look at the store and tell every open stream what changed since the last look: a new solve (from this
   * process or any other on the same volume) or a switch change. Returns what it read.
   */
  function poll() {
    const now = { inApp: inApp(), solves: readSolves() };
    if (seen) {
      if (now.inApp !== seen.inApp) for (const sub of subscribers) send(sub, 'settings', { in_app: now.inApp });
      const fresh = now.solves.filter((s) => seen.solves[s.lab] !== keyOf(s)).sort((a, b) => a.at - b.at);
      for (const solve of fresh) for (const sub of subscribers) send(sub, 'solved', publicSolve(solve, sub.host));
    }
    seen = { inApp: now.inApp, solves: Object.fromEntries(now.solves.map((s) => [s.lab, keyOf(s)])) };
    return now;
  }

  function startPolling() {
    if (!poller) poller = setInterval(poll, POLL_MS);
  }

  function stopPollingIfIdle() {
    if (subscribers.size || !poller) return;
    clearInterval(poller);
    poller = null;
    seen = null;
  }

  /**
   * Record a solve from the victim run. The generation follows NexaConnect's instance id, which changes on
   * every launch or reset of a lab: the first solve in a new instance is a new generation (and is announced);
   * running the check again in the same instance announces nothing new.
   */
  function recordSolve(lab, title, instanceId) {
    const solves = readJson(solvesFile, {});
    const entry = solves[lab] || { instance: null, generation: 0 };
    if (entry.instance === (instanceId || null) && entry.generation > 0) return null;
    const at = Date.now();
    solves[lab] = {
      instance: instanceId || null, generation: entry.generation + 1, title,
      solved_at: new Date(at).toISOString().replace(/\.\d{3}Z$/, 'Z'), at
    };
    writeJson(solvesFile, solves);
    if (seen) poll();   // this process's streams hear it at once; other processes' at their next look
    return solves[lab];
  }

  const router = express.Router();

  // /__solve/ sits outside the academy's own rules (the same-origin checks on /api): no token, no cookie and
  // no CORS headers.
  router.get('/__solve/:file', (req, res, next) => {
    const type = STATIC[req.params.file];
    if (!type) return next();
    res.set({ 'Content-Type': type, 'Cache-Control': STATIC_CACHE });
    res.send(fs.readFileSync(path.join(solveDir, req.params.file)));
  });

  router.get('/__solve/settings', (req, res) => res.json({ in_app: inApp() }));

  router.post('/__solve/settings', (req, res, next) => {
    // JSON only: a plain HTML form from another site cannot send it, so it cannot flip the switch.
    if (!req.is('application/json')) {
      req.resume();
      return res.status(415).type('text/plain').send('send application/json\n');
    }
    next();
  }, express.json({ limit: '1kb' }), (req, res) => {
    if (typeof req.body?.in_app !== 'boolean') return res.status(400).type('text/plain').send('{"in_app": true|false}\n');
    const settings = readJson(settingsFile, {});
    settings.in_app = req.body.in_app;
    writeJson(settingsFile, settings);
    if (seen) poll();
    res.status(204).end();
  });

  router.get('/__solve/events', async (req, res) => {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
      Connection: 'keep-alive'
    });
    // Bring the other streams up to date first, so this one starts from the same view of the store. Live
    // events wait in `held` until the settings and the replay are out, so the order is the contract's.
    const now = poll();
    const sub = { res, host: requestHost(req), held: [] };
    subscribers.add(sub);
    startPolling();
    const keepalive = setInterval(() => res.write(': keepalive\n\n'), KEEPALIVE_MS);
    req.on('close', () => {
      clearInterval(keepalive);
      subscribers.delete(sub);
      stopPollingIfIdle();
    });
    res.write(`event: settings\ndata: ${JSON.stringify({ in_app: now.inApp })}\n\n`);

    // Each lab's latest solve of the last 10 minutes, oldest first, only while it is still that lab's current
    // generation: a launch or reset (a new NexaConnect instance) has undone it.
    const instance = await currentInstance().catch(() => null);
    const replay = now.solves
      .filter((s) => instance && s.instance === instance && Date.now() - s.at <= REPLAY_MS)
      .sort((a, b) => a.at - b.at);
    const live = sub.held;
    sub.held = null;
    if (res.destroyed || res.writableEnded) return;
    for (const solve of replay) send(sub, 'solved', publicSolve(solve, sub.host));
    for (const block of live) res.write(block);
  });

  router.use('/__solve', (req, res) => res.status(404).type('text/plain').send('not found\n'));

  return { router, recordSolve };
}
