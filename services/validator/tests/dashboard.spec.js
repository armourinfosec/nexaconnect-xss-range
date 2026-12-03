// XSS Academy (training dashboard) theme checks.
//
// The dashboard is reached inside the lab network as http://dashboard:4000
// (set DASHBOARD_URL when running the suite outside Docker).
import { test, expect } from '@playwright/test';

const DASHBOARD = (process.env.DASHBOARD_URL || 'http://dashboard:4000').replace(/\/$/, '');

// Inside the lab network the dashboard is http://dashboard:4000, which Chromium does not treat as a
// potentially trustworthy origin, so it logs that the (unchanged) Cross-Origin-Opener-Policy header is
// ignored. Learners use http://localhost:8290, where this message does not occur. Only that exact message
// is tolerated, and only on such an origin; every other console error and every CSP violation fails.
const UNTRUSTWORTHY_ORIGIN = !/^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(DASHBOARD);
const isExpectedCoopNotice = (text) => UNTRUSTWORTHY_ORIGIN &&
  text.startsWith("The Cross-Origin-Opener-Policy header has been ignored, because the URL's origin was untrustworthy.");

// Pages a learner moves between: the hash route and an element that proves it rendered.
const ROUTES = [
  { hash: '#/', ready: '.lab-card' },
  { hash: '#/labs/reflected-search', ready: '#launch-lab' },
  { hash: '#/progress', ready: '.tbl' },
  { hash: '#/accounts', ready: '.tbl' }
];

