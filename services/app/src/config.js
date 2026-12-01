import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));

export const ROOT_DIR = path.resolve(here, '..');

export const config = {
  // Business application (NexaConnect). Inside Docker this is only reachable
  // through the gateway, which publishes it on 127.0.0.1 (or the address given to `./nexaconnect up`).
  host: process.env.BIND_HOST || '127.0.0.1',
  port: Number(process.env.PORT || 3000),

  // Internal lab-control API used by the training dashboard and the test
  // runner. Never published by the gateway; requires a shared token.
  controlHost: process.env.CONTROL_BIND_HOST || process.env.BIND_HOST || '127.0.0.1',
  controlPort: Number(process.env.CONTROL_PORT || 9100),
  controlToken: process.env.LAB_CONTROL_TOKEN || 'local-development-control-token',

  dataDir: process.env.DATA_DIR || path.join(ROOT_DIR, 'data'),
  distDir: process.env.DIST_DIR || path.join(ROOT_DIR, 'dist'),

  // Shared password for every synthetic account. Not a real credential.
  labPassword: process.env.LAB_ACCOUNT_PASSWORD || 'nexa-lab-2026',

  // Optional: start with a lab already active (used by local test runs).
  initialLab: process.env.INITIAL_LAB || '',
  initialProfile: process.env.INITIAL_PROFILE || 'secure',

  sessionTtlHours: 12,
  maxUploadBytes: 512 * 1024,
  appVersion: '4.12.0'
};
