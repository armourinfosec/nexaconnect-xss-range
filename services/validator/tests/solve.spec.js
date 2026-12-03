// Solve notification (templates/solve-notification.md): the /__solve/ contract, the gateway's script tag, the
// academy's toast, banner and switch, and proof that the victim browser and its verdicts are untouched.
//
// `./nexaconnect test` starts throwaway containers for this file and removes them afterwards:
//   SOLVE_DASHBOARD_URL, SOLVE_DASHBOARD_2_URL  two academy processes from the lab's image sharing one throwaway
//                        volume, so solving labs here never changes the learner's progress or switch;
//   SOLVE_GATEWAY_HOST   a gateway from the lab's image and nginx.conf that publishes no port, in front of the
//                        range's app and of the first throwaway academy (its /__solve/ goes there), so app pages
//                        through it hear the solves recorded here.
// The range's own academy (DASHBOARD_URL) is only read, except where a test says otherwise.
import http from 'node:http';
import crypto from 'node:crypto';
import { test, expect } from '@playwright/test';
import { config } from '../src/config.js';
import { loadManifests, loadManifest } from '../src/manifests.js';
import { controlRequest, runAttacker, runVictim } from '../src/runner.js';

const SOLVE_DASHBOARD = (process.env.SOLVE_DASHBOARD_URL || '').replace(/\/$/, '');
const SOLVE_DASHBOARD_2 = (process.env.SOLVE_DASHBOARD_2_URL || '').replace(/\/$/, '');
const GATEWAY_HOST = process.env.SOLVE_GATEWAY_HOST || '';
const APP_VIA_GATEWAY = `http://${GATEWAY_HOST}:8080`;
const ACADEMY_VIA_GATEWAY = `http://${GATEWAY_HOST}:8090`;
const REAL_DASHBOARD = (process.env.DASHBOARD_URL || 'http://dashboard:4000').replace(/\/$/, '');
const APP_DIRECT = config.appOrigin;   // http://nexaconnect:3000, where the victim browser goes

const TAG = '<script src="/__solve/notify.js" data-surface="app" defer></script>';
// sha256 of templates/solve-notification/notify.js, notify-worker.js and notify.css (tests/test_solve_store.py
// checks the copies in services/dashboard/solve/ against the same values).
const SHARED_SHA256 = {
  'notify.js': '018f1ba786dbdccce6cf6cb3b19c01d88e86242e78377171a55fd3aa28f40353',
  'notify-worker.js': '97b7ce59b12ccea525d2e997b9c9140bde80375817f9ffe52469717a2e057527',
  'notify.css': '30e2dd8e1f4d5ea42e90a3015691dff5fcc66545225e95f551b790e581d9e852'
};
const ACADEMY_PORT = '8290';   // the academy's published port; academy_url uses it on the requested address
const ISO_UTC = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/;
const JSON_HEADERS = { 'Content-Type': 'application/json' };

test.describe.configure({ mode: 'serial' });

/** One HTTP request with any headers (Host included), the way a learner's browser reaches the range. */
function request(url, { method = 'GET', headers = {}, body } = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(url, { method, headers }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({ status: res.statusCode, headers: res.headers, buf, text: buf.toString('utf8') });
      });
    });
    req.setTimeout(100_000, () => req.destroy(new Error(`timeout: ${method} ${url}`)));
    req.on('error', reject);
    if (body !== undefined) req.write(typeof body === 'string' ? body : JSON.stringify(body));
    req.end();
  });
}

const setSwitch = (base, value) => request(`${base}/__solve/settings`, { method: 'POST', headers: JSON_HEADERS, body: { in_app: value } });
const getSwitch = async (base) => JSON.parse((await request(`${base}/__solve/settings`)).text);

/** The academy's own state-changing API (same-origin JSON), as the academy page calls it. */
async function academyApi(base, path, body) {
  const res = await request(`${base}${path}`, {
    method: 'POST', body, headers: { ...JSON_HEADERS, Origin: `http://127.0.0.1:${ACADEMY_PORT}` }
  });
  expect(res.status, `${path}: ${res.text}`).toBe(200);
  return JSON.parse(res.text);
}

/** Launch a lab on the vulnerable build and deliver its reference exploit, through an academy's API. */
async function solveThrough(base, lab) {
  await academyApi(base, `/api/labs/${lab.id}/launch`, { profile: 'vulnerable' });
  const verify = await academyApi(base, `/api/labs/${lab.id}/verify`, { deliveredUrl: `http://127.0.0.1:8280${lab.regression.deliver}` });
  expect(verify.solvedNow, JSON.stringify(verify.result)).toBe(true);
  return Date.now();
}

