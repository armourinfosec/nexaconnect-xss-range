// GraphQL API of the newer web client: kudos between colleagues and daily standups.
// Built with graphql-js (pinned). Served at /graphql by routes/graphql.js.
import {
  GraphQLEnumType, GraphQLError, GraphQLID, GraphQLInputObjectType, GraphQLInt, GraphQLList, GraphQLNonNull,
  GraphQLObjectType, GraphQLScalarType, GraphQLSchema, GraphQLString, Kind
} from 'graphql';
import { q } from '../db/index.js';
import { isVulnerable } from '../lib/labs.js';
import { sanitizeRichText } from '../lib/sanitizers.js';
import { workspaceSchema } from './workspace.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const nonNull = (type) => new GraphQLNonNull(type);
const listOf = (type) => nonNull(new GraphQLList(nonNull(type)));

const DateScalar = new GraphQLScalarType({
  name: 'Date',
  description: 'A calendar date, YYYY-MM-DD.',
  serialize: (value) => String(value).slice(0, 10),
  parseValue(value) {
    if (typeof value !== 'string' || !DATE.test(value)) throw new TypeError('Date must be a calendar date in the form YYYY-MM-DD.');
    return value;
  },
  parseLiteral(ast) {
    if (ast.kind !== Kind.STRING || !DATE.test(ast.value)) throw new GraphQLError('Date must be a calendar date in the form YYYY-MM-DD.', { nodes: ast });
    return ast.value;
  }
});

const DateTimeScalar = new GraphQLScalarType({
  name: 'DateTime',
  description: 'A UTC time, ISO 8601.',
  serialize: (value) => `${String(value).replace(' ', 'T').replace(/Z?$/, '')}Z`
});

const RichText = new GraphQLScalarType({
  name: 'RichText',
  description: 'HTML with basic formatting (paragraphs, bold, italic, lists, links). Anything else is removed when the value is read.',
  serialize: (value) => String(value ?? ''),
  // #region lab:graphql-richtext-scalar
  parseValue(value) {
    if (typeof value !== 'string') throw new TypeError('RichText must be a string.');
    if (isVulnerable('graphql-richtext-scalar')) {
      // VULNERABLE: variable values are taken as already clean ("only the integrations send variables, and they
      // clean their HTML first"), so they are passed through. Only inline literals (parseLiteral) are sanitised.
      return value.slice(0, 4000);
    }
    // SECURE: a value is sanitised however it arrives — inline literal or variable.
    return sanitizeRichText(value.slice(0, 4000));
  },
  // #endregion lab:graphql-richtext-scalar
  parseLiteral(ast) {
    if (ast.kind !== Kind.STRING) throw new GraphQLError('RichText must be a string.', { nodes: ast });
    return sanitizeRichText(ast.value.slice(0, 4000));
  }
});

const KudosTheme = new GraphQLEnumType({ name: 'KudosTheme', values: { CONFETTI: {}, STARS: {}, PLAIN: {} } });

const Person = new GraphQLObjectType({
  name: 'Person',
  fields: {
    handle: { type: nonNull(GraphQLString) },
    name: { type: nonNull(GraphQLString), resolve: (u) => u.full_name },
    title: { type: GraphQLString, resolve: (u) => u.job_title },
    department: { type: GraphQLString }
  }
});

const userById = (id) => q.one('SELECT id, handle, full_name, job_title, department FROM users WHERE id = ?', id);

const Kudos = new GraphQLObjectType({
  name: 'Kudos',
  fields: {
    id: { type: nonNull(GraphQLID) },
    from: { type: nonNull(Person), resolve: (k) => userById(k.from_id) },
    to: { type: nonNull(Person), resolve: (k) => userById(k.to_id) },
    message: { type: nonNull(GraphQLString) },
    messageHtml: { type: GraphQLString, resolve: (k) => k.message_html || null },
    theme: { type: nonNull(KudosTheme) },
    createdAt: { type: nonNull(DateTimeScalar), resolve: (k) => k.created_at }
  }
});

const Standup = new GraphQLObjectType({
  name: 'Standup',
  fields: {
    id: { type: nonNull(GraphQLID) },
    author: { type: nonNull(Person), resolve: (s) => userById(s.author_id) },
    yesterday: { type: nonNull(GraphQLString) },
    today: { type: nonNull(GraphQLString) },
    blockers: { type: GraphQLString },
    notes: { type: RichText, resolve: (s) => s.notes_html || null },
    createdAt: { type: nonNull(DateTimeScalar), resolve: (s) => s.created_at }
  }
});

const KudosInput = new GraphQLInputObjectType({
  name: 'KudosInput',
  fields: {
    to: { type: nonNull(GraphQLString), description: 'Account name of the colleague, for example priya.shah.' },
    message: { type: nonNull(GraphQLString), description: 'Up to 280 characters.' },
    theme: { type: KudosTheme, defaultValue: 'CONFETTI' },
    messageHtml: { type: GraphQLString, deprecationReason: 'Formatting moved to the client. Send plain text in message.' },
    cardHtml: { type: GraphQLString }
  }
});

const StandupInput = new GraphQLInputObjectType({
  name: 'StandupInput',
  fields: {
    yesterday: { type: nonNull(GraphQLString), description: 'Plain text, up to 280 characters.' },
    today: { type: nonNull(GraphQLString), description: 'Plain text, up to 280 characters.' },
    blockers: { type: GraphQLString, description: 'Plain text, up to 280 characters.' },
    notes: { type: RichText }
  }
});

const fail = (message) => { throw new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } }); };
const text = (field, value, max, required = true) => {
  const v = String(value ?? '').trim();
  if (required && !v) fail(`${field} is required.`);
  if (v.length > max) fail(`${field} must be at most ${max} characters.`);
  return v;
};

