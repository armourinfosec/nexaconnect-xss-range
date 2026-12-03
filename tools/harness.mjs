// Local harness used by main.py:
//   node tools/harness.mjs screenshot <file.png>   capture the training dashboard
//   node tools/harness.mjs self-test  <file.json>  sign in, browse, solve a lab, check the UI
//
// It starts NexaConnect, the validator API and the dashboard as local Node
// processes on free loopback ports (no Docker needed), drives them with
// Playwright/Chromium, writes the result and shuts everything down.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SERVICES = path.join(ROOT, 'services');
const LAB_COUNT = fs.readdirSync(path.join(ROOT, 'labs'), { withFileTypes: true })
  .filter((d) => d.isDirectory() && fs.existsSync(path.join(ROOT, 'labs', d.name, 'lab-manifest.yaml'))).length;
const { chromium } = await import(pathToFileURL(path.join(SERVICES, 'validator', 'node_modules', 'playwright', 'index.mjs')).href);

function freePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); });
    srv.on('error', reject);
  });
}

function findChromium() {
  if (process.env.CHROMIUM_PATH && fs.existsSync(process.env.CHROMIUM_PATH)) return process.env.CHROMIUM_PATH;
  try { if (fs.existsSync(chromium.executablePath())) return undefined; } catch { /* not installed */ }
  const cache = process.env.PLAYWRIGHT_BROWSERS_PATH || path.join(os.homedir(), '.cache', 'ms-playwright');
  const candidates = [];
  if (fs.existsSync(cache)) {
    for (const dir of fs.readdirSync(cache).filter((d) => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split('-')[1]) - Number(a.split('-')[1]))) {
      for (const sub of ['chrome-linux64/chrome', 'chrome-linux/chrome', 'chrome-mac/Chromium.app/Contents/MacOS/Chromium', 'chrome-win/chrome.exe', 'chrome-win64/chrome.exe']) {
        candidates.push(path.join(cache, dir, sub));
      }
    }
  }
  candidates.push('/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/google-chrome');
  return candidates.find((c) => fs.existsSync(c));
}

async function waitFor(url, timeoutMs = 30000) {
  const end = Date.now() + timeoutMs;
  while (Date.now() < end) {
    try { const r = await fetch(url); if (r.ok) return; } catch { /* not yet */ }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function startStack() {
  const [appPort, controlPort, validatorPort, dashboardPort] = await Promise.all([freePort(), freePort(), freePort(), freePort()]);
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'nexa-harness-'));
  const token = `harness-${process.pid}-${Date.now()}`;
  const chromiumPath = findChromium();
  const common = { ...process.env, LAB_CONTROL_TOKEN: token, BIND_HOST: '127.0.0.1', NODE_ENV: 'production' };
  const appOrigin = `http://127.0.0.1:${appPort}`;
  const procs = [
    spawn(process.execPath, ['src/server.js'], { cwd: path.join(SERVICES, 'app'), env: { ...common, PORT: String(appPort), CONTROL_PORT: String(controlPort), DATA_DIR: path.join(tmp, 'app') }, stdio: 'ignore' }),
    spawn(process.execPath, ['src/server.js'], { cwd: path.join(SERVICES, 'validator'), env: { ...common, PORT: String(validatorPort), APP_ORIGIN: appOrigin, CONTROL_URL: `http://127.0.0.1:${controlPort}`, PUBLIC_APP_ORIGINS: appOrigin, ...(chromiumPath ? { CHROMIUM_PATH: chromiumPath } : {}) }, stdio: 'ignore' }),
    spawn(process.execPath, ['src/server.js'], { cwd: path.join(SERVICES, 'dashboard'), env: { ...common, PORT: String(dashboardPort), DATA_DIR: path.join(tmp, 'dashboard'), CONTROL_URL: `http://127.0.0.1:${controlPort}`, VALIDATOR_URL: `http://127.0.0.1:${validatorPort}`, PUBLIC_APP_ORIGIN: appOrigin, DASHBOARD_ORIGINS: `http://127.0.0.1:${dashboardPort}` }, stdio: 'ignore' })
  ];
  const stop = () => { for (const p of procs) { try { p.kill('SIGTERM'); } catch { /* gone */ } } fs.rmSync(tmp, { recursive: true, force: true }); };
  process.on('exit', stop);
  await Promise.all([
    waitFor(`http://127.0.0.1:${controlPort}/control/health`),
    waitFor(`http://127.0.0.1:${validatorPort}/health`),
    waitFor(`http://127.0.0.1:${dashboardPort}/healthz`)
  ]);
  return { appOrigin, dashboardOrigin: `http://127.0.0.1:${dashboardPort}`, controlUrl: `http://127.0.0.1:${controlPort}`, token, chromiumPath, stop };
}