/** An open /__solve/events stream; collects every event (with its raw data line) and keepalive comment. */
function openStream(url, headers = {}) {
  const events = [];
  const waiters = new Set();
  let req;
  const ready = new Promise((resolve, reject) => {
    req = http.get(url, { headers: { Accept: 'text/event-stream', ...headers } }, (res) => {
      resolve(res);
      res.setEncoding('utf8');
      let pending = '';
      res.on('data', (chunk) => {
        pending += chunk;
        let cut;
        while ((cut = pending.indexOf('\n\n')) !== -1) {
          const block = pending.slice(0, cut);
          pending = pending.slice(cut + 2);
          const name = /^event: (.*)$/m.exec(block)?.[1] || (block.startsWith(':') ? 'comment' : 'message');
          const raw = /^data: (.*)$/m.exec(block)?.[1];
          events.push({ name, raw, data: raw ? JSON.parse(raw) : block, at: Date.now() });
          for (const w of waiters) w();
        }
      });
    });
    req.on('error', reject);
  });
  return {
    events,
    ready,
    /** The first event at or after index `from` that matches, or a failure after `ms`. */
    async next(match, ms = 5000, from = 0) {
      const deadline = Date.now() + ms;
      for (;;) {
        const found = events.slice(from).find(match);
        if (found) return found;
        if (Date.now() > deadline) throw new Error(`no matching event within ${ms} ms; got ${JSON.stringify(events)}`);
        await new Promise((resolve) => {
          const done = () => { waiters.delete(done); clearTimeout(timer); resolve(); };
          const timer = setTimeout(done, 100);
          waiters.add(done);
        });
      }
    },
    close() { req?.destroy(); }
  };
}

const solvedEvents = (stream, lab) => stream.events.filter((e) => e.name === 'solved' && (!lab || e.data.lab === lab));

/** What a page opening now is told: the settings and the replayed solves (waits for the replay to settle). */
async function replayOf(base, headers = {}) {
  const stream = openStream(`${base}/__solve/events`, headers);
  try {
    await stream.ready;
    await stream.next((e) => e.name === 'settings', 3000);
    await new Promise((r) => setTimeout(r, 1500));   // the replay follows once the app's instance is known
    return stream.events;
  } finally {
    stream.close();
  }
}

test.beforeAll(async () => {
  for (const [name, value] of Object.entries({ SOLVE_DASHBOARD, SOLVE_DASHBOARD_2, GATEWAY_HOST })) {
    expect(value, `${name}: run this file with ./nexaconnect test, which starts the throwaway containers`).not.toBe('');
  }
  // The throwaway gateway starts in about a second; wait until it answers.
  for (let i = 0; i < 60; i++) {
    const ok = await request(`${APP_VIA_GATEWAY}/__solve/settings`).then((r) => r.status === 200, () => false);
    if (ok) return;
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`gateway ${GATEWAY_HOST} did not come up`);
});

test.afterAll(async () => {
  // Leave the application on the secure profile with a fresh database, as the other suites do.
  await controlRequest('/control/activate', { labId: null, profile: 'secure' }).catch(() => {});
});

