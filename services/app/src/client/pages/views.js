// Task views: the "New view" form creates a view through the web client's API; a view page draws its table
// from GET /api/v2/internal/views/:id.
import { api, h } from '../lib/dom.js';

const LABELS = { title: 'Task', status: 'Status', due: 'Due', project: 'Project', assignee: 'Assignee' };

export function initViews() {
  const form = document.getElementById('view-form');
  const status = document.getElementById('view-status-line');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const columns = [...form.querySelectorAll('input[name="view-column"]:checked')].map((c) => ({ field: c.value, label: LABELS[c.value] }));
    const body = { name: document.getElementById('view-name').value, columns };
    const filter = document.getElementById('view-status').value;
    if (filter) body.status = filter;
    status.textContent = 'Creating…';
    try {
      const { data } = await api('/api/v2/internal/views', { method: 'POST', body });
      location.href = `/views/${data.id}`;
    } catch {
      status.textContent = 'Not created: pick at least one column and a name.';
    }
  });
}

// #region lab:rest-ins-shared-view
function headerCell(label) {
  const th = h('th', {});
  if (typeof label === 'object' && label !== null) {
    if (LAB.restInsSharedView) {
      // VULNERABLE: a rich label carries the header editor's HTML, and the API checked the label, so it is used.
      th.innerHTML = String(label.html || label.text || '');
    } else {
      // SECURE: labels are text.
      th.textContent = String(label.text ?? '');
    }
    return th;
  }
  th.textContent = String(label ?? '');
  return th;
}
// #endregion lab:rest-ins-shared-view

export async function initView() {
  const table = document.getElementById('view-table');
  try {
    const { data } = await api(`/api/v2/internal/views/${encodeURIComponent(table.dataset.view)}`);
    table.tHead.rows[0].replaceChildren(...data.columns.map((c) => headerCell(c.label ?? LABELS[c.field])));
    const body = data.rows.length ? data.rows.map((r) => h('tr', {}, ...data.columns.map((c) => h('td', {}, c.field === 'title' ? h('a', { href: `/tasks/${r.id}` }, r.title) : String(r[c.field] ?? ''))))) : [h('tr', {}, h('td', { class: 'muted' }, 'No tasks match this view.'))];
    table.tBodies[0].replaceChildren(...body);
  } catch {
    table.tBodies[0].replaceChildren(h('tr', {}, h('td', { class: 'muted' }, 'The view could not be loaded.')));
  }
}
