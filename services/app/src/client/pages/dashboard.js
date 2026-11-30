// Home dashboard: workspace activity feed rendered with a tiny template
// helper. {{value}} is HTML-encoded; {{{value}}} inserts server-rendered HTML.
import { api, escapeHtml } from '../lib/dom.js';

const ACTIVITY_TEMPLATE =
  '<div class="feed-item">' +
  '<span class="avatar avatar-sm" style="background:{{actor.color}}">{{actor.initials}}</span>' +
  '<div><div><a href="/people/{{actor.handle}}"><strong>{{actor.name}}</strong></a> {{{summary}}}</div>' +
  '<div class="meta">{{when}}</div></div></div>';

function lookup(data, path) {
  return path.split('.').reduce((obj, key) => (obj == null ? undefined : obj[key]), data);
}

export function renderTemplate(template, data) {
  return template.replace(/\{\{\{\s*([\w.]+)\s*\}\}\}|\{\{\s*([\w.]+)\s*\}\}/g, (match, raw, encoded) => {
    const value = lookup(data, raw || encoded);
    return raw ? String(value ?? '') : escapeHtml(value);
  });
}

export async function initDashboard() {
  const feed = document.getElementById('activity-feed');
  if (!feed) return;
  try {
    const items = await api(feed.dataset.source);
    feed.innerHTML = items.length
      ? items.map((item) => renderTemplate(ACTIVITY_TEMPLATE, item)).join('')
      : '<div class="empty-state small">No activity yet.</div>';
  } catch {
    feed.innerHTML = '<div class="empty-state small">Activity is unavailable right now.</div>';
  }
}