async function openDashboard(browser) {
  const context = await browser.newContext({ colorScheme: 'light', viewport: { width: 1280, height: 800 } });
  const page = await context.newPage();
  const problems = [];
  page.on('console', (m) => { if (m.type() === 'error' && !isExpectedCoopNotice(m.text())) problems.push(`console: ${m.text()}`); });
  page.on('pageerror', (e) => problems.push(`pageerror: ${e.message}`));
  await page.addInitScript(() => {
    window.__cspViolations = [];
    document.addEventListener('securitypolicyviolation', (e) => window.__cspViolations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  return { context, page, problems };
}

async function showRoute(page, route) {
  await page.evaluate((hash) => { location.hash = hash; }, route.hash);
  await page.waitForSelector(route.ready);
  // The environment pills are re-rendered on every route; wait until that refresh happened.
  await page.waitForFunction(() => document.querySelectorAll('#env-status .pill').length >= 2);
}

test('dashboard loads theme.js before the stylesheet and shows the theme toggle @dashboard', async ({ browser }) => {
  const { context, page, problems } = await openDashboard(browser);
  const themeScript = page.waitForResponse((r) => new URL(r.url()).pathname === '/theme.js');
  await page.goto(`${DASHBOARD}/`);
  const response = await themeScript;
  expect(response.status()).toBe(200);
  expect(response.headers()['content-type']).toMatch(/javascript/);

  // Plain blocking same-origin script, placed before the stylesheet.
  const head = await page.evaluate(() => [...document.head.children].map((el) => ({
    tag: el.tagName, src: el.getAttribute('src'), href: el.getAttribute('href'), rel: el.getAttribute('rel'),
    defer: el.hasAttribute('defer'), async: el.hasAttribute('async')
  })));
  const themeIndex = head.findIndex((e) => e.tag === 'SCRIPT' && e.src === '/theme.js');
  const cssIndex = head.findIndex((e) => e.tag === 'LINK' && e.rel === 'stylesheet');
  expect(themeIndex, 'theme.js script tag').toBeGreaterThanOrEqual(0);
  expect(themeIndex, 'theme.js must load before the stylesheet').toBeLessThan(cssIndex);
  expect(head[themeIndex].defer || head[themeIndex].async).toBe(false);
  expect(await page.locator('head script:not([src])').count(), 'no inline scripts').toBe(0);

  // The toggle is the last item in div.env and starts in the light state.
  await page.waitForSelector('.lab-card');
  await page.waitForFunction(() => document.querySelectorAll('#env-status .pill').length >= 2);
  const toggle = page.locator('div.env > [data-theme-toggle]');
  await expect(toggle).toBeVisible();
  expect(await page.evaluate(() => document.querySelector('div.env').lastElementChild.matches('[data-theme-toggle]'))).toBe(true);
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');

  // Switch to dark: tokens apply, the ring uses the dark track colour.
  await toggle.click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');
  const dark = await page.evaluate(() => ({
    body: getComputedStyle(document.body).backgroundColor,
    track: getComputedStyle(document.querySelector('.ring .ring-track')).stroke,
    ringText: getComputedStyle(document.querySelector('.ring text')).fill
  }));
  expect(dark.body).toBe('rgb(11, 18, 17)');
  expect(dark.track).toBe('rgb(34, 48, 45)');
  expect(dark.ringText).toBe('rgb(227, 236, 233)');

  // The toggle survives hash-route changes and every status refresh.
  for (const route of ROUTES) {
    await showRoute(page, route);
    const env = page.locator('div.env > [data-theme-toggle]');
    await expect(env, `toggle on ${route.hash}`).toHaveCount(1);
    await expect(env).toHaveAttribute('aria-pressed', 'true');
  }

  // The choice survives a reload, and the toggle switches back to light.
  await showRoute(page, ROUTES[0]);
  await page.reload();
  await page.waitForSelector('.lab-card');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.locator('div.env > [data-theme-toggle]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(243, 245, 244)');

  expect(await page.evaluate(() => window.__cspViolations), 'Content-Security-Policy violations').toEqual([]);
  expect(problems).toEqual([]);
  await context.close();
});

test('dark theme has no light patches on the Labs, lab and Progress pages @dashboard', async ({ browser }) => {
  const { context, page, problems } = await openDashboard(browser);
  await page.goto(`${DASHBOARD}/`);
  await page.waitForSelector('.lab-card');
  await page.locator('div.env > [data-theme-toggle]').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');

  for (const route of ROUTES.slice(0, 3)) {
    await showRoute(page, route);
    // Open every accordion so hints, code and tables are checked too.
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    const patches = await page.evaluate(() => {
      const luminance = (rgb) => {
        const m = rgb.match(/rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)/);
        if (!m || (m[4] !== undefined && Number(m[4]) === 0)) return null;
        const [r, g, b] = [m[1], m[2], m[3]].map((v) => { const c = Number(v) / 255; return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const found = [];
      for (const el of document.querySelectorAll('main *, header *')) {
        const style = getComputedStyle(el);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const l = luminance(style.backgroundColor);
        if (l !== null && l > 0.8) found.push(`${el.tagName.toLowerCase()}.${el.className}: ${style.backgroundColor}`);
      }
      return found;
    });
    expect(patches, `light backgrounds on ${route.hash} in the dark theme`).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `horizontal scroll on ${route.hash}`).toBe(true);
  }
  expect(await page.evaluate(() => window.__cspViolations)).toEqual([]);
  expect(problems).toEqual([]);
  await context.close();
});

test('dashboard shows the Armour Infosec logo and shield favicon on every page in both themes @dashboard', async ({ browser }) => {
  const { context, page, problems } = await openDashboard(browser);
  await page.goto(`${DASHBOARD}/`);
  await page.waitForSelector('.lab-card');

  // Favicon: the Armour Infosec shield in two sizes, and nothing else.
  const icons = await page.locator('link[rel~="icon"]').evaluateAll((links) => links.map((l) => ({ href: l.getAttribute('href'), sizes: l.getAttribute('sizes'), type: l.getAttribute('type') })));
  expect(icons).toEqual([
    { href: '/armour-infosec-shield-32.png', sizes: '32x32', type: 'image/png' },
    { href: '/armour-infosec-shield-192.png', sizes: '192x192', type: 'image/png' }
  ]);
  for (const icon of icons) {
    const response = await page.request.get(`${DASHBOARD}${icon.href}`);
    expect(response.status(), icon.href).toBe(200);
    expect(response.headers()['content-type']).toBe('image/png');
  }

  const expectBrand = async (where) => {
    const logo = page.locator('header.topbar a.brand > img.brand-logo');
    await expect(logo, `${where}: logo`).toHaveAttribute('alt', 'Armour Infosec');
    await expect(logo).toHaveAttribute('src', '/armour-infosec-on-dark-320.png');
    await expect(logo).toBeVisible();
    const box = await logo.evaluate((img) => ({ loaded: img.complete && img.naturalWidth === 320, height: img.getBoundingClientRect().height }));
    expect(box.loaded, `${where}: logo image loaded`).toBe(true);
    expect(box.height, `${where}: logo height`).toBe(24);
    await expect(page.locator('header.topbar a.brand > span.brand-sep')).toHaveCount(1);
    await expect(page.locator('header.topbar a.brand')).toContainText('XSS Academy');
    await expect(page.locator('header.topbar a.brand svg'), `${where}: old glyph`).toHaveCount(0);
  };

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 800 });
    for (const theme of ['light', 'dark']) {
      if ((await page.locator('html').getAttribute('data-theme') || 'light') !== theme) {
        await page.locator('div.env > [data-theme-toggle]').click();
        await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
      }
      for (const route of ROUTES) {
        await showRoute(page, route);
        await expectBrand(`${theme} ${width}px ${route.hash}`);
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), `horizontal scroll on ${route.hash} at ${width}px (${theme})`).toBe(true);
      }
    }
  }
  expect(await page.evaluate(() => window.__cspViolations), 'Content-Security-Policy violations').toEqual([]);
  expect(problems).toEqual([]);
  await context.close();
});

