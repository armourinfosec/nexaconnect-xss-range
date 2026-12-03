// Kudos: the filter (team, since) runs a GraphQL query with variables and is kept in the address
// (#filter=<JSON variables>); the composer gives kudos with a GraphQL mutation.
import { csrfToken, h } from '../lib/dom.js';

const QUERY = `query Kudos($team: String, $since: Date) {
  kudos(team: $team, since: $since) { id from { name handle } to { name handle } message createdAt }
}`;

async function graphql(query, variables) {
  const res = await fetch('/graphql', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken() },
    body: JSON.stringify({ query, variables })
  });
  return res.json();
}

// #region lab:graphql-error-message
// When the API answers with errors, they are shown above the list.
function showErrors(banner, errors) {
  banner.style.display = '';
  if (LAB.graphqlErrorMessage) {
    // VULNERABLE: the messages are joined into HTML. GraphQL validation messages repeat the variable values that
    // were refused — and those come from this page's own address.
    banner.innerHTML = `<strong>Could not filter kudos.</strong> ${errors.map((e) => e.message).join('<br>')}`;
    return;
  }
  // SECURE: error messages are text.
  banner.replaceChildren(h('strong', {}, 'Could not filter kudos.'), ...errors.flatMap((e) => [' ', String(e.message ?? '')]));
}
// #endregion lab:graphql-error-message

function kudosRow(k) {
  return h('div', { class: 'feed-item kudos-item' },
    h('div', { class: 'grow' },
      h('div', { class: 'small' }, h('a', { href: `/people/${encodeURIComponent(k.from.handle)}` }, h('strong', {}, k.from.name)), ' to ',
        h('a', { href: `/people/${encodeURIComponent(k.to.handle)}` }, h('strong', {}, k.to.name))),
      h('div', { class: 'kudos-message' }, k.message),
      h('div', { class: 'meta' }, new Date(k.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' }))));
}

function readFilter() {
  const match = /^#filter=(.*)$/.exec(location.hash);
  if (!match) return null;
  try {
    const value = JSON.parse(decodeURIComponent(match[1]));
    return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
}

async function applyFilter(variables) {
  const list = document.getElementById('kudos-list');
  const banner = document.getElementById('kudos-filter-error');
  banner.style.display = 'none';
  banner.replaceChildren();
  const body = await graphql(QUERY, variables);
  if (body.errors?.length) return showErrors(banner, body.errors);
  const items = body.data?.kudos || [];
  list.replaceChildren(...(items.length ? items.map(kudosRow) : [h('div', { class: 'empty-state small' }, 'No kudos match this filter.')]));
}

export function initKudos() {
  const team = document.getElementById('kudos-team');
  const since = document.getElementById('kudos-since');
  const initial = readFilter();
  if (initial) {
    if (typeof initial.team === 'string') team.value = initial.team;
    if (typeof initial.since === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(initial.since)) since.value = initial.since;
    applyFilter(initial).catch(() => {});
  }
  document.getElementById('kudos-filter').addEventListener('submit', (event) => {
    event.preventDefault();
    const variables = {};
    if (team.value) variables.team = team.value;
    if (since.value) variables.since = since.value;
    history.replaceState(null, '', `#filter=${encodeURIComponent(JSON.stringify(variables))}`);
    applyFilter(variables).catch(() => {});
  });
  const form = document.getElementById('kudos-form');
  const status = document.getElementById('kudos-status');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    status.textContent = 'Sending…';
    const input = { to: document.getElementById('kudos-to').value, message: document.getElementById('kudos-message').value, theme: document.getElementById('kudos-theme').value };
    const body = await graphql('mutation GiveKudos($input: KudosInput!) { giveKudos(input: $input) { id } }', { input }).catch(() => null);
    if (!body || body.errors?.length) { status.textContent = body?.errors?.[0]?.message ? `Not sent: ${body.errors[0].message}` : 'Not sent.'; return; }
    location.reload();
  });
}