test('the academy shows its own solve as toast and banner, and its switch drives the setting @solve', async ({ browser }) => {
  const lab = loadManifest('reflected-not-found');
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await context.newPage();
  const dialogs = [];
  const pageErrors = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
    // Every toast the academy itself puts on the page (its own .toast elements, outside the shared script).
    window.__academyToasts = [];
    new MutationObserver((records) => records.forEach((r) => r.addedNodes.forEach((n) => {
      if (n.nodeType === 1 && n.classList.contains('toast')) window.__academyToasts.push(n.textContent);
    }))).observe(document, { childList: true, subtree: true });
  });

  // A lab's own page is a real document that names its lab to notify.js.
  await page.goto(`${SOLVE_DASHBOARD}/labs/${lab.id}`);
  await page.waitForSelector('#launch-lab');
  const tag = await page.evaluate(() => {
    const s = document.querySelector('head script[src="/__solve/notify.js"]');
    const all = [...document.head.querySelectorAll('script[src]')].map((e) => e.getAttribute('src'));
    return s && { surface: s.dataset.surface, lab: s.dataset.lab, defer: s.defer, after: all.indexOf('/__solve/notify.js') > all.indexOf('/theme.js') };
  });
  expect(tag).toEqual({ surface: 'academy', lab: lab.id, defer: true, after: true });

  // The switch and Desktop alerts sit in the Lab environment card, after "Open NexaConnect ↗", before the rule.
  const card = page.locator('.card', { has: page.locator('#launch-lab') });
  const order = await card.evaluate((el) => [...el.querySelectorAll('a, [data-solve-switch], [data-solve-desktop], hr')]
    .map((n) => n.matches('[data-solve-switch]') ? 'switch' : n.matches('[data-solve-desktop]') ? 'desktop' : n.tagName === 'HR' ? 'hr' : n.textContent.trim()));
  const open = order.indexOf('Open NexaConnect ↗');
  expect(open, order.join(' | ')).toBeGreaterThanOrEqual(0);
  expect(order.slice(open + 1, open + 4), order.join(' | ')).toEqual(['switch', 'desktop', 'hr']);
  await expect(card.locator('[data-solve-switch]')).toHaveAttribute('aria-label', 'Solve message in NexaConnect');
  await expect(card.locator('[data-solve-value="on"]')).toHaveAttribute('aria-pressed', 'true');
  // Desktop notifications are only allowed on 127.0.0.1; this page is on another host.
  await expect(card.locator('[data-solve-desktop]')).toHaveText('Desktop alerts need 127.0.0.1');

  // Solve it from the page, as a learner does. No reload: a marker set now must survive.
  await page.click('#launch-lab');
  await expect(page.locator('#verify-lab')).toBeEnabled();
  await page.evaluate(() => { window.__sameDocument = true; });
  await page.fill('#deliver-url', `http://127.0.0.1:8280${lab.regression.deliver}`);
  await page.click('#verify-lab');
  await expect(page.locator('.result.ok')).toContainText('Solved!', { timeout: 90_000 });
  await expect(page.locator('#lab-status')).toHaveText('Solved');

  await expect(page.locator('solve-notify .toast').filter({ hasText: lab.title })).toContainText(`Lab solved: ${lab.title}`, { timeout: 5000 });
  const banner = page.locator('solve-notify-banner .banner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('Congratulations, you solved the lab!');
  await expect(banner.locator('.lab')).toHaveText(lab.title);
  // The academy's own "Lab solved!" toast is gone; the shared toast replaces it.
  expect(await page.evaluate(() => window.__academyToasts)).not.toContain('Lab solved!');
  expect(await page.evaluate(() => window.__sameDocument), 'the page reloaded').toBe(true);

  // The academy's switch changes the range-wide setting, and follows it.
  await card.locator('[data-solve-value="off"]').click();
  await expect(card.locator('[data-solve-value="off"]')).toHaveAttribute('aria-pressed', 'true');
  expect(await getSwitch(SOLVE_DASHBOARD)).toEqual({ in_app: false });
  expect((await setSwitch(SOLVE_DASHBOARD, true)).status).toBe(204);
  await expect(card.locator('[data-solve-value="on"]')).toHaveAttribute('aria-pressed', 'true', { timeout: 3000 });

  // The Progress page has the same controls in its row of environment actions.
  await page.evaluate(() => { location.hash = '#/progress'; });
  await page.waitForSelector('.tbl');
  const row = page.locator('div.row', { has: page.locator('[data-solve-switch]') });
  await expect(row).toHaveCount(1);
  await expect(row.locator('[data-solve-desktop]')).toHaveCount(1);
  await expect(row.locator('[data-solve-value="on"]')).toHaveAttribute('aria-pressed', 'true');
  // Other pages keep them out of sight.
  await page.evaluate(() => { location.hash = '#/accounts'; });
  await page.waitForSelector('.tbl');
  await expect(page.locator('[data-solve-switch]')).toBeHidden();

  // Leaving the lab's page through the top links loads the main document, which names no lab.
  await Promise.all([page.waitForURL((u) => u.pathname === '/'), page.locator('.top-links a', { hasText: 'Labs' }).click()]);
  await page.waitForSelector('.lab-card');
  expect(await page.evaluate(() => document.querySelector('head script[src="/__solve/notify.js"]')?.getAttribute('data-lab') ?? 'none')).toBe('none');
  await expect(page.locator('.top-links a', { hasText: 'Labs' })).toHaveClass(/active/);

  expect(dialogs, 'the academy never opens a dialog').toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
  await context.close();
});