// API labs: one category per API, each lab's technique shown as a second category badge, and the API's entry
// point named on the lab page. Every XSS category must be the technique of at least one API lab.
const API_CATEGORIES = [
  { id: 'rest-api', name: 'REST API', api: 'rest', count: 17 },
  { id: 'soap-api', name: 'SOAP API', api: 'soap', count: 16 },
  { id: 'graphql-api', name: 'GraphQL API', api: 'graphql', count: 16 }
];
const XSS_CATEGORIES = ['reflected', 'stored', 'dom', 'context', 'filter-bypass', 'mutation', 'second-order', 'framework'];

test('API labs show their category, technique and entry point, and count in the totals @dashboard', async ({ browser }) => {
  const { context, page, problems } = await openDashboard(browser);
  const overview = await (await page.request.get(`${DASHBOARD}/api/overview`)).json();
  const byId = Object.fromEntries(overview.categories.map((c) => [c.id, c]));
  const apiLabs = overview.labs.filter((l) => l.api);
  for (const cat of API_CATEGORIES) {
    expect(byId[cat.id]?.total, `${cat.id} labs`).toBe(cat.count);
    const labs = overview.labs.filter((l) => l.category === cat.id);
    expect(labs.every((l) => l.api === cat.api && XSS_CATEGORIES.includes(l.technique) && l.apiEntry?.endpoint), `${cat.id}: api, technique and entry point`).toBe(true);
  }
  expect(overview.totals.total).toBe(overview.labs.length);
  expect(overview.difficulties.reduce((n, d) => n + d.total, 0)).toBe(overview.labs.length);
  expect(overview.categories.reduce((n, c) => n + c.total, 0)).toBe(overview.labs.length);
  if (API_CATEGORIES.length === 3) expect(new Set(apiLabs.map((l) => l.technique))).toEqual(new Set(XSS_CATEGORIES));

  await page.goto(`${DASHBOARD}/`);
  await page.waitForSelector('.lab-card');
  await expect(page.locator('.lab-card')).toHaveCount(overview.labs.length);
  await expect(page.locator('.stat-row strong').first()).toHaveText(`${overview.totals.solved} / ${overview.labs.length}`);
  for (const cat of API_CATEGORIES) {
    const chip = page.locator('.filters .chip', { hasText: `${cat.name} (${cat.count})` });
    await expect(chip).toHaveCount(1);
    await chip.click();
    await expect(page.locator('.lab-card')).toHaveCount(cat.count);
    // Category badge first, then the technique badge, on every card.
    const badges = await page.locator('.lab-card').evaluateAll((cards) => cards.map((card) => [...card.querySelectorAll('.meta .b-cat')].map((b) => ({ text: b.textContent, technique: b.classList.contains('b-technique') }))));
    for (const row of badges) {
      expect(row.length).toBe(2);
      expect(row[0]).toEqual({ text: cat.name, technique: false });
      expect(row[1].technique).toBe(true);
    }
  }

  for (const cat of API_CATEGORIES) {
    const lab = overview.labs.find((l) => l.category === cat.id);
    await page.goto(`${DASHBOARD}/labs/${lab.id}`);
    await page.waitForSelector('#launch-lab');
    await expect(page.locator('.lab-head .b-cat').nth(0)).toHaveText(cat.name);
    await expect(page.locator('.lab-head .b-technique')).toHaveText(lab.techniqueName);
    await expect(page.locator('#lab-api-type')).toHaveText(cat.name);
    await expect(page.locator('#lab-api-entry')).toHaveText(lab.apiEntry.endpoint);
  }
  expect(await page.evaluate(() => window.__cspViolations), 'Content-Security-Policy violations').toEqual([]);
  expect(problems).toEqual([]);
  await context.close();
});

