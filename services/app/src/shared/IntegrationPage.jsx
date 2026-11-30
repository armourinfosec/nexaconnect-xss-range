// Integration detail page. Rendered to HTML on the server with
// react-dom/server and hydrated in the browser with the same component.
import { useState } from 'react';

function Stars({ value }) {
  const full = Math.round(value);
  return <span className="stars" aria-label={`${value} out of 5`}>{'★'.repeat(full)}{'☆'.repeat(5 - full)}</span>;
}

export function IntegrationPage({ data }) {
  const { integration, reviews, average, canReview, csrfToken } = data;
  const [installed, setInstalled] = useState(Boolean(integration.installed));
  const [rating, setRating] = useState(5);
  const [headline, setHeadline] = useState('');
  const [body, setBody] = useState('');
  const [status, setStatus] = useState('');

  async function toggleInstall() {
    const res = await fetch(`/api/integrations/${integration.slug}/install`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ installed: !installed })
    });
    if (res.ok) setInstalled(!installed);
  }

  async function submitReview(event) {
    event.preventDefault();
    setStatus('Posting…');
    const res = await fetch(`/api/integrations/${integration.slug}/reviews`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrfToken },
      body: JSON.stringify({ rating, headline, body })
    });
    if (res.ok) {
      setStatus('Thanks for your review!');
      window.location.reload();
    } else {
      setStatus('Could not post the review. Check the fields and try again.');
    }
  }

  return (
    <div className="layout-main-side">
      <div className="stack">
        <section className="card">
          <div className="card-body flex" style={{ alignItems: 'flex-start', gap: 16 }}>
            <span className="integration-logo" style={{ background: integration.color, width: 64, height: 64, fontSize: 22 }}>{integration.initials}</span>
            <div className="grow">
              <h1 className="mb-0">{integration.name}</h1>
              <div className="muted">by {integration.vendor} · {integration.category}</div>
              <p className="mt-1">{integration.tagline}</p>
              <div className="flex small"><Stars value={average} /><span className="muted">{average.toFixed(1)} · {reviews.length} reviews · {integration.installs.toLocaleString('en-GB')} workspaces</span></div>
            </div>
            <div className="flex">
              <a className="btn btn-secondary" href={`/go?next=${encodeURIComponent(integration.website)}`}>Vendor site</a>
              <button className={installed ? 'btn btn-secondary' : 'btn btn-primary'} type="button" onClick={toggleInstall} id="install-toggle">{installed ? 'Installed ✓' : 'Install'}</button>
            </div>
          </div>
        </section>
        <section className="card">
          <div className="card-header"><h2>Overview</h2></div>
          <div className="card-body"><p className="mb-0">{integration.description}</p></div>
        </section>
        <section className="card" id="reviews">
          <div className="card-header"><h2>Reviews</h2><span className="badge badge-gray">{reviews.length}</span></div>
          {reviews.length === 0 && <div className="empty-state small">No reviews yet. Be the first!</div>}
          {reviews.map((r) => (
            <article className="review" key={r.id}>
              <div className="flex-between"><strong>{r.headline}</strong><Stars value={r.rating} /></div>
              <p className="mt-1 mb-1">{r.body}</p>
              <div className="small muted">{r.author} · {r.title} · {r.date}</div>
            </article>
          ))}
        </section>
      </div>
      <aside className="stack">
        {canReview && (
          <section className="card">
            <div className="card-header"><h2>Write a review</h2></div>
            <form className="card-body form-grid" onSubmit={submitReview} id="review-form">
              <div className="field">
                <label htmlFor="review-rating">Rating</label>
                <select className="select" id="review-rating" value={rating} onChange={(e) => setRating(Number(e.target.value))}>
                  {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} star{n === 1 ? '' : 's'}</option>)}
                </select>
              </div>
              <div className="field"><label htmlFor="review-headline">Headline</label><input className="input" id="review-headline" maxLength={120} value={headline} onChange={(e) => setHeadline(e.target.value)} required /></div>
              <div className="field"><label htmlFor="review-body">Review</label><textarea className="textarea" id="review-body" maxLength={2000} value={body} onChange={(e) => setBody(e.target.value)} required /></div>
              <div className="form-actions"><span className="small muted grow">{status}</span><button className="btn btn-primary" type="submit" id="review-submit">Post review</button></div>
            </form>
          </section>
        )}
        <section className="card">
          <div className="card-header"><h2>Details</h2></div>
          <div className="card-body">
            <dl className="ticket-meta">
              <dt>Vendor</dt><dd>{integration.vendor}</dd>
              <dt>Category</dt><dd>{integration.category}</dd>
              <dt>Permissions</dt><dd>Read projects, post messages</dd>
              <dt>Support</dt><dd>Vendor supported</dd>
            </dl>
          </div>
        </section>
      </aside>
    </div>
  );
}
