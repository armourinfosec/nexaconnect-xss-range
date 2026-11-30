import { q } from '../db/index.js';
import { truncate } from './html.js';

/** Create a notification for every @handle mentioned in `text`. */
export function notifyMentions({ actor, text, title, link }) {
  const handles = new Set((String(text).match(/@([a-z0-9]+(?:\.[a-z0-9]+)*)/gi) || []).map((m) => m.slice(1).toLowerCase()));
  for (const handle of handles) {
    const target = q.one('SELECT id FROM users WHERE handle = ?', handle);
    if (!target || target.id === actor.id) continue;
    // The excerpt is stored as plain text; renderers are responsible for encoding it.
    q.run(
      `INSERT INTO notifications (user_id, actor_id, kind, title, excerpt, link) VALUES (?, ?, 'mention', ?, ?, ?)`,
      target.id, actor.id, title, truncate(text, 180), link
    );
  }
}

export function notify({ userId, actorId, kind, title, excerpt, link }) {
  q.run(
    'INSERT INTO notifications (user_id, actor_id, kind, title, excerpt, link) VALUES (?, ?, ?, ?, ?, ?)',
    userId, actorId, kind, title, truncate(excerpt, 180), link
  );
}
