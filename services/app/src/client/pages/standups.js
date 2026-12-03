// Standups composer: posts with the postStandup mutation.
import { csrfToken } from '../lib/dom.js';

export function initStandups() {
  const form = document.getElementById('standup-form');
  const status = document.getElementById('standup-status');
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    status.textContent = 'Posting…';
    const value = (id) => document.getElementById(id).value;
    // The composer writes the values into the mutation as GraphQL string literals.
    const literal = (v) => JSON.stringify(String(v));
    const fields = [`yesterday: ${literal(value('standup-yesterday'))}`, `today: ${literal(value('standup-today'))}`];
    if (value('standup-blockers')) fields.push(`blockers: ${literal(value('standup-blockers'))}`);
    if (value('standup-notes')) fields.push(`notes: ${literal(value('standup-notes'))}`);
    try {
      const res = await fetch('/graphql', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken() },
        body: JSON.stringify({ query: `mutation PostStandup { postStandup(input: { ${fields.join(', ')} }) { id } }` })
      });
      const body = await res.json();
      if (body.errors?.length) { status.textContent = `Not posted: ${body.errors[0].message}`; return; }
      location.reload();
    } catch {
      status.textContent = 'Not posted.';
    }
  });
}
