// GraphQL API, newer workspace features: shout-outs (and imports from the old intranet), channel topics, spotlight
// posts, member skills, recognition nominations, drafts with Relay node ids, and the client error reports. Merged into
// the schema by schema.js (workspaceSchema) and, for the edge rules in front of channel topics, used by
// routes/graphql.js (graphqlEdge).
import crypto from 'node:crypto';
import {
  GraphQLBoolean, GraphQLError, GraphQLID, GraphQLInputObjectType, GraphQLInt, GraphQLInterfaceType, GraphQLList,
  GraphQLNonNull, GraphQLObjectType, GraphQLString, GraphQLUnionType, parse, visit
} from 'graphql';
import { q } from '../db/index.js';
import { isVulnerable, labState } from '../lib/labs.js';
import { sanitizeRichText } from '../lib/sanitizers.js';
import { matchRules, stringsIn } from '../lib/edge-rules.js';

const nonNull = (type) => new GraphQLNonNull(type);
const listOf = (type) => nonNull(new GraphQLList(nonNull(type)));
const fail = (message, code = 'BAD_USER_INPUT') => { throw new GraphQLError(message, { extensions: { code } }); };
const plain = (field, value, max, required = true) => {
  const v = String(value ?? '').trim();
  if (required && !v) fail(`${field} is required.`);
  if (v.length > max) fail(`${field} must be at most ${max} characters.`);
  if (/[<>]/.test(v)) fail(`${field} must be plain text (no < or >).`);
  return v;
};
const handleOf = (value) => String(value ?? '').trim().replace(/^@/, '').toLowerCase();
const isTeamLead = (userId) => Boolean(q.one(`SELECT 1 FROM team_members WHERE user_id = ? AND role = 'lead'`, userId));
export { isTeamLead };

// ---------- Traced errors (the client error reports) ----------

export const traceRef = (id) => `GQL-${1000 + Number(id)}`;

/** An error of a workspace field, logged with a trace id the web client can report (reportClientError). */
function traced(context, field, message) {
  const id = Number(q.run('INSERT INTO graphql_traces (user_id, field, message) VALUES (?, ?, ?)', context.user.id, field, message.slice(0, 500)).lastInsertRowid);
  throw new GraphQLError(message, { extensions: { code: 'NOT_FOUND', traceId: traceRef(id) } });
}

// ---------- Shout-outs: the one-bit lint and its rate limit ----------

const SHOUTOUT_MAX = 40;
const LINT_LIMIT = 20;
const lintWindows = new Map();

/** Shout-out checks are limited to 20 requests a minute per member (a request counts once, whatever it asks). */
function withinLintLimit(context) {
  if (context.lintAllowed === undefined) {
    const key = `${labState().instanceId}:${context.user.id}`;
    const now = Date.now();
    const recent = (lintWindows.get(key) || []).filter((t) => now - t < 60_000);
    context.lintAllowed = recent.length < LINT_LIMIT;
    if (context.lintAllowed) recent.push(now);
    lintWindows.set(key, recent);
  }
  if (!context.lintAllowed) fail('Too many requests. Try again in a minute.', 'RATE_LIMITED');
}