test('a solve reaches /__solve/events with no academy page open, on the requested address @solve', async () => {
  const lab = loadManifest('reflected-search');
  const deliveredUrl = `http://127.0.0.1:8280${lab.regression.deliver}`;
  let firstGeneration = 0;
  // An app page on 127.0.0.1:8280 (through the gateway, which passes the Host on) and an academy page on
  // localhost:8290. No academy page is open: only these two streams.
  const viaApp = openStream(`${SOLVE_DASHBOARD}/__solve/events`, { Host: '127.0.0.1:8280' });
  const viaAcademy = openStream(`${SOLVE_DASHBOARD}/__solve/events`, { Host: `localhost:${ACADEMY_PORT}` });
  try {
    for (const stream of [viaApp, viaAcademy]) {
      const res = await stream.ready;
      expect(res.statusCode).toBe(200);
      expect(res.headers['content-type']).toMatch(/^text\/event-stream/);
      expect(await stream.next(() => true)).toMatchObject({ name: 'settings', data: { in_app: true } });
    }
    await new Promise((r) => setTimeout(r, 1500));   // let the replay (if any) arrive before counting
    const marks = new Map([[viaApp, viaApp.events.length], [viaAcademy, viaAcademy.events.length]]);
    const before = solvedEvents(viaApp, lab.id).length;

    const answered = await solveThrough(SOLVE_DASHBOARD, lab);
    const events = {};
    for (const [stream, host] of [[viaApp, '127.0.0.1'], [viaAcademy, 'localhost']]) {
      const solved = await stream.next((e) => e.name === 'solved' && e.data.lab === lab.id, 3000, marks.get(stream));
      expect(solved.at - answered, 'within about 3 s').toBeLessThan(3000);
      const data = solved.data;
      expect(Object.keys(data).sort()).toEqual(['academy_url', 'generation', 'lab', 'solved_at', 'title']);
      expect(data.lab).toBe(lab.id);
      expect(data.title).toBe(lab.title);
      expect(Number.isInteger(data.generation) && data.generation >= 1).toBe(true);
      expect(data.solved_at).toMatch(ISO_UTC);
      expect(Math.abs(Date.parse(data.solved_at) - answered)).toBeLessThan(5000);
      expect(data.academy_url).toBe(`http://${host}:${ACADEMY_PORT}/labs/${lab.id}`);
      events[host] = data;
    }
    expect(solvedEvents(viaApp, lab.id).length).toBe(before + 1);
    firstGeneration = events['127.0.0.1'].generation;
    expect(events.localhost.generation).toBe(firstGeneration);

    // A page opened now gets the same solve again, identical to the live event.
    const replay = (await replayOf(SOLVE_DASHBOARD, { Host: '127.0.0.1:8280' })).filter((e) => e.name === 'solved');
    const again = (await replayOf(SOLVE_DASHBOARD, { Host: '127.0.0.1:8280' })).filter((e) => e.name === 'solved');
    expect(replay.map((e) => e.raw)).toEqual([solvedEvents(viaApp, lab.id).at(-1).raw]);
    expect(again.map((e) => e.raw), 'solved_at is the same in every replay').toEqual(replay.map((e) => e.raw));

    // Checking again in the same lab instance announces nothing new.
    expect((await academyApi(SOLVE_DASHBOARD, `/api/labs/${lab.id}/verify`, { deliveredUrl })).solvedNow).toBe(true);
    await new Promise((r) => setTimeout(r, 2000));
    expect(solvedEvents(viaApp, lab.id).length).toBe(before + 1);

    // After a reset the earlier solve is undone: a page opened now is not told about it.
    await academyApi(SOLVE_DASHBOARD, `/api/labs/${lab.id}/reset`, {});
    const afterReset = await replayOf(SOLVE_DASHBOARD, { Host: '127.0.0.1:8280' });
    expect(afterReset[0]).toMatchObject({ name: 'settings' });
    expect(afterReset.filter((e) => e.name === 'solved'), 'no replay of a solve a reset has undone').toEqual([]);

    // Solve again: a higher generation, announced again, and the only one replayed.
    expect((await academyApi(SOLVE_DASHBOARD, `/api/labs/${lab.id}/verify`, { deliveredUrl })).solvedNow).toBe(true);
    const second = await viaApp.next((e) => e.name === 'solved' && e.data.lab === lab.id && e.data.generation > firstGeneration, 3000);
    expect(second.data.generation).toBe(firstGeneration + 1);
    const late = await replayOf(SOLVE_DASHBOARD, { Host: '127.0.0.1:8280' });
    expect(late[0]).toMatchObject({ name: 'settings', data: { in_app: true } });
    expect(late.filter((e) => e.name === 'solved').map((e) => e.raw)).toEqual([second.raw]);

    // A switch change reaches every open stream within a second.
    const mark = viaAcademy.events.length;
    expect((await setSwitch(SOLVE_DASHBOARD, false)).status).toBe(204);
    expect((await viaAcademy.next((e) => e.name === 'settings', 1000, mark)).data).toEqual({ in_app: false });
    expect((await setSwitch(SOLVE_DASHBOARD, true)).status).toBe(204);
    expect((await viaAcademy.next((e) => e.name === 'settings' && e.data.in_app === true, 1000, mark)).data).toEqual({ in_app: true });
  } finally {
    viaApp.close();
    viaAcademy.close();
  }
});

test('a solve or switch change recorded by one academy process reaches a stream held by another @solve', async () => {
  const lab = loadManifest('reflected-search');
  // Both throwaway academies keep their state on the same volume, as worker processes of one academy would.
  const held = openStream(`${SOLVE_DASHBOARD_2}/__solve/events`, { Host: '127.0.0.1:8280' });
  try {
    await held.ready;
    await held.next((e) => e.name === 'settings', 3000);
    await new Promise((r) => setTimeout(r, 1500));
    const mark = held.events.length;

    const answered = await solveThrough(SOLVE_DASHBOARD, lab);
    const solved = await held.next((e) => e.name === 'solved' && e.data.lab === lab.id, 3000, mark);
    expect(solved.at - answered, 'within about 3 s').toBeLessThan(3000);
    expect(solved.data.academy_url).toBe(`http://127.0.0.1:${ACADEMY_PORT}/labs/${lab.id}`);
    // The process that recorded it says the same.
    const there = (await replayOf(SOLVE_DASHBOARD, { Host: '127.0.0.1:8280' })).filter((e) => e.name === 'solved');
    expect(there.map((e) => e.raw)).toEqual([solved.raw]);

    const switched = held.events.length;
    expect((await setSwitch(SOLVE_DASHBOARD, false)).status).toBe(204);
    expect((await held.next((e) => e.name === 'settings', 3000, switched)).data).toEqual({ in_app: false });
    expect(await getSwitch(SOLVE_DASHBOARD_2)).toEqual({ in_app: false });
    expect((await setSwitch(SOLVE_DASHBOARD_2, true)).status).toBe(204);
    expect(await getSwitch(SOLVE_DASHBOARD)).toEqual({ in_app: true });
  } finally {
    held.close();
  }
});