// Content moderation for mutations: plain-text rules per mutation field.
const MODERATION = {
  postStandup(args) {
    for (const field of ['yesterday', 'today', 'blockers']) {
      const value = args.input?.[field];
      if (typeof value === 'string' && /[<>]/.test(value)) {
        throw new GraphQLError(`Standup ${field} must be plain text (no < or >).`, { extensions: { code: 'MODERATION' } });
      }
    }
  }
};

function moderated(resolve) {
  return (source, args, context, info) => {
    // #region lab:graphql-batch-digest
    if (context.batch && isVulnerable('graphql-batch-digest')) {
      // VULNERABLE: batches come from the mobile app's offline queue, which "was moderated on the device", so
      // the server runs batched operations without moderation.
      return resolve(source, args, context, info);
    }
    // SECURE: every operation is moderated, alone or in a batch.
    // #endregion lab:graphql-batch-digest
    // #region lab:graphql-alias-moderation
    // VULNERABLE: the rule is looked up by the field's response key, which is the alias when the query gives one.
    // SECURE: the rule is looked up by the field's name in the schema, whatever the query calls it.
    const key = isVulnerable('graphql-alias-moderation') ? info.path.key : info.fieldName;
    // #endregion lab:graphql-alias-moderation
    MODERATION[key]?.(args);
    return resolve(source, args, context, info);
  };
}

function giveKudos(_source, { input }, { user }) {
  const to = q.one('SELECT id FROM users WHERE handle = ?', String(input.to ?? '').trim());
  if (!to) fail(`No member with the handle '${input.to}'.`);
  if (to.id === user.id) fail('Kudos go to a colleague, not to yourself.');
  const message = text('message', input.message, 280);
  // #region lab:graphql-deprecated-html
  let messageHtml = '';
  if (isVulnerable('graphql-deprecated-html')) {
    // VULNERABLE: messageHtml is deprecated (the web client stopped sending it), but the server still stores it,
    // and the dashboard's kudos widget still renders it as HTML when it is there.
    messageHtml = String(input.messageHtml ?? '').slice(0, 2000);
  }
  // SECURE: the deprecated field is accepted for old clients but ignored; kudos are plain text.
  // #endregion lab:graphql-deprecated-html
  const cardHtml = String(input.cardHtml ?? '').slice(0, 4000);
  const info = q.run('INSERT INTO kudos (from_id, to_id, message, message_html, theme, card_html) VALUES (?, ?, ?, ?, ?, ?)',
    user.id, to.id, message, messageHtml, input.theme || 'CONFETTI', cardHtml);
  return q.one('SELECT * FROM kudos WHERE id = ?', info.lastInsertRowid);
}

function postStandup(_source, { input }, { user }) {
  const info = q.run('INSERT INTO standups (author_id, yesterday, today, blockers, notes_html) VALUES (?, ?, ?, ?, ?)',
    user.id, text('yesterday', input.yesterday, 280), text('today', input.today, 280), text('blockers', input.blockers, 280, false), String(input.notes ?? ''));
  return q.one('SELECT * FROM standups WHERE id = ?', info.lastInsertRowid);
}

function kudosList({ team, since, first }) {
  const where = [];
  const params = [];
  if (team) { where.push('k.to_id IN (SELECT tm.user_id FROM team_members tm JOIN teams t ON t.id = tm.team_id WHERE t.slug = ?)'); params.push(team); }
  if (since) { where.push('k.created_at >= ?'); params.push(since); }
  return q.all(`SELECT k.* FROM kudos k ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY k.created_at DESC, k.id DESC LIMIT ?`,
    ...params, Math.min(Math.max(Number(first) || 20, 1), 100));
}

// The newer workspace features (shout-outs, channels, spotlight, skills, recognition, drafts, error reports).
const workspace = workspaceSchema({ Person, userById, DateScalar, DateTimeScalar });

export const schema = new GraphQLSchema({
  query: new GraphQLObjectType({
    name: 'Query',
    fields: {
      me: { type: nonNull(Person), resolve: (_s, _a, { user }) => userById(user.id) },
      person: { type: Person, args: { handle: { type: nonNull(GraphQLString) } }, resolve: (_s, { handle }) => q.one('SELECT id, handle, full_name, job_title, department FROM users WHERE handle = ?', handle) },
      kudos: { type: listOf(Kudos), args: { team: { type: GraphQLString }, since: { type: DateScalar }, first: { type: GraphQLInt, defaultValue: 20 } }, resolve: (_s, args) => kudosList(args) },
      recentKudos: { type: listOf(Kudos), args: { first: { type: GraphQLInt, defaultValue: 5 } }, resolve: (_s, { first }) => kudosList({ first: Math.min(first, 20) }) },
      standups: {
        type: listOf(Standup), args: { since: { type: DateScalar }, first: { type: GraphQLInt, defaultValue: 20 } },
        resolve: (_s, { since, first }) => q.all(`SELECT * FROM standups ${since ? 'WHERE created_at >= ?' : ''} ORDER BY created_at DESC, id DESC LIMIT ?`, ...(since ? [since] : []), Math.min(Math.max(Number(first) || 20, 1), 100))
      },
      ...workspace.query
    }
  }),
  mutation: new GraphQLObjectType({
    name: 'Mutation',
    fields: {
      giveKudos: { type: nonNull(Kudos), args: { input: { type: nonNull(KudosInput) } }, resolve: moderated(giveKudos) },
      postStandup: { type: nonNull(Standup), args: { input: { type: nonNull(StandupInput) } }, resolve: moderated(postStandup) },
      ...workspace.mutation
    }
  }),
  types: [DateScalar, DateTimeScalar, RichText, ...workspace.types]
});
