// Draft preview: /drafts/preview#<draft id> loads the draft with the GraphQL node query and shows it.
import DOMPurify from 'dompurify';
import { graphql } from '../lib/graphql.js';

// #region lab:graphql-ins-draft-preview-link
function previewRequest(id) {
  if (LAB.graphqlInsDraftPreviewLink) {
    // VULNERABLE: the id from the link is written into the query text. A quote in it ends the string, and the rest
    // of the link becomes part of the query (and # starts a GraphQL comment).
    return { query: `{ node(id: "${id}") { ... on Draft { title bodyHtml updatedAt author { name } } } }` };
  }
  // SECURE: the id is a variable; it can only ever be a value.
  return { query: 'query Preview($id: ID!) { node(id: $id) { ... on Draft { title bodyHtml updatedAt author { name } } } }', variables: { id } };
}

function showBody(target, html) {
  if (LAB.graphqlInsDraftPreviewLink) {
    // VULNERABLE: bodyHtml was sanitised when the draft was saved, so it is inserted as it is.
    target.innerHTML = html;
  } else {
    // SECURE: sanitised again in the page.
    target.replaceChildren(DOMPurify.sanitize(html, { RETURN_DOM_FRAGMENT: true }));
  }
}
// #endregion lab:graphql-ins-draft-preview-link

export async function initDraftPreview() {
  const title = document.getElementById('draft-title');
  const meta = document.getElementById('draft-meta');
  const body = document.getElementById('draft-body');
  let id = '';
  try { id = decodeURIComponent(location.hash.slice(1)); } catch { id = ''; }
  if (!id) {
    meta.textContent = 'Open a preview link from the mobile app.';
    return;
  }
  const { query, variables } = previewRequest(id);
  const out = await graphql(query, variables).catch(() => null);
  const draft = out?.data?.node;
  if (!draft) {
    meta.textContent = 'This draft could not be found.';
    return;
  }
  title.textContent = draft.title ?? 'Untitled draft';
  meta.textContent = `Draft by ${draft.author?.name ?? 'a colleague'}`;
  showBody(body, String(draft.bodyHtml ?? ''));
}
