import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

function list(value, fallback) {
  return String(value || fallback).split(',').map((s) => s.trim().replace(/\/$/, '')).filter(Boolean);
}

export const config = {
  port: Number(process.env.PORT || 7000),
  host: process.env.BIND_HOST || '127.0.0.1',
  // Where the browser reaches NexaConnect from inside the lab network.
  appOrigin: (process.env.APP_ORIGIN || 'http://127.0.0.1:3000').replace(/\/$/, ''),
  // Addresses trainees use in their own browser; delivered links are mapped
  // from these to appOrigin.
  publicAppOrigins: list(process.env.PUBLIC_APP_ORIGINS, 'http://localhost:8280,http://127.0.0.1:8280'),
  controlUrl: (process.env.CONTROL_URL || 'http://127.0.0.1:9100').replace(/\/$/, ''),
  controlToken: process.env.LAB_CONTROL_TOKEN || 'local-development-control-token',
  labsDir: process.env.LABS_DIR || path.resolve(here, '..', '..', '..', 'labs'),
  labPassword: process.env.LAB_ACCOUNT_PASSWORD || 'nexa-lab-2026',
  chromiumPath: process.env.CHROMIUM_PATH || undefined,
  runTimeoutMs: Number(process.env.RUN_TIMEOUT_MS || 45000),
  stepTimeoutMs: Number(process.env.STEP_TIMEOUT_MS || 10000)
};
