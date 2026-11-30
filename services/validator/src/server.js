// Validator API (internal to the lab network; never published).
// The training dashboard asks it to run a lab's victim simulation.
import express from 'express';
import { config } from './config.js';
import { loadManifest } from './manifests.js';
import { getBrowser, runVictim, closeBrowser } from './runner.js';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '20kb' }));

let busy = Promise.resolve();

app.get('/health', (req, res) => res.json({ ok: true }));

app.post('/runs', async (req, res) => {
  const lab = loadManifest(req.body?.labId);
  if (!lab) return res.status(404).json({ error: 'Unknown lab' });
  // Runs are serialised: the application holds one lab state at a time.
  const job = busy.then(async () => runVictim(await getBrowser(), lab, { deliveredUrl: req.body?.deliveredUrl }));
  busy = job.catch(() => {});
  try {
    res.json(await job);
  } catch (err) {
    res.status(500).json({ error: String(err.message || err) });
  }
});

const server = app.listen(config.port, config.host, () => {
  console.log(`[validator] listening on http://${config.host}:${config.port} (app origin ${config.appOrigin})`);
});

for (const signal of ['SIGINT', 'SIGTERM']) {
  process.on(signal, async () => {
    server.close();
    await closeBrowser();
    process.exit(0);
  });
}