async function login(page, appOrigin, handle) {
  await page.goto(`${appOrigin}/login`);
  await page.fill('#email', handle);
  await page.fill('#password', process.env.LAB_ACCOUNT_PASSWORD || 'nexa-lab-2026');
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('#login-submit')]);
}

async function screenshot(file) {
  const stack = await startStack();
  const browser = await chromium.launch({ executablePath: stack.chromiumPath });
  try {
    const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 })).newPage();
    await page.goto(`${stack.dashboardOrigin}/`);
    await page.waitForSelector('.lab-card');
    await page.waitForTimeout(400);
    fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
    await page.screenshot({ path: path.resolve(file) });
    console.log(`Saved ${path.resolve(file)}`);
  } finally {
    await browser.close();
    stack.stop();
  }
}

async function dashApi(stack, pathname, body) {
  const res = await fetch(stack.dashboardOrigin + pathname, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', Origin: stack.dashboardOrigin },
    body: body ? JSON.stringify(body) : undefined
  });
  return res.json();
}

async function selfTest(file) {
  const steps = [];
  const record = (step, passed, detail) => steps.push({ step, passed: Boolean(passed), detail });
  const stack = await startStack();
  const browser = await chromium.launch({ executablePath: stack.chromiumPath });
  try {
    // move: sign in and walk through the main business workflows.
    const page = await (await browser.newContext({ viewport: { width: 1366, height: 900 } })).newPage();
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await login(page, stack.appOrigin, 'alex.rivera');
    const visited = [];
    for (const url of ['/dashboard', '/projects', '/projects/P-1042/comments', '/teams/design', '/messages', '/files', '/support/tickets', '/reports']) {
      const res = await page.goto(stack.appOrigin + url);
      await page.waitForLoadState('networkidle');
      if (res.status() === 200) visited.push(url);
    }
    record('move', visited.length === 8 && errors.length === 0, `signed in as alex.rivera and opened ${visited.length}/8 pages (${visited.join(', ')}); ${errors.length} script errors`);

    // act: launch a lab, deliver an exploit link, verify in Chromium; then confirm the patched build blocks it.
    await dashApi(stack, '/api/labs/reflected-search/launch', { profile: 'vulnerable' });
    const link = `${stack.appOrigin}/search?q=%3Cimg%20src%3Dx%20onerror%3Dalert(document.domain)%3E`;
    const vuln = await dashApi(stack, '/api/labs/reflected-search/verify', { deliveredUrl: link });
    await dashApi(stack, '/api/labs/reflected-search/launch', { profile: 'secure' });
    const secure = await dashApi(stack, '/api/labs/reflected-search/verify', { deliveredUrl: link });
    const hit = vuln.result?.executions?.find((e) => e.routeMatches);
    record('act', vuln.solvedNow === true && secure.result?.solved === false,
      `reflected-search: vulnerable build ${vuln.solvedNow ? `solved — ${hit?.type}(${hit?.message}) on ${hit?.url?.split('?')[0]}` : 'NOT solved'}; patched build ${secure.result?.executions?.length === 0 ? 'blocked the exploit' : 'still executed'}`);

    // hud: the dashboard shows the catalog and progress; the app shows its navigation and user.
    const dash = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
    await dash.goto(`${stack.dashboardOrigin}/`);
    await dash.waitForSelector('.lab-card');
    const cards = await dash.locator('.lab-card').count();
    const progress = (await dash.locator('.stat-row strong').first().textContent())?.trim();
    const env = (await dash.locator('#env-status .pill').first().textContent())?.trim();
    // Launching a lab rebuilt the database and revoked sessions: sign in again.
    await login(page, stack.appOrigin, 'alex.rivera');
    await page.goto(`${stack.appOrigin}/dashboard`);
    const userName = (await page.locator('.user-menu .who strong').textContent())?.trim();
    const navItems = await page.locator('.sidebar .nav-link').count();
    record('hud', cards === LAB_COUNT && progress === `1 / ${LAB_COUNT}` && userName === 'Alex Rivera' && navItems >= 10,
      `dashboard shows ${cards} lab cards, progress ${progress}, status "${env}"; NexaConnect shows ${navItems} navigation items and the signed-in user ${userName}`);
  } catch (err) {
    record('error', false, String(err.message || err));
  } finally {
    await browser.close();
    stack.stop();
  }
  fs.mkdirSync(path.dirname(path.resolve(file)), { recursive: true });
  fs.writeFileSync(path.resolve(file), JSON.stringify({ version: 1, steps }, null, 2));
  console.log(JSON.stringify({ version: 1, steps }, null, 2));
  return steps.every((s) => s.passed);
}

const [mode, out] = process.argv.slice(2);
if (mode === 'screenshot' && out) {
  await screenshot(out);
  process.exit(0);
} else if (mode === 'self-test' && out) {
  process.exit((await selfTest(out)) ? 0 : 1);
} else {
  console.error('usage: node tools/harness.mjs screenshot <file.png> | self-test <file.json>');
  process.exit(2);
}
