// Shout-outs: the feed is drawn from the GraphQL API (shoutouts); the form posts with postShoutout.
import DOMPurify from 'dompurify';
import { h } from '../lib/dom.js';
import { graphql } from '../lib/graphql.js';

const FEED = '{ shoutouts(first: 30) { id text author { name handle } createdAt } }';

// #region lab:graphql-lint-alias-oracle
function shoutoutText(target, text) {
  if (LAB.graphqlLintAliasOracle) {
    // VULNERABLE: shout-outs passed the lint when they were posted, so their formatting is inserted as it is.
    target.innerHTML = text;
  } else {
    // SECURE: the formatting is sanitised in the page before it is inserted.
    target.replaceChildren(DOMPurify.sanitize(text, { RETURN_DOM_FRAGMENT: true }));
  }
}
// #endregion lab:graphql-lint-alias-oracle

async function loadFeed(feed) {
  const { data } = await graphql(FEED);
  feed.replaceChildren();
  if (!data?.shoutouts?.length) {
    feed.append(h('div', { class: 'feed-item small muted' }, 'No shout-outs yet.'));
    return;
  }
  for (const s of data.shoutouts) {
    const text = h('div', { class: 'shoutout-text' });
    shoutoutText(text, s.text);
    feed.append(h('div', { class: 'feed-item shoutout' }, h('div', { class: 'grow' }, text,
      h('div', { class: 'meta' }, `${s.author.name} · ${new Date(s.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`))));
  }
}

export function initShoutouts() {
  const feed = document.getElementById('shoutout-feed');
  const form = document.getElementById('shoutout-form');
  const status = document.getElementById('shoutout-status');
  loadFeed(feed).catch(() => { feed.textContent = 'The shout-outs could not be loaded.'; });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = document.getElementById('shoutout-text');
    const out = await graphql('mutation Post($text: String!) { postShoutout(text: $text) { id } }', { text: input.value });
    if (out.errors?.length) {
      status.textContent = out.errors[0].message;
      return;
    }
    input.value = '';
    status.textContent = 'Posted.';
    await loadFeed(feed);
  });
}
