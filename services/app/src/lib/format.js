// View helpers exposed to templates as `fmt`.

function toDate(value) {
  if (!value) return null;
  // SQLite datetime() returns "YYYY-MM-DD HH:MM:SS" in UTC.
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? value.replace(' ', 'T') + 'Z' : value;
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

export const fmt = {
  date(value) {
    const d = toDate(value);
    return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : '—';
  },
  shortDate(value) {
    const d = toDate(value);
    return d ? d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '—';
  },
  dateTime(value) {
    const d = toDate(value);
    return d ? d.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'UTC' }) + ' UTC' : '—';
  },
  relative(value) {
    const d = toDate(value);
    if (!d) return '—';
    const diff = (Date.now() - d.getTime()) / 1000;
    const future = diff < 0;
    const s = Math.abs(diff);
    const units = [[60, 'second', 1], [3600, 'minute', 60], [86400, 'hour', 3600], [604800, 'day', 86400], [2629800, 'week', 604800], [31557600, 'month', 2629800], [Infinity, 'year', 31557600]];
    if (s < 45) return future ? 'in a moment' : 'just now';
    for (const [limit, unit, div] of units) {
      if (s < limit) {
        const n = Math.round(s / div);
        const label = `${n} ${unit}${n === 1 ? '' : 's'}`;
        return future ? `in ${label}` : `${label} ago`;
      }
    }
    return fmt.date(value);
  },
  dueIn(value) {
    const d = toDate(value + (String(value).length === 10 ? ' 00:00:00' : ''));
    if (!d) return '—';
    const days = Math.round((d.getTime() - Date.now()) / 86400000);
    if (days === 0) return 'Due today';
    return days > 0 ? `Due in ${days} day${days === 1 ? '' : 's'}` : `${-days} day${days === -1 ? '' : 's'} overdue`;
  },
  initials(name) {
    return String(name || '?').split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0].toUpperCase()).join('');
  },
  bytes(n) {
    if (n < 1024) return `${n} B`;
    if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
    return `${(n / 1024 / 1024).toFixed(1)} MB`;
  },
  number(n) {
    return Number(n || 0).toLocaleString('en-GB');
  },
  statusLabel(status) {
    return ({ planning: 'Planning', active: 'Active', at_risk: 'At risk', on_hold: 'On hold', completed: 'Completed',
      todo: 'To do', in_progress: 'In progress', review: 'In review', done: 'Done',
      new: 'New', open: 'Open', pending: 'Pending', resolved: 'Resolved', closed: 'Closed' })[status] || status;
  },
  statusTone(status) {
    return ({ planning: 'gray', active: 'blue', at_risk: 'red', on_hold: 'amber', completed: 'green',
      todo: 'gray', in_progress: 'blue', review: 'purple', done: 'green',
      new: 'purple', open: 'blue', pending: 'amber', resolved: 'green', closed: 'gray',
      low: 'gray', normal: 'blue', medium: 'blue', high: 'amber', urgent: 'red', critical: 'red' })[status] || 'gray';
  },
  capitalize(s) {
    s = String(s || '');
    return s.charAt(0).toUpperCase() + s.slice(1);
  }
};