test('/__solve/ answers the same on both origins and serves the shared files byte for byte @solve', async () => {
  const noCookieNoCors = (res, what) => {
    expect(res.headers['set-cookie'], `${what} sets no cookie`).toBeUndefined();
    expect(Object.keys(res.headers).filter((h) => h.startsWith('access-control-')), `${what} sends no CORS headers`).toEqual([]);
  };
  for (const origin of [APP_VIA_GATEWAY, ACADEMY_VIA_GATEWAY, REAL_DASHBOARD, SOLVE_DASHBOARD]) {
    for (const [file, type] of [['notify.js', /^text\/javascript/], ['notify-worker.js', /^text\/javascript/], ['notify.css', /^text\/css/]]) {
      const res = await request(`${origin}/__solve/${file}`, { headers: { Origin: 'http://elsewhere.example' } });
      expect(res.status, `${origin}/__solve/${file}`).toBe(200);
      expect(res.headers['content-type']).toMatch(type);
      expect(res.headers['cache-control']).toBe('max-age=3600');
      expect(crypto.createHash('sha256').update(res.buf).digest('hex'), `${origin}/__solve/${file}`).toBe(SHARED_SHA256[file]);
      noCookieNoCors(res, `${origin}/__solve/${file}`);
    }
    const missing = await request(`${origin}/__solve/nothing-here`);
    expect(missing.status, origin).toBe(404);
    const settings = await request(`${origin}/__solve/settings`, { headers: { Origin: 'http://elsewhere.example' } });
    expect(settings.status).toBe(200);
    noCookieNoCors(settings, `${origin}/__solve/settings`);
    const form = await request(`${origin}/__solve/settings`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'in_app=false' });
    expect(form.status, `${origin} form POST`).toBe(415);
    noCookieNoCors(form, `${origin} form POST`);
  }
  // The app origin's /__solve/ is the academy behind the gateway (here the throwaway one): same setting, and
  // the stream is not buffered.
  const real = await getSwitch(SOLVE_DASHBOARD);
  expect(await getSwitch(APP_VIA_GATEWAY)).toEqual(real);
  for (const origin of [APP_VIA_GATEWAY, ACADEMY_VIA_GATEWAY]) {
    const stream = openStream(`${origin}/__solve/events`);
    try {
      const res = await stream.ready;
      expect(res.headers['content-type']).toMatch(/^text\/event-stream/);
      noCookieNoCors(res, `${origin}/__solve/events`);
      expect((await stream.next(() => true, 2000)).data, origin).toEqual(real);
    } finally {
      stream.close();
    }
  }
});

test('16 open streams do not starve the academy or the app @solve', async () => {
  const streams = Array.from({ length: 16 }, () => openStream(`${APP_VIA_GATEWAY}/__solve/events`));
  try {
    for (const s of streams) {
      expect((await s.ready).statusCode).toBe(200);
      await s.next((e) => e.name === 'settings', 3000);
    }
    for (const url of [`${ACADEMY_VIA_GATEWAY}/`, `${ACADEMY_VIA_GATEWAY}/api/overview`, `${ACADEMY_VIA_GATEWAY}/labs/reflected-search`,
      `${APP_VIA_GATEWAY}/login`, `${APP_VIA_GATEWAY}/__solve/settings`]) {
      const started = Date.now();
      const res = await request(url);
      expect(res.status, url).toBe(200);
      expect(Date.now() - started, `${url} answered while 16 streams were open`).toBeLessThan(5000);
    }
  } finally {
    streams.forEach((s) => s.close());
  }
});