// Very Hard and Insane: five levels in order in the difficulty bars, the difficulty filter and the badges (their
// colours in both themes, from the shared academy layout), and the hard labs' details kept back until the lab is
// solved or its walkthrough is opened.
const LEVELS = [['beginner', 'Beginner'], ['intermediate', 'Intermediate'], ['advanced', 'Advanced'], ['very-hard', 'Very Hard'], ['insane', 'Insane']];
const LEVEL_COLOURS = {
  light: { 'very-hard': ['rgb(237, 233, 254)', 'rgb(109, 40, 217)'], insane: ['rgb(136, 19, 55)', 'rgb(255, 241, 242)'] },
  dark: { 'very-hard': ['rgb(42, 29, 79)', 'rgb(196, 181, 253)'], insane: ['rgb(136, 19, 55)', 'rgb(255, 241, 242)'] }
};

test('Very Hard and Insane levels show in the bars, the filter and the badges in both themes @dashboard', async ({ browser }) => {
  const { context, page, problems } = await openDashboard(browser);
  const overview = await (await page.request.get(`${DASHBOARD}/api/overview`)).json();
  expect(overview.difficulties.map((d) => d.id)).toEqual(LEVELS.map(([id]) => id));
  for (const id of ['very-hard', 'insane']) {
    const level = overview.difficulties.find((d) => d.id === id);
    expect(level.total, `${id} labs`).toBe(overview.labs.filter((l) => l.difficulty === id).length);
    expect(level.total, `${id} labs`).toBeGreaterThan(0);
  }

  await page.goto(`${DASHBOARD}/`);
  await page.waitForSelector('.lab-card');
  // The second .bars block (next to the progress ring) is the one per difficulty.
  const bars = await page.locator('.stat-row + .bars .bar-line').evaluateAll((lines) => lines.map((l) => [l.children[0].textContent, l.children[2].textContent]));
  expect(bars).toEqual(overview.difficulties.map((d) => [LEVELS.find(([id]) => id === d.id)[1], `${d.solved}/${d.total}`]));

  const select = page.locator('select[aria-label="Difficulty"]');
  expect(await select.locator('option').evaluateAll((o) => o.map((x) => [x.value, x.textContent]))).toEqual([['all', 'All difficulties'], ...LEVELS]);
  for (const [id, name] of LEVELS.slice(3)) {
    await select.selectOption(id);
    const count = overview.labs.filter((l) => l.difficulty === id).length;
    await expect(page.locator('.lab-card')).toHaveCount(count);
    await expect(page.locator(`.lab-card .meta .badge.b-${id}`)).toHaveCount(count);
    await expect(page.locator(`.lab-card .meta .badge.b-${id}`).first()).toHaveText(name);
  }
  await select.selectOption('all');

  for (const theme of ['light', 'dark']) {
    if ((await page.locator('html').getAttribute('data-theme') || 'light') !== theme) {
      await page.locator('div.env > [data-theme-toggle]').click();
      await expect(page.locator('html')).toHaveAttribute('data-theme', theme);
    }
    for (const id of ['very-hard', 'insane']) {
      const colours = await page.locator(`.lab-card .meta .badge.b-${id}`).first().evaluate((b) => [getComputedStyle(b).backgroundColor, getComputedStyle(b).color]);
      expect(colours, `${theme} b-${id}`).toEqual(LEVEL_COLOURS[theme][id]);
    }
  }
  expect(await page.evaluate(() => window.__cspViolations), 'Content-Security-Policy violations').toEqual([]);
  expect(problems).toEqual([]);
  await context.close();
});

