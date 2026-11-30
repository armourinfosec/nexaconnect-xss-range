// Training-environment switchboard.
//
// NexaConnect ships both a vulnerable and a secure implementation for every
// lab. Only the *active* lab's vulnerable code path is enabled (or none, when
// the "secure" profile is selected), so labs cannot be solved through another
// lab's bug and every other feature demonstrates its fixed implementation.
//
// Nothing in this module is visible to the browser: the server decides which
// code path runs, and the client bundle is chosen per lab at build time with
// the unused branch removed (see scripts/build-client.mjs).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT_DIR } from '../config.js';

const registry = JSON.parse(fs.readFileSync(path.join(ROOT_DIR, 'lab-registry.json'), 'utf8')).labs;

export const SANDBOX = 'sandbox';
export const LAB_IDS = Object.keys(registry);
export const CLIENT_LAB_IDS = LAB_IDS.filter((id) => registry[id].client);

const state = {
  activeLab: null,
  profile: 'secure',
  instanceId: newInstanceId(),
  activatedAt: null
};

function newInstanceId() {
  return crypto.randomBytes(6).toString('hex');
}

export function labState() {
  return { ...state };
}

/** True when the vulnerable implementation of `labId` should run. */
export function isVulnerable(labId) {
  if (state.profile !== 'vulnerable') return false;
  return state.activeLab === labId || state.activeLab === SANDBOX;
}

/** Which pre-built client bundle variant the browser should receive. */
export function clientVariant() {
  if (state.profile !== 'vulnerable' || !state.activeLab) return 'secure';
  if (state.activeLab === SANDBOX) return SANDBOX;
  return CLIENT_LAB_IDS.includes(state.activeLab) ? state.activeLab : 'secure';
}

export function setActiveLab(labId, profile) {
  if (labId && labId !== SANDBOX && !LAB_IDS.includes(labId)) {
    throw Object.assign(new Error(`Unknown lab id: ${labId}`), { status: 400 });
  }
  if (!['vulnerable', 'secure'].includes(profile)) {
    throw Object.assign(new Error(`Unknown profile: ${profile}`), { status: 400 });
  }
  state.activeLab = labId || null;
  state.profile = profile;
  state.instanceId = newInstanceId();
  state.activatedAt = new Date().toISOString();
  return labState();
}