test('the gateway adds the script to app HTML pages only and leaves their headers alone @solve', async ({ browser }) => {
  await controlRequest('/control/activate', { labId: null, profile: 'secure' });
  const SAME = ['content-type', 'content-security-policy', 'x-content-type-options', 'x-frame-options', 'referrer-policy',
    'cross-origin-opener-policy', 'cross-origin-resource-policy', 'permissions-policy', 'content-disposition'];
  const headersOf = (res) => Object.fromEntries(SAME.map((h) => [h, res.headers[h] ?? null]));

  // HTML: the tag goes in once, right before </body>; the page's headers, CSP included, are the app's own.
  for (const path of ['/login', '/nothing-here']) {
    const direct = await request(`${APP_DIRECT}${path}`);
    const proxied = await request(`${APP_VIA_GATEWAY}${path}`, { headers: { 'Accept-Encoding': 'gzip, br' } });
    expect(proxied.status, path).toBe(direct.status);
    expect(proxied.headers['content-type']).toMatch(/^text\/html/);
    expect(proxied.headers['content-encoding'] ?? null).toBeNull();
    expect(headersOf(proxied), path).toEqual(headersOf(direct));
    expect(direct.text).not.toContain('/__solve/');
    expect(proxied.text.split(TAG).length - 1, path).toBe(1);
    expect(proxied.text, path).toContain(`${TAG}</body>`);
    expect(proxied.text.replace(TAG, '').replace(/name="_csrf" value="[^"]*"/g, '')).toBe(direct.text.replace(/name="_csrf" value="[^"]*"/g, ''));
  }
  // JSON and scripts pass unchanged, byte for byte.
  for (const path of ['/api/notifications', '/assets/app.js']) {
    const direct = await request(`${APP_DIRECT}${path}`);
    const proxied = await request(`${APP_VIA_GATEWAY}${path}`);
    expect(proxied.status, path).toBe(direct.status);
    expect(headersOf(proxied), path).toEqual(headersOf(direct));
    expect(proxied.buf.equals(direct.buf), `${path} changed on the way through the gateway`).toBe(true);
    expect(proxied.text).not.toContain('/__solve/');
  }

  // In a fresh browser, signed in, on the app's first launch: the pill shows the switch, nothing opens a dialog,
  // JSON has no tag.
  const context = await browser.newContext({ baseURL: APP_VIA_GATEWAY });
  const page = await context.newPage();
  const dialogs = [];
  const pageErrors = [];
  page.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss().catch(() => {}); });
  page.on('pageerror', (e) => pageErrors.push(e.message));
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  await page.goto('/login');
  await page.fill('#email', 'alex.rivera');
  await page.fill('#password', config.labPassword);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('#login-submit')]);
  await page.goto('/dashboard');
  const real = await getSwitch(SOLVE_DASHBOARD);
  const pill = page.locator('solve-notify .pill');
  await expect(pill).toBeVisible();
  await expect(pill).toContainText('Solve messages');
  await expect(pill.locator('.pill-btn', { hasText: real.in_app ? 'On' : 'Off' })).toHaveAttribute('aria-pressed', 'true');
  const api = await page.request.get('/api/notifications');
  expect(api.status()).toBe(200);
  expect(api.headers()['content-type']).toMatch(/^application\/json/);
  expect(await api.text()).not.toContain('/__solve/');
  expect(dialogs).toEqual([]);
  expect(pageErrors).toEqual([]);
  expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
  await context.close();
});

/** A fresh browser profile on NexaConnect through the gateway, recording dialogs and page errors of every tab. */
async function freshBrowser(browser) {
  const context = await browser.newContext({ baseURL: APP_VIA_GATEWAY });
  const problems = [];
  context.on('page', (page) => {
    page.on('dialog', (d) => { problems.push(`dialog: ${d.message()}`); d.dismiss().catch(() => {}); });
    page.on('pageerror', (e) => problems.push(`${page.url()}: ${e.message}`));
  });
  return { context, problems };
}

async function signIn(page) {
  await page.goto('/login');
  await page.fill('#email', 'alex.rivera');
  await page.fill('#password', config.labPassword);
  await Promise.all([page.waitForURL((u) => !u.pathname.startsWith('/login')), page.click('#login-submit')]);
}

const pillOf = (page) => page.locator('solve-notify .pill');
const launchMarks = (page) => page.evaluate(() => ({
  launched: localStorage.getItem('solve-notify:launched'), firstLaunch: sessionStorage.getItem('solve-notify:first-launch')
}));

/** The script has run on this page (it always adds its toasts host), and the pill is there or not. */
async function expectPill(page, shown, where) {
  await expect(page.locator('solve-notify'), `${where}: notify.js ran`).toHaveCount(1);
  if (shown) {
    await expect(pillOf(page), `${where}: pill`).toBeVisible();
    await expect(pillOf(page)).toContainText('Solve messages');
  } else {
    await expect(pillOf(page), `${where}: no pill`).toHaveCount(0);
  }
}

