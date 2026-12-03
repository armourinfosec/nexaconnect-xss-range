// Profile card components on a member's page (React island), fed by the page's JSON data block.
import { createRoot } from 'react-dom/client';

// #region lab:rest-internal-profile-links
// Links come from the profile editor (PUT /api/v2/internal/profile-links).
function ProfileLink({ link }) {
  if (LAB.restInternalProfileLinks) {
    // VULNERABLE: the stored link object is spread into the element, so every key the API kept becomes a React
    // prop. React treats some props as instructions, not attributes (dangerouslySetInnerHTML sets innerHTML).
    const { label, ...props } = link;
    return <a className="profile-link" rel="noopener noreferrer" {...props}>{label}</a>;
  }
  // SECURE: the element is built from the two known fields only; React encodes the label as text.
  return <a className="profile-link" href={String(link.href || '')} rel="noopener noreferrer nofollow">{String(link.label || '')}</a>;
}
// #endregion lab:rest-internal-profile-links

// #region lab:soap-fault-hidden-element
// The directory card: headline, pronouns and office from the HR directory (DirectorySync UpdateProfileCard).
function DirectoryCard({ card }) {
  const facts = [card.headline, card.pronouns, card.office].filter(Boolean).map(String);
  if (LAB.soapFaultHiddenElement) {
    // VULNERABLE: the HR system used to send a pre-rendered badge (CardHtml); the card still renders it as HTML.
    return (
      <div className="directory-card">
        {facts.map((fact, i) => <div key={i} className="small">{fact}</div>)}
        {card.html ? <div className="directory-badge" dangerouslySetInnerHTML={{ __html: card.html }} /> : null}
      </div>
    );
  }
  // SECURE: only the text fields are shown, as text.
  return <div className="directory-card">{facts.map((fact, i) => <div key={i} className="small">{fact}</div>)}</div>;
}
// #endregion lab:soap-fault-hidden-element

function LinksCard({ links }) {
  if (!links.length) return <div className="small muted">No links yet.</div>;
  return <div className="profile-links">{links.map((link, i) => <ProfileLink key={i} link={link} />)}</div>;
}

function readData() {
  try {
    return JSON.parse(document.getElementById('profile-card-data')?.textContent || '{}');
  } catch {
    return {};
  }
}

// The web client's own endpoint for the signed-in member's links.
const OWN_LINKS_ENDPOINT = '/api/v2/internal/profile-links';

const onlyObjects = (list) => (Array.isArray(list) ? list.filter((l) => l && typeof l === 'object') : []);

function start() {
  const data = readData();
  const directory = document.getElementById('profile-directory-card');
  if (directory) {
    const card = data.card && typeof data.card === 'object' ? data.card : null;
    if (card) createRoot(directory).render(<DirectoryCard card={card} />);
    else directory.replaceChildren(Object.assign(document.createElement('div'), { className: 'small muted', textContent: 'No directory card.' }));
  }
  const links = document.getElementById('profile-card-links');
  if (!links) return;
  const root = createRoot(links);
  root.render(<LinksCard links={onlyObjects(data.links)} />);
  // On your own profile, show the links as saved right now (they may have changed in another tab).
  if (data.own) {
    fetch(OWN_LINKS_ENDPOINT, { credentials: 'same-origin', headers: { Accept: 'application/json' } })
      .then((r) => (r.ok ? r.json() : null))
      .then((body) => { if (body && Array.isArray(body.data)) root.render(<LinksCard links={onlyObjects(body.data)} />); })
      .catch(() => {});
  }
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