const SHOUTOUT_TAGS = new Set(['b', 'strong', 'i', 'em', 'u', 's', 'mark', 'small', 'sub', 'sup', 'abbr', 'q', 'cite', 'code', 'kbd', 'time', 'br', 'details', 'summary']);
const SHOUTOUT_ATTRIBUTES = new Set(['title', 'lang', 'dir', 'datetime', 'open', 'class']);
// The event-handler attributes the lint refuses (the list was written for the old feed).
const EVENT_HANDLERS = new Set(('onabort onafterprint onanimationcancel onanimationend onanimationiteration onanimationstart onauxclick '
  + 'onbeforecopy onbeforecut onbeforeinput onbeforepaste onbeforeprint onbeforeunload onbegin onblur oncancel oncanplay '
  + 'oncanplaythrough onchange onclick onclose oncontextmenu oncopy oncuechange oncut ondblclick ondrag ondragend ondragenter '
  + 'ondragleave ondragover ondragstart ondrop ondurationchange onemptied onend onended onerror onfocus onfocusin onfocusout '
  + 'onformdata onfullscreenchange onhashchange oninput oninvalid onkeydown onkeypress onkeyup onload onloadeddata '
  + 'onloadedmetadata onloadstart onmessage onmousedown onmouseenter onmouseleave onmousemove onmouseout onmouseover onmouseup '
  + 'onmousewheel onoffline ononline onpagehide onpageshow onpaste onpause onplay onplaying onpointercancel onpointerdown '
  + 'onpointerenter onpointerleave onpointermove onpointerout onpointerover onpointerup onpopstate onprogress onratechange '
  + 'onrepeat onreset onresize onscroll onsearch onseeked onseeking onselect onselectionchange onselectstart onshow onstalled '
  + 'onstorage onsubmit onsuspend ontimeupdate ontouchcancel ontouchend ontouchmove ontouchstart ontransitioncancel '
  + 'ontransitionend ontransitionrun ontransitionstart onunload onvolumechange onwaiting onwheel').split(' '));

