// Internal lab-control API. Listens on a separate port that the gateway never
// publishes; only the training dashboard and the test runner (inside the
// Docker network) call it, and every request must carry the shared token.
import crypto from 'node:crypto';
import express from 'express';
import { config } from './config.js';
import { resetDatabase } from './db/index.js';
import { labState, setActiveLab, LAB_IDS, CLIENT_LAB_IDS } from './lib/labs.js';

function tokenOk(supplied) {
  const a = Buffer.from(String(supplied || ''));
  const b = Buffer.from(config.controlToken);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

export function createControlApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '10kb' }));

  app.get('/control/health', (req, res) => res.json({ ok: true }));

  app.use('/control', (req, res, next) => {
    if (!tokenOk(req.get('x-lab-control-token'))) return res.status(401).json({ error: 'invalid control token' });
    next();
  });

  app.get('/control/state', (req, res) => {
    res.json({ ...labState(), labs: LAB_IDS, clientLabs: CLIENT_LAB_IDS });
  });

  // Launch (or relaunch) a lab: fresh database, all sessions revoked, new
  // instance id so browsers drop cached client-side state.
  app.post('/control/activate', (req, res) => {
    const { labId = null, profile = 'vulnerable' } = req.body || {};
    try {
      const state = setActiveLab(labId, profile);
      resetDatabase();
      console.log(`[nexaconnect] lab activated: ${labId || '(none)'} / ${profile}`);
      res.json(state);
    } catch (err) {
      res.status(err.status || 500).json({ error: err.message });
    }
  });

  app.post('/control/reset', (req, res) => {
    const current = labState();
    const state = setActiveLab(current.activeLab, current.profile);
    resetDatabase();
    res.json(state);
  });

  return app;
}