test('in a fresh browser the app shows its pill on every page of the first tab only @solve', async ({ browser }) => {
  await controlRequest('/control/activate', { labId: null, profile: 'secure' });
  const { context, problems } = await freshBrowser(browser);
  const first = await context.newPage();

  // The tab that first opens the app: its first page, a reload, and its other pages all show the pill.
  await first.goto('/login');
  await expectPill(first, true, 'first tab, first page');
  expect(await launchMarks(first)).toEqual({ launched: '1', firstLaunch: '1' });
  await first.reload();
  await expectPill(first, true, 'first tab, reloaded');
  await signIn(first);
  await expectPill(first, true, `first tab, ${new URL(first.url()).pathname} after signing in`);
  await first.goto('/projects');
  await expectPill(first, true, 'first tab, /projects');

  // A tab opened after it: the app has been launched before in this browser, so no pill on any of its pages.
  const later = await context.newPage();
  await later.goto('/dashboard');
  await expectPill(later, false, 'later tab, /dashboard');
  expect(await launchMarks(later)).toEqual({ launched: '1', firstLaunch: null });
  await later.reload();
  await expectPill(later, false, 'later tab, reloaded');
  await later.goto('/projects');
  await expectPill(later, false, 'later tab, /projects');

  // The first tab keeps its pill.
  await first.goto('/dashboard');
  await expectPill(first, true, 'first tab, /dashboard again');
  expect(problems).toEqual([]);
  await context.close();
});

test('a later tab without the pill still shows the toast and the banner of a solve with the switch On @solve', async ({ browser }) => {
  const lab = loadManifest('reflected-search');
  if ((await getSwitch(SOLVE_DASHBOARD)).in_app !== true) expect((await setSwitch(SOLVE_DASHBOARD, true)).status).toBe(204);
  // Launching resets NexaConnect and signs everyone out, so it comes before signing in.
  await academyApi(SOLVE_DASHBOARD, `/api/labs/${lab.id}/launch`, { profile: 'vulnerable' });
  const { context, problems } = await freshBrowser(browser);
  const first = await context.newPage();
  await signIn(first);
  await expectPill(first, true, 'first tab');
  const later = await context.newPage();
  await later.goto('/dashboard');
  await expectPill(later, false, 'later tab');

  await later.bringToFront();
  const verify = await academyApi(SOLVE_DASHBOARD, `/api/labs/${lab.id}/verify`, { deliveredUrl: `http://127.0.0.1:8280${lab.regression.deliver}` });
  expect(verify.solvedNow, JSON.stringify(verify.result)).toBe(true);
  await expect(later.locator('solve-notify .toast', { hasText: lab.title })).toContainText(`Lab solved: ${lab.title}`, { timeout: 5000 });
  const banner = later.locator('solve-notify-banner .banner');
  await expect(banner).toBeVisible();
  await expect(banner).toContainText('Congratulations, you solved the lab!');
  await expect(banner.locator('.lab')).toHaveText(lab.title);
  await expect(banner.locator('a.academy')).toHaveAttribute('href', new RegExp(`^http://[^/]+:${ACADEMY_PORT}/labs/${lab.id}$`));
  await expectPill(later, false, 'later tab after the solve');
  expect(problems).toEqual([]);
  await context.close();
});

test('picking Off in the pill turns the switch Off and the pill goes for good in that tab @solve', async ({ browser }) => {
  await controlRequest('/control/activate', { labId: null, profile: 'secure' });
  if ((await getSwitch(SOLVE_DASHBOARD)).in_app !== true) expect((await setSwitch(SOLVE_DASHBOARD, true)).status).toBe(204);
  const { context, problems } = await freshBrowser(browser);
  try {
    const first = await context.newPage();
    await first.goto('/login');
    await expectPill(first, true, 'first tab, first page');
    await expect(pillOf(first).locator('.pill-btn', { hasText: 'On' })).toHaveAttribute('aria-pressed', 'true');

    await pillOf(first).locator('.pill-btn', { hasText: 'Off' }).click();
    await expect.poll(() => getSwitch(APP_VIA_GATEWAY), { message: 'GET /__solve/settings after Off' }).toEqual({ in_app: false });
    await expectPill(first, false, 'first tab right after picking Off');
    expect(await launchMarks(first)).toEqual({ launched: '1', firstLaunch: null });

    // It does not come back on that tab: not on a reload, not on its other pages.
    await first.reload();
    await expectPill(first, false, 'first tab reloaded');
    await signIn(first);
    await expectPill(first, false, `first tab, ${new URL(first.url()).pathname} after signing in`);
    await first.goto('/projects');
    await expectPill(first, false, 'first tab, /projects');
    expect(await getSwitch(SOLVE_DASHBOARD)).toEqual({ in_app: false });
    expect(problems).toEqual([]);
  } finally {
    await context.close();
    expect((await setSwitch(SOLVE_DASHBOARD, true)).status).toBe(204);
  }
});

