// Recent kudos on the home page (React island), loaded from the GraphQL API.
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';

const QUERY = 'query RecentKudos { recentKudos(first: 5) { id from { name } to { name } message messageHtml theme createdAt } }';

function csrf() {
  return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
}

// #region lab:graphql-deprecated-html
// Older kudos were formatted on the server (messageHtml); newer ones are plain text (message).
function KudosMessage({ kudos }) {
  if (LAB.graphqlDeprecatedHtml) {
    // VULNERABLE: when a kudos has messageHtml, the widget still renders it as HTML.
    if (kudos.messageHtml) return <div className="kudos-message" dangerouslySetInnerHTML={{ __html: kudos.messageHtml }} />;
    return <div className="kudos-message">{kudos.message}</div>;
  }
  // SECURE: the widget shows the plain-text message only; React encodes it.
  return <div className="kudos-message">{kudos.message}</div>;
}
// #endregion lab:graphql-deprecated-html

function KudosWidget() {
  const [items, setItems] = useState(null);
  useEffect(() => {
    fetch('/graphql', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json', 'X-CSRF-Token': csrf() },
      body: JSON.stringify({ query: QUERY })
    }).then((r) => r.json()).then((body) => setItems(body.data?.recentKudos || [])).catch(() => setItems([]));
  }, []);
  if (items === null) return <div className="small muted">Loading kudos…</div>;
  if (!items.length) return <div className="small muted">No kudos yet.</div>;
  return (
    <ul className="list">
      {items.map((k) => (
        <li key={k.id}>
          <div className="grow">
            <div className="small"><strong>{k.from.name}</strong> to <strong>{k.to.name}</strong></div>
            <KudosMessage kudos={k} />
          </div>
        </li>
      ))}
    </ul>
  );
}

const mount = document.getElementById('kudos-widget');
if (mount) createRoot(mount).render(<KudosWidget />);
