import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { config } from './config.js';

export function loadManifests(dir = config.labsDir) {
  return fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isDirectory() && fs.existsSync(path.join(dir, d.name, 'lab-manifest.yaml')))
    .map((d) => yaml.load(fs.readFileSync(path.join(dir, d.name, 'lab-manifest.yaml'), 'utf8')))
    .sort((a, b) => (a.order ?? 999) - (b.order ?? 999) || a.id.localeCompare(b.id));
}

export function loadManifest(id, dir = config.labsDir) {
  if (!/^[a-z0-9-]+$/.test(String(id))) return null;
  const file = path.join(dir, id, 'lab-manifest.yaml');
  return fs.existsSync(file) ? yaml.load(fs.readFileSync(file, 'utf8')) : null;
}
