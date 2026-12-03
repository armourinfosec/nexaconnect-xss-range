// POST one GraphQL request from the signed-in browser; answers the JSON body ({ data, errors }).
import { csrfToken } from './dom.js';

export async function graphql(query, variables) {
  const res = await fetch('/graphql', {
    method: 'POST', credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrfToken() },
    body: JSON.stringify(variables ? { query, variables } : { query })
  });
  return res.json();
}