test('picking On in the pill turns the switch On, the pill goes, and a solve still shows the toast and the banner @solve', async ({ browser }) => {
  const lab = loadManifest('reflected-search');
  expect((await setSwitch(SOLVE_DASHBOARD, false)).status).toBe(204);
  // Launching resets NexaConnect and signs everyone out, so it comes before signing in.
  await academyApi(SOLVE_DASHBOARD, `/api/labs/${lab.id}/launch`, { profile: 'vulnerable' });
  const { context, problems } = await freshBrowser(browser);
  try {
    const first = await context.newPage();
    await signIn(first);
    await expectPill(first, true, 'first tab after signing in');
    await expect(pillOf(first).locator('.pill-btn', { hasText: 'Off' })).toHaveAttribute('aria-pressed', 'true');

    await pillOf(first).locator('.pill-btn', { hasText: 'On' }).click();
    await expect.poll(() => getSwitch(APP_VIA_GATEWAY), { message: 'GET /__solve/settings after On' }).toEqual({ in_app: true });
    await expectPill(first, false, 'first tab right after picking On');
    expect(await launchMarks(first)).toEqual({ launched: '1', firstLaunch: null });
    await first.reload();
    await expectPill(first, false, 'first tab reloaded');

    const verify = await academyApi(SOLVE_DASHBOARD, `/api/labs/${lab.id}/verify`, { deliveredUrl: `http://127.0.0.1:8280${lab.regression.deliver}` });
    expect(verify.solvedNow, JSON.stringify(verify.result)).toBe(true);
    await expect(first.locator('solve-notify .toast', { hasText: lab.title })).toContainText(`Lab solved: ${lab.title}`, { timeout: 5000 });
    const banner = first.locator('solve-notify-banner .banner');
    await expect(banner).toBeVisible();
    await expect(banner).toContainText('Congratulations, you solved the lab!');
    await expect(banner.locator('.lab')).toHaveText(lab.title);
    await expect(banner.locator('a.academy')).toHaveAttribute('href', new RegExp(`^http://[^/]+:${ACADEMY_PORT}/labs/${lab.id}$`));
    await expectPill(first, false, 'first tab after the solve');
    expect(problems).toEqual([]);
  } finally {
    await context.close();
    expect((await setSwitch(SOLVE_DASHBOARD, true)).status).toBe(204);
  }
});

test('the victim browser never gets the script and its verdict is unchanged with the switch On @solve', async ({ browser }) => {
  // `./nexaconnect test` turns the range's switch On for the whole run (and puts it back afterwards), so every
  // verdict in labs.spec.js was also reached with it On. Run on its own, this test turns it On itself.
  const before = (await getSwitch(REAL_DASHBOARD)).in_app;
  if (before !== true) expect((await setSwitch(REAL_DASHBOARD, true)).status).toBe(204);
  try {
    expect(await getSwitch(REAL_DASHBOARD)).toEqual({ in_app: true });

    // Watch every request of every browser context (pages and workers) the runner opens.
    const requests = [];
    const watched = {
      newContext: async (options) => {
        const context = await browser.newContext(options);
        context.on('request', (r) => requests.push({ url: r.url(), type: r.resourceType() }));
        return context;
      }
    };
    // One lab of every category, each run as the regression tests run it: the eight XSS categories, plus each
    // API category (rest-api, soap-api, graphql-api) that has labs.
    const seen = new Set();
    const labs = loadManifests().filter((lab) => !seen.has(lab.category) && seen.add(lab.category));
    const XSS_CATEGORIES = ['reflected', 'stored', 'dom', 'context', 'filter-bypass', 'mutation', 'second-order', 'framework'];
    const API_CATEGORIES = ['rest-api', 'soap-api', 'graphql-api'];
    expect(labs.filter((lab) => XSS_CATEGORIES.includes(lab.category)).length).toBe(8);
    expect(labs.filter((lab) => !XSS_CATEGORIES.includes(lab.category)).every((lab) => API_CATEGORIES.includes(lab.category))).toBe(true);
    for (const lab of labs) {
      for (const profile of ['vulnerable', 'secure']) {
        await controlRequest('/control/activate', { labId: lab.id, profile });
        try { await runAttacker(watched, lab); } catch { /* the secure build may refuse the payload; that is a defence */ }
        const result = await runVictim(watched, lab, { deliveredUrl: lab.regression?.deliver });
        if (profile === 'vulnerable') {
          expect(result.error, `${lab.id}: ${result.error}`).toBeNull();
          expect(result.solved, `${lab.id} vulnerable`).toBe(true);
        } else {
          expect(result.executions, `${lab.id} secure`).toHaveLength(0);
          expect(result.solved).toBe(false);
        }
      }
    }
    expect(requests.length).toBeGreaterThan(0);
    const documents = requests.filter((r) => r.type === 'document').map((r) => new URL(r.url).origin);
    expect(new Set(documents), 'victim pages come straight from the app').toEqual(new Set([new URL(APP_DIRECT).origin]));
    expect(requests.filter((r) => new URL(r.url).pathname.startsWith('/__solve/')), 'the victim never loads the script or the worker').toEqual([]);
  } finally {
    if (before !== true) await setSwitch(REAL_DASHBOARD, before);
  }
});
