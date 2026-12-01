// Browser automation for lab validation.
//
// Every run uses a brand-new, isolated browser context (no shared cookies,
// storage or cache). Network access is restricted to the NexaConnect origin:
// any other request — external hosts, the dashboard, the control API, file:
// URLs — is aborted before it leaves the browser.
//
// Completion is decided by observing real execution in Chromium: a lab is
// solved when an alert()/confirm()/prompt() dialog opens on the NexaConnect
// origin while the simulated user is on the lab's route. Submitted payload
// strings are never inspected.
import { chromium } from 'playwright';
import { config } from './config.js';

let sharedBrowser = null;

export async function getBrowser() {
  if (sharedBrowser?.isConnected()) return sharedBrowser;
  sharedBrowser = await chromium.launch({
    headless: true,
    executablePath: config.chromiumPath,
    // Keep Chromium's own security features enabled. No --disable-web-security,
    // no --disable-xss-auditor style flags.
    args: ['--disable-dev-shm-usage', '--no-first-run', '--disable-background-networking', '--disable-sync', '--metrics-recording-only']
  });
  return sharedBrowser;
}

export async function closeBrowser() {
  await sharedBrowser?.close().catch(() => {});
  sharedBrowser = null;
}

/** Fresh isolated context limited to the app origin. */
export async function newIsolatedContext(browser) {
  const context = await browser.newContext({
    baseURL: config.appOrigin,
    serviceWorkers: 'block',
    viewport: { width: 1366, height: 900 },
    locale: 'en-GB',
    timezoneId: 'Europe/London',
    acceptDownloads: false
  });
  const allowed = new URL(config.appOrigin).origin;
  await context.route('**/*', (route) => {
    let origin = '';
    try { origin = new URL(route.request().url()).origin; } catch { origin = ''; }
    return origin === allowed ? route.continue() : route.abort('blockedbyclient');
  });
  context.setDefaultTimeout(config.stepTimeoutMs);
  context.setDefaultNavigationTimeout(config.stepTimeoutMs);
  return context;
}

/** Map a trainee-supplied URL to the internal app origin, or throw. */
export function resolveDeliveredUrl(input, lab) {
  const raw = String(input || '').trim();
  if (!raw) throw new Error('Paste the link you want to send to the victim.');
  let url;
  try {
    url = new URL(raw, config.publicAppOrigins[0] + '/');
  } catch {
    throw new Error('That is not a valid URL.');
  }
  const okOrigins = new Set([...config.publicAppOrigins, new URL(config.appOrigin).origin]);
  if (!okOrigins.has(url.origin)) {
    throw new Error(`Links must point at NexaConnect (${[...new Set(config.publicAppOrigins)].join(' or ')}). External destinations are never visited.`);
  }
  const pattern = lab.completion?.url_pattern;
  if (pattern && !new RegExp(pattern).test(url.pathname)) {
    throw new Error(`For this lab the victim only follows links to ${lab.application?.route || 'the feature under test'}.`);
  }
  return config.appOrigin + url.pathname + url.search + url.hash;
}

function interpolate(value, ctx) {
  return String(value).replace(/\{\{\s*(\w+)\s*\}\}/g, (_, key) => (ctx[key] ?? ''));
}

function locatorFor(page, spec) {
  const def = typeof spec === 'string' ? { selector: spec } : spec;
  let locator = page.locator(def.selector);
  if (def.text) locator = locator.filter({ hasText: def.text });
  if (def.last) return locator.last();
  if (Number.isInteger(def.nth)) return locator.nth(def.nth);
  return locator.first();
}

async function csrfFromPage(page) {
  return page.locator('meta[name="csrf-token"]').getAttribute('content').catch(() => '');
}

/**
 * Execute the small step language used in lab manifests.
 * Returns a log of executed steps for the dashboard.
 */
