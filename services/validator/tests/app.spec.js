// Business-workflow smoke tests on the secure build: every main page loads
// for each role without script errors, and the simulated business
// application never shows training labels.
import { test, expect } from '@playwright/test';
import { controlRequest, newIsolatedContext, runSteps } from '../src/runner.js';

const PAGES = {
  'alex.rivera': ['/dashboard', '/search?q=carrier', '/projects', '/projects/P-1042', '/projects/P-1042/comments', '/projects/P-1049/settings',
    '/projects/P-1042/docs/1', '/teams', '/teams/design', '/discussions', '/discussions/2', '/support/tickets', '/support/tickets/new',
    '/support/help?q=password', '/messages', '/messages/new', '/notifications', '/files', '/people', '/people/priya.shah', '/account/profile',
    '/integrations', '/integrations/cargotrack', '/reports', '/reports/generate', '/reports/support-sla/print', '/reports/custom',
    '/tasks', '/tasks/19', '/activity', '/developers', '/developers/console', '/reports/tasks', '/people/alex.rivera', '/account/security',
    '/calendar', '/directory', '/soap/DirectorySync', '/soap/CalendarSync?op=PublishEvent',
    '/kudos', '/standups', '/graphql',
    '/releases', '/status', '/incidents/1', '/bookmarks', '/views', '/handbooks', '/teams/design/handbook', '/teams/design/handbook/revisions',
    '/meetings', '/meetings/1', '/contacts', '/contacts/2', '/expenses', '/expenses/2', '/support/partner-tickets', '/support/partner-tickets/1',
    '/teams/design/handbook/revisions/1', '/shoutouts', '/shoutouts/imports/1', '/channels', '/spotlight', '/recognition',
    '/account/reported-errors', '/drafts/preview'],
  'priya.shah': ['/tasks', '/tasks/21', '/people', '/projects/P-1042', '/teams/design/handbook', '/bookmarks', '/views', '/meetings', '/meetings/2',
    '/contacts/1', '/support/partner-tickets/1', '/shoutouts', '/channels', '/spotlight', '/recognition'],
  'marcus.oyelaran': ['/support/console', '/support/console/NC-4815'],
  'dana.whitfield': ['/admin', '/admin/users', '/admin/reports', '/admin/audit', '/admin/sync', '/admin/digest', '/admin/imports', '/admin/api-errors',
    '/admin/reliability', '/admin/approvals', '/admin/approvals/1', '/admin/report-schedules', '/admin/people-export', '/admin/recognition',
    '/admin/client-errors']
};

const FORBIDDEN_WORDS = /\b(xss|vulnerab\w*|exploit\w*|payload|lab id|hint)\b/i;
// The training provider's brand belongs to the academy only, never to the target application.
const TRAINING_BRAND = /armour|infosec/i;

test.describe.configure({ mode: 'serial' });

test.beforeAll(async () => {
  await controlRequest('/control/activate', { labId: null, profile: 'secure' });
});

for (const [handle, paths] of Object.entries(PAGES)) {
  test(`pages load cleanly for ${handle} @app`, async ({ browser }) => {
    const context = await newIsolatedContext(browser);
    const page = await context.newPage();
    const errors = [];
    const dialogs = [];
    page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
    page.on('dialog', (d) => { dialogs.push(d.message()); d.dismiss(); });
    await runSteps(page, [{ login: handle }], {});
    for (const path of paths) {
      const response = await page.goto(path);
      expect(response.status(), path).toBe(200);
      await page.waitForLoadState('networkidle');
      const text = await page.locator('main').innerText();
      expect(text, `training wording leaked into ${path}`).not.toMatch(FORBIDDEN_WORDS);
      expect(await page.content(), `training branding leaked into ${path}`).not.toMatch(TRAINING_BRAND);
    }
    expect(errors).toEqual([]);
    expect(dialogs).toEqual([]);
    await context.close();
  });
}

test('messaging, ticketing and file workflows work end to end @app', async ({ browser }) => {
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();
  await runSteps(page, [
    { login: 'alex.rivera' },
    { goto: '/support/tickets/new' },
    { fill: { selector: '#subject', value: 'Projector in room 2.14 flickers' } },
    { fill: { selector: '#reference', value: 'HW-4412' } },
    { fill: { selector: '#description', value: 'The ceiling projector flickers every few seconds.' } },
    { clickAndWait: '#ticket-submit' }
  ], {});
  await expect(page.locator('.alert-success')).toContainText('created');
  await runSteps(page, [
    { goto: '/messages/1' },
    { waitFor: '#message-input' },
    { fill: { selector: '#message-input', value: 'Shipping the **final** copy today.' } },
    { click: '#message-send' },
    { wait: 800 }
  ], {});
  await expect(page.locator('#message-list strong').last()).toHaveText('final');
  await context.close();
});

test('NexaConnect shows no Armour Infosec logo, favicon or branding @app', async ({ browser }) => {
  const context = await newIsolatedContext(browser);
  const page = await context.newPage();
  const check = async (label) => {
    expect(await page.content(), `${label}: page source`).not.toMatch(TRAINING_BRAND);
    expect(await page.locator('img[alt="Armour Infosec"], .brand-logo').count(), `${label}: logo`).toBe(0);
    const icons = await page.locator('link[rel~="icon"]').evaluateAll((links) => links.map((l) => l.getAttribute('href')));
    for (const href of icons) expect(href, `${label}: favicon`).not.toMatch(TRAINING_BRAND);
  };
  // Signed-out pages and an error page.
  for (const path of ['/login', '/register', '/no-such-page']) {
    const response = await page.goto(path);
    expect(JSON.stringify(response.headers()), `${path}: response headers`).not.toMatch(TRAINING_BRAND);
    await check(path);
  }
  // Signed-in pages, including an application error page.
  await runSteps(page, [{ login: 'alex.rivera' }], {});
  for (const path of ['/dashboard', '/projects/NO-SUCH-PROJECT', '/teams/design', '/messages']) {
    const response = await page.goto(path);
    expect(JSON.stringify(response.headers()), `${path}: response headers`).not.toMatch(TRAINING_BRAND);
    await check(path);
  }
  // The academy's brand files are not served by the application.
  for (const asset of ['/armour-infosec-shield-32.png', '/armour-infosec-shield-192.png', '/armour-infosec-on-dark-320.png', '/static/img/armour-infosec-shield-32.png']) {
    const response = await page.request.get(asset);
    expect(response.headers()['content-type'] || '', `${asset} must not be an image on NexaConnect`).not.toMatch(/^image\//);
  }
  await context.close();
});
