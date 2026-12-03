// Builds the browser bundles for NexaConnect.
//
// One bundle variant is produced per client-side lab plus a "secure" and a
// "sandbox" variant. Each lab's code is written as
//     if (LAB.someLab) { vulnerable } else { secure }
// and LAB.* is replaced with true/false at build time, so dead branches are
// removed and the served bundle contains only the code path that is active.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const registry = JSON.parse(fs.readFileSync(path.join(root, 'lab-registry.json'), 'utf8')).labs;
const clientLabs = Object.keys(registry).filter((id) => registry[id].client);
const flagName = (id) => id.replace(/-([a-z])/g, (_, c) => c.toUpperCase());
const dist = path.join(root, 'dist');

fs.rmSync(dist, { recursive: true, force: true });

const variants = [
  { name: 'secure', enabled: [] },
  { name: 'sandbox', enabled: clientLabs },
  ...clientLabs.map((id) => ({ name: id, enabled: [id] }))
];

const started = Date.now();
for (const variant of variants) {
  const define = { 'process.env.NODE_ENV': '"production"' };
  for (const id of clientLabs) define[`LAB.${flagName(id)}`] = String(variant.enabled.includes(id));
  await build({
    entryPoints: {
      app: path.join(root, 'src/client/app.js'),
      messages: path.join(root, 'src/client/messages/index.jsx'),
      integration: path.join(root, 'src/client/integration.jsx'),
      cards: path.join(root, 'src/client/cards.jsx'),
      kudos: path.join(root, 'src/client/kudos.jsx'),
      spotlight: path.join(root, 'src/client/spotlight.jsx')
    },
    outdir: path.join(dist, 'assets', variant.name),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    target: ['chrome120', 'firefox120', 'safari17'],
    jsx: 'automatic',
    define,
    // Remove dead branches but keep the output readable, like a typical
    // production build with source maps disabled.
    minifySyntax: true,
    minifyWhitespace: false,
    minifyIdentifiers: false,
    legalComments: 'none',
    logLevel: 'warning'
  });
}

// Server-side copy of the shared React component used for SSR.
await build({
  entryPoints: { 'integration-page': path.join(root, 'src/shared/IntegrationPage.jsx') },
  outdir: path.join(dist, 'server'),
  bundle: true,
  format: 'esm',
  platform: 'node',
  jsx: 'automatic',
  packages: 'external',
  logLevel: 'warning'
});

console.log(`[build] ${variants.length} client variants + SSR component in ${Date.now() - started} ms`);
