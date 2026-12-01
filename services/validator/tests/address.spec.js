// The range can be published on another address (`./nexaconnect up <LAN address>`). These checks make sure
// the dashboard links to NexaConnect on whatever host the learner opened it on, and that the validator treats
// links on every published app origin (loopback and the bound address) as the range itself.
import { test, expect } from '@playwright/test';
import { config } from '../src/config.js';
import { loadManifest } from '../src/manifests.js';
import { resolveDeliveredUrl } from '../src/runner.js';

const DASHBOARD = (process.env.DASHBOARD_URL || 'http://dashboard:4000').replace(/\/$/, '');

test('delivered links on every published app origin reach the range, others are refused @address', async () => {
  const lab = loadManifest('reflected-search');
  const origins = [...new Set(config.publicAppOrigins)];
  expect(origins, 'loopback app origins').toEqual(expect.arrayContaining(['http://localhost:8280', 'http://127.0.0.1:8280']));
  for (const origin of origins) {
    expect(resolveDeliveredUrl(`${origin}/search?q=x#frag`, lab), origin).toBe(`${config.appOrigin}/search?q=x#frag`);
  }
  for (const foreign of ['http://evil.example:8280/search?q=x', 'http://192.0.2.99:8280/search?q=x', 'http://127.0.0.1:9999/search?q=x']) {
    expect(() => resolveDeliveredUrl(foreign, lab), foreign).toThrow(/Links must point at NexaConnect/);
  }
});

test('dashboard links to NexaConnect on the host it was opened on @address', async ({ browser }) => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${DASHBOARD}/#/labs/reflected-search`);
  await page.waitForSelector('#launch-lab');
  const { pageHost, links, placeholder } = await page.evaluate(() => ({
    pageHost: location.hostname,
    links: [...document.querySelectorAll('a')].filter((a) => a.textContent.includes('Open NexaConnect')).map((a) => a.href),
    placeholder: document.getElementById('deliver-url').placeholder
  }));
  expect(links.length).toBeGreaterThan(0);
  for (const href of links) {
    const url = new URL(href);
    expect(url.hostname, href).toBe(pageHost);
    expect(url.port, href).toBe('8280');
  }
  expect(new URL(placeholder.replace('…', 'x')).hostname).toBe(pageHost);
  await context.close();
});
