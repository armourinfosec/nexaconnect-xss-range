// /graphql: the GraphQL endpoint of the newer web client. POST a JSON body ({ query, variables, operationName },
// or an array of them for a batch), or GET a query in the URL. A browser that asks for HTML gets the explorer.
import { Router } from 'express';
import { GraphQLError, execute, getOperationAST, parse, specifiedRules, validate } from 'graphql';
import { escapeHtml, str } from '../lib/html.js';
import { isVulnerable, labState } from '../lib/labs.js';
import { requireAuth } from '../lib/auth.js';
import { schema } from '../graphql/schema.js';
import { graphqlEdge } from '../graphql/workspace.js';

const router = Router();
const MAX_BATCH = 10;

// Introspection is turned off while the server runs with field suggestions as the only schema hints.
function introspectionAllowed() {
  return labState().activeLab !== 'graphql-suggestion-srcdoc';
}

const NoIntrospection = (context) => ({
  Field(node) {
    if (node.name.value === '__schema' || node.name.value === '__type') {
      context.reportError(new GraphQLError('GraphQL introspection is not allowed on this server.', { nodes: node }));
    }
  }
});

const formatError = (err) => ({ message: err.message, ...(err.locations ? { locations: err.locations } : {}), ...(err.path ? { path: err.path } : {}), ...(err.extensions && Object.keys(err.extensions).length ? { extensions: err.extensions } : {}) });

/** Run one operation; returns { status, body }. */
function runOperation(request, { user, method, batch }) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) return { status: 400, body: { errors: [{ message: 'Each request must be an object with a query.' }] } };
  const source = typeof request.query === 'string' ? request.query : '';
  if (!source.trim()) return { status: 400, body: { errors: [{ message: 'Must provide a query string.' }] } };
  let variables = request.variables ?? null;
  if (typeof variables === 'string') {
    try { variables = variables.trim() ? JSON.parse(variables) : null; } catch { return { status: 400, body: { errors: [{ message: 'Variables are invalid JSON.' }] } }; }
  }
  if (variables !== null && (typeof variables !== 'object' || Array.isArray(variables))) return { status: 400, body: { errors: [{ message: 'Variables must be an object.' }] } };
  // Edge rules in front of the channel-topic mutation (graphql/workspace.js).
  const blocked = graphqlEdge({ query: source, variables });
  if (blocked) return blocked;
  let document;
  try {
    document = parse(source, { maxTokens: 2000 });
  } catch (err) {
    return { status: 400, body: { errors: [formatError(err)] } };
  }
  const rules = introspectionAllowed() ? specifiedRules : [...specifiedRules, NoIntrospection];
  const problems = validate(schema, document, rules, { maxErrors: 20 });
  if (problems.length) return { status: 400, body: { errors: problems.map(formatError) } };
  const operationName = typeof request.operationName === 'string' && request.operationName ? request.operationName : null;
  const operation = getOperationAST(document, operationName);
  if (method === 'GET' && operation && operation.operation !== 'query') {
    return { status: 405, body: { errors: [{ message: `Can only perform a ${operation.operation} operation from a POST request.` }] } };
  }
  const result = execute({ schema, document, variableValues: variables || undefined, operationName, contextValue: { user, batch } });
  return { status: 200, body: { ...(result.errors ? { errors: result.errors.map(formatError) } : {}), data: result.data ?? null } };
}

// #region lab:graphql-explorer-query
// The explorer opens with the query from its address (?query=…), so a query can be shared as a link.
function editorText(query) {
  if (isVulnerable('graphql-explorer-query')) {
    // VULNERABLE: "a textarea shows its content as plain text", so the query is written into it as it came. But
    // the HTML parser ends a <textarea> at the first </textarea>, whatever is inside.
    return String(query);
  }
  // SECURE: encode the query for HTML; the textarea still shows exactly the same text.
  return escapeHtml(query);
}
// #endregion lab:graphql-explorer-query

const SAMPLE_QUERY = `query RecentKudos {
  recentKudos(first: 5) {
    from { name }
    to { name }
    message
    createdAt
  }
}`;

router.get('/graphql', (req, res, next) => {
  if (req.accepts(['application/json', 'text/html']) === 'text/html') return next();
  if (!req.user) return res.status(401).json({ errors: [{ message: 'Authentication required' }] });
  const out = runOperation({ query: str(req.query.query), variables: req.query.variables === undefined ? null : str(req.query.variables), operationName: str(req.query.operationName) }, { user: req.user, method: 'GET', batch: false });
  res.status(out.status).json(out.body);
});

router.get('/graphql', requireAuth, (req, res) => {
  const query = req.query.query === undefined ? SAMPLE_QUERY : str(req.query.query);
  res.render('graphql/explorer', {
    title: 'GraphQL explorer', nav: 'developers', page: 'graphql-explorer',
    queryHtml: editorText(query), variables: str(req.query.variables), introspection: introspectionAllowed()
  });
});

router.post('/graphql', (req, res) => {
  if (!req.user) return res.status(401).json({ errors: [{ message: 'Authentication required' }] });
  if (!req.is('application/json')) return res.status(415).json({ errors: [{ message: 'Send the request as application/json.' }] });
  if (Array.isArray(req.body)) {
    if (!req.body.length || req.body.length > MAX_BATCH) return res.status(400).json({ errors: [{ message: `A batch holds 1 to ${MAX_BATCH} operations.` }] });
    return res.json(req.body.map((item) => runOperation(item, { user: req.user, method: 'POST', batch: true }).body));
  }
  const out = runOperation(req.body, { user: req.user, method: 'POST', batch: false });
  res.status(out.status).json(out.body);
});

export default router;