test('Very Hard and Insane labs keep the input, sink, flow, code and manifest back until solved or revealed @dashboard', async ({ browser }) => {
  const { context, page, problems } = await openDashboard(browser);
  const overview = await (await page.request.get(`${DASHBOARD}/api/overview`)).json();
  const hard = overview.labs.filter((l) => l.difficulty === 'very-hard' || l.difficulty === 'insane');
  let hidden = null;
  for (const summary of hard) {
    const { lab, progress } = await (await page.request.get(`${DASHBOARD}/api/labs/${summary.id}`)).json();
    const revealed = progress.status === 'solved' || Boolean(progress.solutionViewed);
    expect(lab.detailsHidden, `${lab.id} hidden`).toBe(!revealed);
    const manifest = await page.request.get(`${DASHBOARD}/api/labs/${lab.id}/manifest.yaml`);
    expect(manifest.status(), `${lab.id} manifest`).toBe(revealed ? 200 : 403);
    if (revealed) continue;
    expect([lab.vulnerableInput, lab.outputContext, lab.sink, lab.implementation, lab.application.method], `${lab.id} details`).toEqual([null, null, null, null, undefined]);
    expect(lab.code ?? [], `${lab.id} code`).toEqual([]);
    hidden ??= lab;
  }
  const easy = await (await page.request.get(`${DASHBOARD}/api/labs/reflected-search`)).json();
  expect(easy.lab.detailsHidden).toBe(false);
  expect(easy.lab.vulnerableInput?.name).toBeTruthy();

  if (hidden) {
    await page.goto(`${DASHBOARD}/labs/${hidden.id}`);
    await page.waitForSelector('#launch-lab');
    await expect(page.locator('#lab-input-hidden')).toBeVisible();
    await expect(page.locator(`a[href$="/api/labs/${hidden.id}/manifest.yaml"]`)).toHaveCount(0);
    await page.evaluate(() => document.querySelectorAll('details').forEach((d) => { d.open = true; }));
    await expect(page.locator('details', { hasText: 'Source-to-sink data flow' })).not.toContainText('Sink:');
    await expect(page.locator('details', { hasText: 'Vulnerable and secure implementation' }).locator('pre')).toHaveCount(0);
  }
  expect(await page.evaluate(() => window.__cspViolations), 'Content-Security-Policy violations').toEqual([]);
  expect(problems).toEqual([]);
  await context.close();
});