export async function runSteps(page, steps, ctx) {
  const log = [];
  for (const step of steps || []) {
    const [kind, arg] = Object.entries(step)[0];
    const started = Date.now();
    try {
      switch (kind) {
        case 'login': {
          const handle = arg === 'victim' ? ctx.victim : arg === 'attacker' ? ctx.attacker : arg;
          await page.goto('/login');
          await page.fill('#email', handle);
          await page.fill('#password', config.labPassword);
          await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('#login-submit')]);
          break;
        }
        case 'goto':
          await page.goto(interpolate(arg, ctx), { waitUntil: 'load' });
          break;
        case 'click':
          await locatorFor(page, arg).click();
          break;
        case 'clickAndWait':
          await Promise.all([page.waitForLoadState('load'), locatorFor(page, arg).click()]);
          break;
        case 'hover':
          await locatorFor(page, arg).hover();
          break;
        case 'fill':
          await locatorFor(page, arg).fill(interpolate(arg.value, ctx));
          break;
        case 'select':
          await locatorFor(page, arg).selectOption(String(arg.value));
          break;
        case 'press':
          await locatorFor(page, arg).press(arg.key);
          break;
        case 'check':
          await locatorFor(page, arg).check();
          break;
        case 'waitFor':
          await locatorFor(page, arg).waitFor({ state: 'attached' });
          break;
        case 'wait':
          await page.waitForTimeout(Math.min(Number(arg) || 0, 5000));
          break;
        case 'upload':
          await locatorFor(page, arg).setInputFiles({ name: interpolate(arg.name, ctx), mimeType: arg.mimeType || 'application/octet-stream', buffer: Buffer.from(interpolate(arg.content, ctx), 'utf8') });
          break;
        case 'post': {
          // Raw form submission from the signed-in page, the way a user with
          // the browser's developer tools (or an intercepting proxy) would.
          const token = await csrfFromPage(page);
          const form = Object.fromEntries(Object.entries(arg.form || {}).map(([k, v]) => [k, interpolate(v, ctx)]));
          const response = await page.request.post(interpolate(arg.path, ctx), { form: { ...form, _csrf: token }, maxRedirects: 0 });
          if (response.status() >= 400) throw new Error(`POST ${arg.path} returned ${response.status()}`);
          break;
        }
        case 'api': {
          const token = await csrfFromPage(page);
          const response = await page.request.fetch(interpolate(arg.path, ctx), {
            method: arg.method || 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': token },
            data: JSON.parse(interpolate(JSON.stringify(arg.json || {}), ctx))
          });
          if (response.status() >= 400) throw new Error(`${arg.method || 'POST'} ${arg.path} returned ${response.status()}`);
          break;
        }
        default:
          throw new Error(`Unknown step "${kind}"`);
      }
      log.push({ step: kind, detail: describe(kind, arg, ctx), ok: true, ms: Date.now() - started });
    } catch (err) {
      log.push({ step: kind, detail: describe(kind, arg, ctx), ok: false, error: String(err.message || err).split('\n')[0], ms: Date.now() - started });
      if (!step.optional) throw Object.assign(new Error(`Step "${kind}" failed: ${String(err.message || err).split('\n')[0]}`), { log });
    }
  }
  return log;
}

function describe(kind, arg, ctx) {
  if (kind === 'login') return `Sign in as ${arg === 'victim' ? ctx.victim : arg === 'attacker' ? ctx.attacker : arg}`;
  if (kind === 'goto') return `Open ${interpolate(arg, ctx).replace(config.appOrigin, '')}`;
  if (kind === 'wait') return `Wait ${arg} ms`;
  if (typeof arg === 'string') return `${kind} ${arg}`;
  return `${kind} ${arg?.selector || arg?.path || ''}`.trim();
}

/**
 * Simulate the lab's victim and report whether script execution occurred
 * on the expected route.
 */
export async function runVictim(browser, lab, { deliveredUrl } = {}) {
  const completion = lab.completion || {};
  const started = Date.now();
  const ctx = { victim: completion.victim, attacker: lab.accounts?.attacker, deliveredUrl: '' };
  const result = { labId: lab.id, solved: false, executions: [], console: [], pageErrors: [], blockedRequests: [], steps: [], error: null, durationMs: 0 };
  if (completion.delivery === 'url') {
    try {
      ctx.deliveredUrl = resolveDeliveredUrl(deliveredUrl, lab);
    } catch (err) {
      result.error = err.message;
      return result;
    }
  }
  const context = await newIsolatedContext(browser);
  const appOrigin = new URL(config.appOrigin).origin;
  const routePattern = new RegExp(completion.route_pattern || '.*');
  try {
    const page = await context.newPage();
    page.on('dialog', async (dialog) => {
      let where = page.url();
      result.executions.push({ type: dialog.type(), message: dialog.message().slice(0, 300), url: where.replace(config.appOrigin, ''), at: new Date().toISOString(), originMatches: where.startsWith(appOrigin), routeMatches: (() => { try { return routePattern.test(new URL(where).pathname); } catch { return false; } })() });
      await dialog.dismiss().catch(() => {});
    });
    page.on('console', (msg) => { if (result.console.length < 100) result.console.push({ type: msg.type(), text: msg.text().slice(0, 500) }); });
    page.on('pageerror', (err) => { if (result.pageErrors.length < 50) result.pageErrors.push(String(err.message || err).slice(0, 500)); });
    page.on('requestfailed', (req) => {
      if (req.failure()?.errorText?.includes('BLOCKED_BY_CLIENT') && result.blockedRequests.length < 20) result.blockedRequests.push(req.url().slice(0, 200));
    });
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('Victim simulation timed out')), config.runTimeoutMs));
    result.steps = await Promise.race([runSteps(page, completion.victim_steps, ctx), timeout]);
    await page.waitForTimeout(500);
  } catch (err) {
    result.error = err.message;
    if (err.log) result.steps = err.log;
  } finally {
    await context.close().catch(() => {});
  }
  result.solved = result.executions.some((e) => e.originMatches && e.routeMatches);
  result.durationMs = Date.now() - started;
  return result;
}

/** Run the reference exploit as the attacker (used by regression tests). */
export async function runAttacker(browser, lab) {
  const reg = lab.regression || {};
  const context = await newIsolatedContext(browser);
  const ctx = { victim: lab.completion?.victim, attacker: lab.accounts?.attacker, deliveredUrl: '' };
  try {
    const page = await context.newPage();
    page.on('dialog', (d) => d.dismiss().catch(() => {}));
    return await runSteps(page, reg.attacker_steps || [], ctx);
  } finally {
    await context.close().catch(() => {});
  }
}

export async function controlRequest(pathname, body) {
  const res = await fetch(config.controlUrl + pathname, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', 'X-Lab-Control-Token': config.controlToken },
    body: body ? JSON.stringify(body) : undefined
  });
  if (!res.ok) throw new Error(`Control API ${pathname} returned ${res.status}`);
  return res.json();
}
