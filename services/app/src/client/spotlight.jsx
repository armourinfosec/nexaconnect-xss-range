// Spotlight widget (React): posts from the GraphQL API. Each body is drawn by the component for its __typename.
import { createRoot } from 'react-dom/client';
import { useEffect, useState } from 'react';
import { graphql } from './lib/graphql.js';

const QUERY = `{
  spotlightPosts(first: 10) {
    id slug title createdAt author { name }
    body {
      __typename
      ... on TextBody { text }
      ... on RichBody { html }
      ... on SectionedBody { sections { heading html } }
    }
  }
}`;

// Plain text is escaped by React; rich text and sections are HTML the API sanitised.
const BODIES = {
  TextBody: ({ body }) => <p>{body.text}</p>,
  RichBody: ({ body }) => <div dangerouslySetInnerHTML={{ __html: body.html }} />,
  SectionedBody: ({ body }) => body.sections.map((s, i) => (
    <section key={i} className="spotlight-section"><h3>{s.heading}</h3><div dangerouslySetInnerHTML={{ __html: s.html }} /></section>
  ))
};

function Spotlight() {
  const [posts, setPosts] = useState(null);
  useEffect(() => { graphql(QUERY).then((r) => setPosts(r.data?.spotlightPosts || [])).catch(() => setPosts([])); }, []);
  if (!posts) return <section className="card"><div className="card-body small muted">Loading…</div></section>;
  if (!posts.length) return <section className="card"><div className="card-body small muted">No spotlight posts yet.</div></section>;
  return posts.map((p) => {
    const Body = BODIES[p.body.__typename] || BODIES.TextBody;
    return (
      <article key={p.id} className="card spotlight-post">
        <div className="card-header"><h2>{p.title}</h2><span className="badge badge-gray">{p.author.name}</span></div>
        <div className="card-body prose"><Body body={p.body} /></div>
      </article>
    );
  });
}

const mount = document.getElementById('spotlight-root');
if (mount) createRoot(mount).render(<Spotlight />);
