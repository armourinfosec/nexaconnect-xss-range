// GraphQL explorer: runs the query in the editor and shows the JSON answer as text.
import { csrfToken } from '../lib/dom.js';

export function initGraphqlExplorer() {
  const form = document.getElementById('graphql-form');
  const query = document.getElementById('graphql-query');
  const variables = document.getElementById('graphql-variables');
  const result = document.getElementById('graphql-result');
  const share = document.getElementById('graphql-share');
  const link = () => {
    const params = new URLSearchParams({ query: query.value });
    if (variables.value.trim()) params.set('variables', variables.value);
    return `/graphql?${params}`;
  };
  share.addEventListener('click', (event) => {
    event.preventDefault();
    const url = new URL(link(), location.origin).href;
    navigator.clipboard?.writeText(url).catch(() => {});
    history.replaceState(null, '', link());
    share.textContent = 'Link copied';
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    let vars = null;
    if (variables.value.trim()) {
      try { vars = JSON.parse(variables.value); } catch { result.textContent = 'Variables must be valid JSON.'; return; }
    }
    result.textContent = 'Running…';
    try {
      const res = await fetch('/graphql', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken() },
        body: JSON.stringify({ query: query.value, variables: vars })
      });
      result.textContent = JSON.stringify(await res.json(), null, 2);
    } catch (err) {
      result.textContent = `The request failed: ${err.message}`;
    }
  });
}
