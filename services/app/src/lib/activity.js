// Activity feed events. Each event stores a pre-rendered HTML summary that the
// dashboard feed displays as-is, because the server "owns" this markup.
import { q } from '../db/index.js';
import { escapeHtml } from './html.js';
import { isVulnerable } from './labs.js';

export function recordActivity(actorId, verb, targetType, targetRef, summaryHtml) {
  q.run(
    'INSERT INTO activity (actor_id, verb, target_type, target_ref, summary_html) VALUES (?, ?, ?, ?, ?)',
    actorId, verb, targetType, targetRef, summaryHtml
  );
}

export function projectActivitySummary(verb, project, extra = '') {
  const href = verb === 'commented on' ? `/projects/${project.code}/comments` : `/projects/${project.code}`;
  return `${escapeHtml(verb)} <a href="${escapeHtml(href)}">${escapeHtml(project.name)}</a>${extra ? ' ' + escapeHtml(extra) : ''}`;
}

// #region lab:second-order-activity-feed
// File names were validated and HTML-encoded wherever the Files page shows
// them, so the activity generator assumed they were "clean" by now.
export function fileActivitySummary(verb, file) {
  const href = `/files#/folder/${encodeURIComponent(file.folder)}`;
  if (isVulnerable('second-order-activity-feed')) {
    // VULNERABLE: stored metadata is concatenated into HTML at a later stage.
    return `${verb} <a href="${href}">${file.name}</a> in ${file.folder}`;
  }
  // SECURE: encode every value at the moment it is placed into HTML.
  return `${escapeHtml(verb)} <a href="${escapeHtml(href)}">${escapeHtml(file.name)}</a> in ${escapeHtml(file.folder)}`;
}
// #endregion lab:second-order-activity-feed
