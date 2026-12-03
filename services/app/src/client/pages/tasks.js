// My tasks (GET /api/v2/tasks) and the comment form on a task page.
import { csrfToken, h } from '../lib/dom.js';

const STATUS = { todo: ['To do', 'gray'], in_progress: ['In progress', 'blue'], review: ['In review', 'amber'], done: ['Done', 'green'] };

// #region lab:rest-task-labels
// Labels come from the task JSON (any API client can set them) and are shown as chips.
function labelCell(labels) {
  if (LAB.restTaskLabels) {
    // VULNERABLE: the chips are built as an HTML string from the API's label values.
    const cell = document.createElement('td');
    cell.className = 'hide-sm';
    cell.innerHTML = labels.map((label) => `<span class="label-chip">${label}</span>`).join('');
    return cell;
  }
  // SECURE: each label becomes a text node inside its chip.
  return h('td', { class: 'hide-sm' }, labels.map((label) => h('span', { class: 'label-chip' }, label)));
}
// #endregion lab:rest-task-labels

// #region lab:rest-task-sort-error
// When the API refuses a request, its error message is shown above the list.
function showProblem(status, error) {
  if (LAB.restTaskSortError) {
    // VULNERABLE: the API's message is inserted as HTML. For an unknown sort field it repeats the field,
    // which comes from this page's own URL (?sort=).
    status.innerHTML = `<strong>Could not load your tasks.</strong> ${error.message}`;
    return;
  }
  // SECURE: API messages are text.
  status.replaceChildren(h('strong', {}, 'Could not load your tasks.'), ' ', String(error.message ?? ''));
}
// #endregion lab:rest-task-sort-error

function taskRow(task) {
  const [label, tone] = STATUS[task.status] || [task.status, 'gray'];
  return h('tr', {},
    h('td', {}, h('a', { href: `/tasks/${encodeURIComponent(task.id)}` }, task.title)),
    h('td', {}, h('a', { href: `/projects/${encodeURIComponent(task.project.code)}` }, task.project.name)),
    h('td', {}, h('span', { class: `badge badge-${tone}` }, label)),
    labelCell(Array.isArray(task.labels) ? task.labels : []),
    h('td', { class: 'hide-sm small nowrap' }, task.due || '—'));
}

export async function initTasks() {
  const list = document.getElementById('task-list');
  const status = document.getElementById('task-status');
  const select = document.getElementById('task-sort');
  const sort = new URLSearchParams(location.search).get('sort') || 'due';
  if ([...select.options].some((o) => o.value === sort)) select.value = sort;
  select.addEventListener('change', () => {
    const params = new URLSearchParams(location.search);
    params.set('sort', select.value);
    location.search = params.toString();
  });
  let res;
  let data = null;
  try {
    res = await fetch(`/api/v2/tasks?assignee=me&status=open&sort=${encodeURIComponent(sort)}`, { credentials: 'same-origin' });
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res?.ok || !Array.isArray(data?.data)) {
    list.replaceChildren(h('tr', {}, h('td', { colspan: '5', class: 'muted' }, 'No tasks to show.')));
    showProblem(status, data?.error || { message: 'The task service did not answer.' });
    return;
  }
  status.textContent = `${data.data.length} open task${data.data.length === 1 ? '' : 's'}`;
  list.replaceChildren(...(data.data.length ? data.data.map(taskRow) : [h('tr', {}, h('td', { colspan: '5', class: 'muted' }, 'Nothing assigned to you. Enjoy the quiet.'))]));
}

export function initTaskDetail() {
  const form = document.getElementById('task-comment-form');
  if (!form) return;
  const input = document.getElementById('task-comment');
  const error = document.getElementById('task-comment-error');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    error.textContent = '';
    const res = await fetch(`/api/v2/tasks/${encodeURIComponent(form.dataset.task)}/comments`, {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken() },
      body: JSON.stringify({ body: input.value })
    });
    if (res.ok) { location.reload(); return; }
    const data = await res.json().catch(() => ({}));
    error.textContent = data?.error?.message || 'Could not post the comment.';
  });
}