// #region lab:graphql-lint-alias-oracle
/** Whether a shout-out passes the lint; the stored form of an accepted shout-out. */
function lintShoutout(text) {
  if (text.length > SHOUTOUT_MAX) return { ok: false };
  if (isVulnerable('graphql-lint-alias-oracle')) {
    // VULNERABLE: the lint allows a list of formatting tags and attributes, and refuses event-handler attributes it
    // knows. A handler missing from its list passes, and the shout-out is stored as written.
    if (/javascript\s*:/i.test(text)) return { ok: false };
    const TAG = /<\s*\/?\s*([a-zA-Z][\w-]*)([^<>]*)>/g;
    if (/[<>]/.test(text.replace(TAG, ''))) return { ok: false };
    for (const [, name, rest] of text.matchAll(TAG)) {
      if (!SHOUTOUT_TAGS.has(name.toLowerCase())) return { ok: false };
      for (const [, attribute] of rest.matchAll(/([^\s=/"']+)(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+))?/g)) {
        const a = attribute.toLowerCase();
        if (a.startsWith('on') ? EVENT_HANDLERS.has(a) : !SHOUTOUT_ATTRIBUTES.has(a)) return { ok: false };
      }
    }
    return { ok: true, stored: text };
  }
  // SECURE: the shout-out is sanitised with the rich-text policy (no event handlers at all) and accepted only if
  // sanitising leaves it as written.
  const clean = sanitizeRichText(text);
  return { ok: clean === text, stored: clean };
}
// #endregion lab:graphql-lint-alias-oracle

// #region lab:graphql-ins-introspection-import
/** The text of an imported shout-out: the old intranet's export, normalised to NFKC. */
function importedText(raw) {
  if (isVulnerable('graphql-ins-introspection-import')) {
    // VULNERABLE: the plain-text check runs on the text as it arrives; NFKC normalisation runs afterwards and folds
    // compatibility characters (fullwidth ＜ and ＞) into < and >.
    if (/[<>]/.test(raw)) fail('Imported shout-outs must be plain text (no < or >).');
    return raw.normalize('NFKC');
  }
  // SECURE: normalise first, then check the text that will be stored.
  const text = raw.normalize('NFKC');
  if (/[<>]/.test(text)) fail('Imported shout-outs must be plain text (no < or >).');
  return text;
}
// #endregion lab:graphql-ins-introspection-import

// ---------- Channel topics: the edge rules ----------

function literalStrings(source) {
  const out = [];
  try {
    visit(parse(source, { maxTokens: 2000 }), { StringValue(node) { out.push(node.value); } });
  } catch { /* unparsable: GraphQL refuses it later */ }
  return out;
}

/**
 * Edge rules in front of the channel-topic mutation (requests that mention setChannelTopic). Returns the blocked
 * answer, or null to let the request through.
 */
export function graphqlEdge({ query, variables }) {
  const source = typeof query === 'string' ? query : '';
  if (!/\bsetChannelTopic\b/.test(source)) return null;
  let strings;
  // #region lab:graphql-string-escape-edge
  if (isVulnerable('graphql-string-escape-edge')) {
    // VULNERABLE: the edge reads the request as JSON: the query text and the variable values. A string literal in
    // the query is GraphQL syntax with GraphQL's own escapes (\u003c), which the GraphQL parser decodes afterwards.
    strings = [source, ...stringsIn(variables)];
  } else {
    // SECURE: the edge also inspects every string literal as GraphQL decodes it.
    strings = [source, ...stringsIn(variables), ...literalStrings(source)];
  }
  // #endregion lab:graphql-string-escape-edge
  if (!matchRules(strings)) return null;
  const reference = `EDGE-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
  return { status: 403, body: { errors: [{ message: 'The request was blocked by the edge rules.', extensions: { code: 'REQUEST_BLOCKED', reference } }] } };
}

// ---------- Spotlight posts ----------

// #region lab:graphql-spotlight-nested-html
function spotlightSections(sections) {
  if (isVulnerable('graphql-spotlight-nested-html')) {
    // VULNERABLE: sections come from the newsletter editor, "which produces clean HTML", so only body.html is
    // sanitised; a section's html is stored as sent.
    return sections.map((s) => ({ heading: plain('heading', s.heading, 80), html: String(s.html ?? '').slice(0, 2000) }));
  }
  // SECURE: every HTML value is sanitised, however deep it sits in the input.
  return sections.map((s) => ({ heading: plain('heading', s.heading, 80), html: sanitizeRichText(String(s.html ?? '').slice(0, 2000)) }));
}
// #endregion lab:graphql-spotlight-nested-html

const kebab = (s) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'post';

// ---------- Skills ----------

// #region lab:graphql-nested-skills-export
/** Whether the moderation accepts the skills: strings must be plain text, at most 60 characters. */
function skillsAccepted(args) {
  // VULNERABLE: moderation looks at strings two levels deep (skills, and the fields of a skill); an endorsement's
  // note is three levels deep and is not visited.
  // SECURE: every string is moderated, however deep.
  const maxDepth = isVulnerable('graphql-nested-skills-export') ? 2 : Infinity;
  let ok = true;
  const walk = (value, depth) => {
    if (typeof value === 'string') { if (depth <= maxDepth && (/[<>]/.test(value) || value.length > 60)) ok = false; return; }
    if (Array.isArray(value)) { value.forEach((v) => walk(v, depth)); return; }
    if (value && typeof value === 'object') Object.values(value).forEach((v) => walk(v, depth + 1));
  };
  walk(args, 0);
  return ok;
}
// #endregion lab:graphql-nested-skills-export

// ---------- Drafts (Relay global ids) ----------

export const toGlobalId = (type, id) => Buffer.from(`${type}:${id}`).toString('base64');
const fromGlobalId = (gid) => {
  const [type, id] = Buffer.from(String(gid), 'base64').toString('utf8').split(':');
  return { type, id: Number(id) };
};

export function workspaceSchema({ Person, userById, DateScalar, DateTimeScalar }) {
  const Shoutout = new GraphQLObjectType({
    name: 'Shoutout',
    description: 'A short message to the whole workspace, with basic formatting.',
    fields: {
      id: { type: nonNull(GraphQLID) },
      author: { type: nonNull(Person), resolve: (s) => userById(s.author_id) },
      text: { type: nonNull(GraphQLString) },
      createdAt: { type: nonNull(DateTimeScalar), resolve: (s) => s.created_at }
    }
  });

  const ShoutoutImport = new GraphQLObjectType({
    name: 'ShoutoutImport',
    fields: {
      id: { type: nonNull(GraphQLID) },
      status: { type: nonNull(GraphQLString) },
      count: { type: nonNull(GraphQLInt), resolve: (i) => q.one('SELECT COUNT(*) AS n FROM shoutouts WHERE import_id = ?', i.id).n },
      reviewUrl: { type: nonNull(GraphQLString), resolve: (i) => `/shoutouts/imports/${i.id}` }
    }
  });

  const ShoutoutImportItem = new GraphQLInputObjectType({
    name: 'ShoutoutImportItem',
    fields: {
      author: { type: nonNull(GraphQLString), description: 'Account name of the author.' },
      text: { type: nonNull(GraphQLString), description: 'Plain text, up to 280 characters.' },
      postedOn: { type: DateScalar }
    }
  });

  const Channel = new GraphQLObjectType({
    name: 'Channel',
    fields: {
      slug: { type: nonNull(GraphQLString) },
      name: { type: nonNull(GraphQLString) },
      topic: { type: nonNull(GraphQLString) },
      updatedBy: { type: Person, resolve: (c) => (c.updated_by ? userById(c.updated_by) : null) },
      updatedAt: { type: nonNull(DateTimeScalar), resolve: (c) => c.updated_at }
    }
  });

  const TextBody = new GraphQLObjectType({ name: 'TextBody', fields: { text: { type: nonNull(GraphQLString) } } });
  const RichBody = new GraphQLObjectType({ name: 'RichBody', fields: { html: { type: nonNull(GraphQLString) } } });
  const Section = new GraphQLObjectType({ name: 'Section', fields: { heading: { type: nonNull(GraphQLString) }, html: { type: nonNull(GraphQLString) } } });
  const SectionedBody = new GraphQLObjectType({ name: 'SectionedBody', fields: { sections: { type: listOf(Section) } } });
  const SpotlightBody = new GraphQLUnionType({
    name: 'SpotlightBody',
    description: 'The body of a spotlight post: plain text, rich text, or sections (from the newsletter editor).',
    types: [TextBody, RichBody, SectionedBody],
    resolveType: (b) => (Array.isArray(b.sections) ? 'SectionedBody' : typeof b.html === 'string' ? 'RichBody' : 'TextBody')
  });
  const SpotlightPost = new GraphQLObjectType({
    name: 'SpotlightPost',
    fields: {
      id: { type: nonNull(GraphQLID) },
      slug: { type: nonNull(GraphQLString) },
      title: { type: nonNull(GraphQLString) },
      author: { type: nonNull(Person), resolve: (p) => userById(p.author_id) },
      body: { type: nonNull(SpotlightBody), resolve: (p) => JSON.parse(p.body_json) },
      createdAt: { type: nonNull(DateTimeScalar), resolve: (p) => p.created_at }
    }
  });
  const SpotlightSectionInput = new GraphQLInputObjectType({
    name: 'SpotlightSectionInput',
    fields: { heading: { type: nonNull(GraphQLString) }, html: { type: GraphQLString } }
  });
  const SpotlightBodyInput = new GraphQLInputObjectType({
    name: 'SpotlightBodyInput',
    description: 'Give one of text, html or sections.',
    fields: {
      text: { type: GraphQLString, description: 'Plain text.' },
      html: { type: GraphQLString, description: 'Rich text; sanitised (paragraphs, emphasis, lists, links).' },
      sections: { type: new GraphQLList(nonNull(SpotlightSectionInput)), description: 'Sections from the newsletter editor.' }
    }
  });
  const SpotlightInput = new GraphQLInputObjectType({
    name: 'SpotlightInput',
    fields: { title: { type: nonNull(GraphQLString), description: 'Plain text, up to 80 characters.' }, body: { type: nonNull(SpotlightBodyInput) } }
  });

  const Endorsement = new GraphQLObjectType({ name: 'Endorsement', fields: { from: { type: nonNull(GraphQLString) }, note: { type: GraphQLString } } });
  const Skill = new GraphQLObjectType({
    name: 'Skill',
    fields: { name: { type: nonNull(GraphQLString) }, level: { type: GraphQLInt }, endorsements: { type: listOf(Endorsement), resolve: (s) => s.endorsements || [] } }
  });
  const EndorsementInput = new GraphQLInputObjectType({ name: 'EndorsementInput', fields: { from: { type: nonNull(GraphQLString) }, note: { type: GraphQLString } } });
  const SkillInput = new GraphQLInputObjectType({
    name: 'SkillInput',
    fields: { name: { type: nonNull(GraphQLString) }, level: { type: GraphQLInt, description: '1 to 5.' }, endorsements: { type: new GraphQLList(nonNull(EndorsementInput)) } }
  });
  const SkillsUpdate = new GraphQLObjectType({ name: 'SkillsUpdate', fields: { accepted: { type: nonNull(GraphQLBoolean) } } });

  const Nomination = new GraphQLObjectType({
    name: 'Nomination',
    description: 'A nomination for the monthly recognition award. Submitted nominations go into the recognition report.',
    fields: {
      id: { type: nonNull(GraphQLID) },
      nominee: { type: nonNull(Person), resolve: (n) => userById(n.nominee_id) },
      citation: { type: nonNull(GraphQLString) },
      citationHtml: { type: GraphQLString, description: 'The formatted citation from the citation editor (beta), if any.', resolve: (n) => n.citation_html || null },
      status: { type: nonNull(GraphQLString) },
      createdAt: { type: nonNull(DateTimeScalar), resolve: (n) => n.created_at }
    }
  });

  const ClientErrorReport = new GraphQLObjectType({
    name: 'ClientErrorReport',
    fields: {
      id: { type: nonNull(GraphQLID) },
      traceId: { type: nonNull(GraphQLString), resolve: (r) => traceRef(r.trace_id) },
      message: { type: nonNull(GraphQLString), resolve: (r) => q.one('SELECT message FROM graphql_traces WHERE id = ?', r.trace_id).message },
      escalated: { type: nonNull(GraphQLBoolean), resolve: (r) => Boolean(r.escalated_at) }
    }
  });

  const Node = new GraphQLInterfaceType({
    name: 'Node',
    description: 'An object with a global id (Relay).',
    fields: { id: { type: nonNull(GraphQLID) } },
    resolveType: (o) => o.__typename
  });
  const Draft = new GraphQLObjectType({
    name: 'Draft',
    description: 'A draft from the mobile app\'s composer. A preview link, /drafts/preview#<id>, opens it in a browser; anyone with the link can preview it.',
    interfaces: [Node],
    fields: {
      id: { type: nonNull(GraphQLID), resolve: (d) => toGlobalId('Draft', d.id) },
      title: { type: nonNull(GraphQLString), description: 'Shown as text.' },
      bodyHtml: { type: nonNull(GraphQLString), description: 'Sanitised when the draft is saved.', resolve: (d) => d.body_html },
      author: { type: nonNull(Person), resolve: (d) => userById(d.author_id) },
      updatedAt: { type: nonNull(DateTimeScalar), resolve: (d) => d.updated_at }
    }
  });
  const DraftInput = new GraphQLInputObjectType({
    name: 'DraftInput',
    fields: {
      id: { type: GraphQLID, description: 'Give the id to update one of your drafts.' },
      title: { type: nonNull(GraphQLString), description: 'Up to 120 characters.' },
      bodyHtml: { type: GraphQLString, description: 'Rich text; sanitised.' }
    }
  });

  const draftRow = (gid) => {
    const { type, id } = fromGlobalId(gid);
    if (type !== 'Draft' || !Number.isInteger(id)) return null;
    const d = q.one('SELECT * FROM drafts WHERE id = ?', id);
    return d ? { ...d, __typename: 'Draft' } : null;
  };

  const query = {
    shoutouts: {
      type: listOf(Shoutout), description: 'Shout-outs, newest first.', args: { first: { type: GraphQLInt, defaultValue: 30 } },
      resolve: (_s, { first }) => q.all('SELECT * FROM shoutouts WHERE import_id IS NULL ORDER BY created_at DESC, id DESC LIMIT ?', Math.min(Math.max(Number(first) || 30, 1), 100))
    },
    lintShoutout: {
      type: nonNull(GraphQLBoolean), description: 'Checks a shout-out before it is posted: true if postShoutout would accept it. Shout-out checks are limited to 20 requests a minute.',
      args: { text: { type: nonNull(GraphQLString) } },
      resolve: (_s, { text }, context) => { withinLintLimit(context); return lintShoutout(String(text).trim()).ok; }
    },
    channels: { type: listOf(Channel), resolve: () => q.all('SELECT * FROM channels ORDER BY name') },
    spotlightPosts: {
      type: listOf(SpotlightPost), args: { first: { type: GraphQLInt, defaultValue: 10 } },
      resolve: (_s, { first }) => q.all('SELECT * FROM spotlight_posts ORDER BY created_at DESC, id DESC LIMIT ?', Math.min(Math.max(Number(first) || 10, 1), 50))
    },
    spotlightPost: {
      type: nonNull(SpotlightPost), args: { slug: { type: nonNull(GraphQLString) } },
      resolve: (_s, { slug }, context) => q.one('SELECT * FROM spotlight_posts WHERE slug = ?', slug)
        || traced(context, 'spotlightPost', `No spotlight post with the slug '${String(slug).slice(0, 120)}'.`)
    },
    mySkills: { type: listOf(Skill), resolve: (_s, _a, { user }) => JSON.parse(q.one('SELECT skills_json FROM member_skills WHERE user_id = ?', user.id)?.skills_json || '[]') },
    myNominations: { type: listOf(Nomination), resolve: (_s, _a, { user }) => q.all('SELECT * FROM nominations WHERE nominator_id = ? ORDER BY id DESC', user.id) },
    myClientErrorReports: { type: listOf(ClientErrorReport), resolve: (_s, _a, { user }) => q.all('SELECT * FROM client_error_reports WHERE user_id = ? ORDER BY id DESC', user.id) },
    node: {
      type: Node, description: 'Fetches an object by its global id.', args: { id: { type: nonNull(GraphQLID) } },
      resolve: (_s, { id }) => draftRow(id)
    }
  };

  const mutation = {
    postShoutout: {
      type: nonNull(Shoutout), description: 'Posts a shout-out (up to 40 characters, basic formatting). Shout-out checks are limited to 20 requests a minute.',
      args: { text: { type: nonNull(GraphQLString) } },
      resolve: (_s, { text }, context) => {
        withinLintLimit(context);
        const result = lintShoutout(String(text).trim());
        if (!String(text).trim() || !result.ok) fail('Not allowed.', 'NOT_ALLOWED');
        const id = q.run('INSERT INTO shoutouts (author_id, text) VALUES (?, ?)', context.user.id, result.stored).lastInsertRowid;
        return q.one('SELECT * FROM shoutouts WHERE id = ?', id);
      }
    },
    importShoutouts: {
      type: nonNull(ShoutoutImport),
      description: 'Imports shout-outs from the old intranet export (1 to 20; text is normalised to NFKC). A team lead approves an import on its review page before its shout-outs are shown.',
      args: { items: { type: listOf(ShoutoutImportItem) } },
      resolve: (_s, { items }, { user }) => {
        if (!items.length || items.length > 20) fail('An import holds 1 to 20 shout-outs.');
        const rows = items.map((item, i) => {
          const author = q.one('SELECT id FROM users WHERE handle = ?', handleOf(item.author));
          if (!author) fail(`items[${i}].author: no member with that account name.`);
          const raw = String(item.text ?? '').trim();
          if (!raw || raw.length > 280) fail(`items[${i}].text: 1 to 280 characters.`);
          return { author: author.id, text: importedText(raw), postedOn: item.postedOn || null };
        });
        const id = Number(q.run('INSERT INTO shoutout_imports (owner_id) VALUES (?)', user.id).lastInsertRowid);
        for (const r of rows) q.run('INSERT INTO shoutouts (author_id, text, import_id, posted_on) VALUES (?, ?, ?, ?)', r.author, r.text, id, r.postedOn);
        return q.one('SELECT * FROM shoutout_imports WHERE id = ?', id);
      }
    },
    setChannelTopic: {
      type: nonNull(Channel), description: 'Sets a channel\'s topic (up to 60 characters, basic formatting).',
      args: { channel: { type: nonNull(GraphQLString) }, topic: { type: nonNull(GraphQLString) } },
      resolve: (_s, { channel, topic }, { user }) => {
        const c = q.one('SELECT * FROM channels WHERE slug = ?', channel);
        if (!c) fail(`No channel with the slug '${String(channel).slice(0, 60)}'.`);
        const value = String(topic).trim();
        if (value.length > 60) fail('topic must be at most 60 characters.');
        q.run(`UPDATE channels SET topic = ?, updated_by = ?, updated_at = datetime('now') WHERE id = ?`, value, user.id, c.id);
        return q.one('SELECT * FROM channels WHERE id = ?', c.id);
      }
    },
    publishSpotlight: {
      type: nonNull(SpotlightPost), description: 'Publishes a spotlight post on the Spotlight page.',
      args: { input: { type: nonNull(SpotlightInput) } },
      resolve: (_s, { input }, { user }) => {
        const title = plain('title', input.title, 80);
        const b = input.body || {};
        let body;
        if (Array.isArray(b.sections)) {
          if (!b.sections.length || b.sections.length > 6) fail('body.sections holds 1 to 6 sections.');
          body = { sections: spotlightSections(b.sections) };
        } else if (typeof b.html === 'string') body = { html: sanitizeRichText(b.html.slice(0, 2000)) };
        else body = { text: plain('body.text', b.text, 2000) };
        let slug = kebab(title);
        if (q.one('SELECT 1 FROM spotlight_posts WHERE slug = ?', slug)) slug = `${slug}-${q.one('SELECT COUNT(*) AS n FROM spotlight_posts').n + 1}`;
        const id = q.run('INSERT INTO spotlight_posts (author_id, slug, title, body_json) VALUES (?, ?, ?, ?)', user.id, slug, title, JSON.stringify(body)).lastInsertRowid;
        return q.one('SELECT * FROM spotlight_posts WHERE id = ?', id);
      }
    },
    updateSkills: {
      type: nonNull(SkillsUpdate), description: 'Replaces your skills (shown in the people export). Strings are moderated.',
      args: { skills: { type: listOf(SkillInput) } },
      resolve: (_s, args, { user }) => {
        if (args.skills.length > 10 || !skillsAccepted(args)) return { accepted: false };
        const skills = args.skills.map((s) => ({
          name: String(s.name).slice(0, 60), level: Math.min(Math.max(Number(s.level) || 1, 1), 5),
          endorsements: (s.endorsements || []).slice(0, 5).map((e) => ({ from: String(e.from).slice(0, 60), note: String(e.note ?? '').slice(0, 200) }))
        }));
        q.run(`INSERT INTO member_skills (user_id, skills_json, updated_at) VALUES (?, ?, datetime('now'))
               ON CONFLICT(user_id) DO UPDATE SET skills_json = excluded.skills_json, updated_at = excluded.updated_at`, user.id, JSON.stringify(skills));
        return { accepted: true };
      }
    },
    nominate: {
      type: nonNull(Nomination), description: 'Nominates a colleague for the monthly recognition award (a draft until you submit it on /recognition).',
      args: { to: { type: nonNull(GraphQLString) }, citation: { type: nonNull(GraphQLString) } },
      resolve: (_s, { to, citation }, { user }) => {
        const nominee = q.one('SELECT id FROM users WHERE handle = ?', handleOf(to));
        if (!nominee) fail('No member with that account name.');
        if (nominee.id === user.id) fail('Nominate a colleague, not yourself.');
        const id = q.run('INSERT INTO nominations (nominator_id, nominee_id, citation) VALUES (?, ?, ?)', user.id, nominee.id, plain('citation', citation, 280)).lastInsertRowid;
        return q.one('SELECT * FROM nominations WHERE id = ?', id);
      }
    },
    formatCitation: {
      type: nonNull(Nomination), description: 'Citation editor (beta): stores the formatted citation of one of your draft nominations. HTML is sanitised.',
      args: { id: { type: nonNull(GraphQLID) }, html: { type: nonNull(GraphQLString) } },
      resolve: (_s, { id, html }, { user }) => {
        const n = q.one('SELECT * FROM nominations WHERE id = ?', Number(id));
        if (!n || n.nominator_id !== user.id) fail('No draft nomination of yours with that id.');
        if (n.status !== 'draft') fail('Only draft nominations can be edited.');
        if (String(html).length > 2000) fail('html must be at most 2000 characters.');
        q.run('UPDATE nominations SET citation_html = ? WHERE id = ?', sanitizeRichText(html), n.id);
        return q.one('SELECT * FROM nominations WHERE id = ?', n.id);
      }
    },
    reportClientError: {
      type: nonNull(ClientErrorReport),
      description: 'The web client reports a GraphQL error it could not handle (its extensions.traceId). Your reports are listed under Account › Reported errors, where you can escalate one to the administrators.',
      args: { traceId: { type: nonNull(GraphQLID) }, note: { type: GraphQLString } },
      resolve: (_s, { traceId, note }, { user }) => {
        const m = /^GQL-(\d+)$/.exec(String(traceId));
        const trace = m ? q.one('SELECT * FROM graphql_traces WHERE id = ? AND user_id = ?', Number(m[1]) - 1000, user.id) : null;
        if (!trace) fail('No error of yours with that trace id.');
        const id = q.run('INSERT INTO client_error_reports (user_id, trace_id, note) VALUES (?, ?, ?)', user.id, trace.id, plain('note', note, 200, false)).lastInsertRowid;
        return q.one('SELECT * FROM client_error_reports WHERE id = ?', id);
      }
    },
    saveDraft: {
      type: nonNull(Draft), description: 'Saves a draft (new, or one of yours when id is given).',
      args: { input: { type: nonNull(DraftInput) } },
      resolve: (_s, { input }, { user }) => {
        const title = String(input.title ?? '').trim();
        if (!title || title.length > 120) fail('title is required, at most 120 characters.');
        const body = sanitizeRichText(String(input.bodyHtml ?? '').slice(0, 4000));
        if (input.id) {
          const d = draftRow(input.id);
          if (!d || d.author_id !== user.id) fail('No draft of yours with that id.');
          q.run(`UPDATE drafts SET title = ?, body_html = ?, updated_at = datetime('now') WHERE id = ?`, title, body, d.id);
          return q.one('SELECT * FROM drafts WHERE id = ?', d.id);
        }
        const id = q.run('INSERT INTO drafts (author_id, title, body_html) VALUES (?, ?, ?)', user.id, title, body).lastInsertRowid;
        return q.one('SELECT * FROM drafts WHERE id = ?', id);
      }
    }
  };

  return { query, mutation, types: [Draft] };
}

