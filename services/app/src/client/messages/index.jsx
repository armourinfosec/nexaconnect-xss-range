// Messenger (React single-page view mounted on /messages).
import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { marked } from 'marked';
import DOMPurify from 'dompurify';

function csrf() {
  return document.querySelector('meta[name="csrf-token"]')?.content || '';
}

async function getJson(url, options = {}) {
  const res = await fetch(url, { credentials: 'same-origin', ...options, headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': csrf(), ...(options.headers || {}) } });
  if (!res.ok) throw new Error(String(res.status));
  return res.json();
}

function Avatar({ person, size = 'avatar-sm' }) {
  const color = /^#[0-9a-f]{6}$/i.test(person?.color || '') ? person.color : '#64748b';
  return <span className={`avatar ${size}`} style={{ background: color }} title={person?.name}>{person?.initials}</span>;
}

// #region lab:framework-react-markdown
// Messages are written in Markdown. React escapes text by default, so the
// rendered Markdown HTML has to be passed through dangerouslySetInnerHTML.
const MESSAGE_POLICY = { ALLOWED_TAGS: ['p', 'br', 'strong', 'em', 'del', 'code', 'pre', 'blockquote', 'ul', 'ol', 'li', 'a'], ALLOWED_ATTR: ['href', 'title'] };

function MessageText({ body }) {
  const rendered = marked.parse(body, { async: false, gfm: true, breaks: true });
  // VULNERABLE: Markdown allows raw HTML and marked does not sanitise it.
  // SECURE: sanitise the generated HTML with an allowlist before handing it
  // to React's escape hatch.
  const html = LAB.frameworkReactMarkdown ? rendered : DOMPurify.sanitize(rendered, MESSAGE_POLICY);
  return <div className="msg-text" dangerouslySetInnerHTML={{ __html: html }} />;
}
// #endregion lab:framework-react-markdown

function extractLinks(body) {
  const links = [];
  for (const m of body.matchAll(/\[([^\]]{1,80})\]\(([^)\s]{1,500})\)/g)) links.push({ text: m[1], url: m[2] });
  for (const m of body.matchAll(/(?:^|\s)(https?:\/\/[^\s<>()]{3,300})/g)) if (!links.some((l) => l.url === m[1])) links.push({ text: m[1], url: m[1] });
  return links.slice(0, 3);
}

function safeHttpUrl(value) {
  try {
    const url = new URL(value, window.location.origin);
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

// #region lab:framework-react-url
// Link preview cards under messages. React 19 refuses to render javascript:
// URLs in href attributes, but it cannot protect navigation done in code.
function LinkCard({ link }) {
  function openLink() {
    if (LAB.frameworkReactUrl) {
      // VULNERABLE: imperative navigation bypasses React's URL protection.
      window.location.assign(link.url);
      return;
    }
    // SECURE: validate the scheme before navigating anywhere.
    const safe = safeHttpUrl(link.url);
    if (safe) window.location.assign(safe);
  }
  const href = LAB.frameworkReactUrl ? link.url : safeHttpUrl(link.url) || undefined;
  return (
    <div className="link-card">
      <span className="file-icon" style={{ background: '#4f46e5' }}>URL</span>
      <div className="grow" style={{ minWidth: 0 }}>
        <a href={href} className="list-title small">{link.text}</a>
        <div className="url">{link.url}</div>
      </div>
      <button type="button" className="btn btn-secondary btn-sm link-open" onClick={openLink}>Open</button>
    </div>
  );
}
// #endregion lab:framework-react-url

function Message({ message }) {
  const links = extractLinks(message.body);
  return (
    <div className={`msg ${message.mine ? 'mine' : ''}`} data-message-id={message.id}>
      <Avatar person={message.sender} />
      <div style={{ minWidth: 0 }}>
        <div className="msg-meta"><strong>{message.sender.name}</strong> · {message.when}</div>
        <div className="msg-bubble"><MessageText body={message.body} /></div>
        {links.map((link, i) => <LinkCard key={i} link={link} />)}
      </div>
    </div>
  );
}

function Messenger({ boot }) {
  const [conversations, setConversations] = useState([]);
  const [activeId, setActiveId] = useState(boot.initialConversation);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState('');
  const listRef = useRef(null);

  async function loadConversations() {
    const list = await getJson('/api/conversations');
    setConversations(list);
    return list;
  }

  async function openConversation(id, push = true) {
    setActiveId(id);
    if (push) history.pushState({ id }, '', `/messages/${id}`);
    setMessages(await getJson(`/api/conversations/${id}/messages`));
    loadConversations();
  }

  useEffect(() => {
    loadConversations().then((list) => {
      const first = boot.initialConversation || list[0]?.id;
      if (first) openConversation(first, false);
    }).catch(() => setError('Could not load conversations.'));
    const onPop = () => { const id = Number(location.pathname.split('/')[2]); if (id) openConversation(id, false); };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => { if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight; }, [messages]);

  async function send(event) {
    event.preventDefault();
    if (!draft.trim() || !activeId) return;
    try {
      await getJson(`/api/conversations/${activeId}/messages`, { method: 'POST', body: JSON.stringify({ body: draft }) });
      setDraft('');
      openConversation(activeId, false);
    } catch {
      setError('Message could not be sent.');
    }
  }

  const active = conversations.find((c) => c.id === activeId);
  return (
    <>
      <div className="conv-list">
        {conversations.map((c) => (
          <button type="button" key={c.id} className={`conv-item ${c.id === activeId ? 'active' : ''}`} data-conversation-id={c.id} data-conversation-with={c.with || ''} onClick={() => openConversation(c.id)}>
            {c.kind === 'group' ? <span className="avatar avatar-sm" style={{ background: '#334155' }}>#</span> : <Avatar person={c.members[0]} />}
            <div style={{ minWidth: 0, flex: 1 }}>
              <div className="flex-between"><strong className="small">{c.title}</strong><span className="small muted">{c.when}</span></div>
              <div className="preview">{c.preview}</div>
            </div>
            {c.unread > 0 && <span className="badge badge-blue">{c.unread}</span>}
          </button>
        ))}
      </div>
      <div className="conv-pane">
        <div className="conv-header">
          {active ? <><strong>{active.title}</strong><span className="small muted">{active.members.map((m) => m.name).join(', ')}</span></> : <span className="muted">Select a conversation</span>}
        </div>
        <div className="msg-list" ref={listRef} id="message-list">
          {error && <div className="alert alert-error">{error}</div>}
          {messages.map((m) => <Message key={m.id} message={m} />)}
        </div>
        {active && (
          <form className="composer" onSubmit={send}>
            <textarea className="textarea" id="message-input" placeholder={`Message ${active.title}…`} value={draft} onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) send(e); }} />
            <button className="btn btn-primary" type="submit" id="message-send">Send</button>
          </form>
        )}
      </div>
    </>
  );
}

const root = document.getElementById('messages-root');
if (root) {
  const boot = JSON.parse(document.getElementById('messages-boot')?.textContent || '{}');
  createRoot(root).render(<Messenger boot={boot} />);
}
