// OpenAPI 3.1 documents for the NexaConnect REST API.
//
// `/api/v2/openapi.json` is the published document for the mobile app and partners. The web client's own
// endpoints under /api/v2/internal are described in a second document that is not linked from anywhere.

const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const json = (schema) => ({ 'application/json': { schema } });
const errors = {
  400: { description: 'Malformed request (for example an unknown sort field)', content: json(ref('Error')) },
  401: { description: 'No API key or session', content: json(ref('Error')) },
  404: { description: 'Not found', content: json(ref('Error')) },
  422: { description: 'Validation failed', content: json(ref('Error')) }
};
const pick = (...codes) => Object.fromEntries(codes.map((c) => [c, errors[c]]));

const security = [{ apiKey: [] }, { session: [] }];
const securitySchemes = {
  apiKey: { type: 'http', scheme: 'bearer', bearerFormat: 'nxk_…', description: 'Your personal API key from the Developers page.' },
  session: { type: 'apiKey', in: 'cookie', name: 'nc_session', description: 'The web session. State-changing requests also need the X-CSRF-Token header.' }
};

const schemas = {
  Error: {
    type: 'object', required: ['error'],
    properties: { error: { type: 'object', required: ['code', 'message'], properties: { code: { type: 'string' }, message: { type: 'string' }, details: {}, support_ref: { type: 'string', example: 'API-10042', description: 'Sent by the newer endpoints (releases, incidents, bookmarks, imports, handbooks). Quote it as the Reference of a support ticket and the support desk sees the request.' } } } }
  },
  Person: {
    type: 'object',
    properties: {
      id: { type: 'integer', example: 2 }, handle: { type: 'string', example: 'priya.shah' }, name: { type: 'string' },
      title: { type: 'string' }, department: { type: 'string' }, location: { type: 'string' }, availability: ref('Availability')
    }
  },
  Availability: {
    type: 'object', required: ['state'],
    properties: {
      state: { type: 'string', enum: ['available', 'busy', 'away', 'out_of_office'] },
      until: { type: ['string', 'null'], format: 'date', example: '2026-12-24' },
      note: { type: 'string', maxLength: 140, description: 'Short note shown next to your name in the People directory.' }
    }
  },
  AvailabilityInput: {
    type: 'object', required: ['availability'],
    properties: { availability: ref('Availability') },
    example: { availability: { state: 'away', until: '2026-12-24', note: 'Back after the holidays.' } }
  },
  Project: {
    type: 'object',
    properties: {
      code: { type: 'string', example: 'P-1042' }, name: { type: 'string' }, status: { type: 'string', enum: ['planning', 'active', 'at_risk', 'on_hold', 'completed'] },
      priority: { type: 'string' }, progress: { type: 'integer' }, due: { type: ['string', 'null'], format: 'date' }, team: { type: ['string', 'null'] }
    }
  },
  ProjectUpdate: {
    type: 'object',
    properties: { id: { type: 'integer' }, status: { type: 'string', enum: ['on_track', 'at_risk', 'off_track'] }, body_html: { type: 'string' }, author: ref('PersonRef'), created_at: { type: 'string', format: 'date-time' } }
  },
  ProjectUpdateInput: {
    type: 'object', required: ['body'],
    properties: {
      status: { type: 'string', enum: ['on_track', 'at_risk', 'off_track'], default: 'on_track' },
      body: { type: 'string', maxLength: 4000, description: 'Rich text. Allowed formatting: paragraphs, bold, italic, lists, links, code.' }
    }
  },
  PersonRef: { type: 'object', properties: { id: { type: 'integer' }, handle: { type: 'string' }, name: { type: 'string' } } },
  Task: {
    type: 'object',
    properties: {
      id: { type: 'integer' }, title: { type: 'string' }, status: { type: 'string', enum: ['todo', 'in_progress', 'review', 'done'] },
      due: { type: ['string', 'null'], format: 'date' }, labels: { type: 'array', items: { type: 'string' } },
      project: { type: 'object', properties: { code: { type: 'string' }, name: { type: 'string' } } },
      assignee: { oneOf: [ref('PersonRef'), { type: 'null' }] }, comments: { type: 'integer' }, url: { type: 'string' }
    }
  },
  TaskInput: {
    type: 'object', required: ['project', 'title'],
    properties: {
      project: { type: 'string', description: 'Project code', example: 'P-1042' },
      title: { type: 'string', maxLength: 120, description: 'Plain text; < and > are rejected.' },
      assignee_id: { type: 'integer', description: 'User id (see GET /people/{handle})', example: 5 },
      due: { type: 'string', format: 'date' },
      status: { type: 'string', enum: ['todo', 'in_progress', 'review', 'done'], default: 'todo' },
      labels: { type: 'array', maxItems: 6, items: { type: 'string', maxLength: 60 }, example: ['api', 'review'] }
    }
  },
  TaskPatch: { type: 'object', properties: { status: { type: 'string', enum: ['todo', 'in_progress', 'review', 'done'] }, due: { type: 'string', format: 'date' } } },
  TaskComment: { type: 'object', properties: { id: { type: 'integer' }, body: { type: 'string' }, author: ref('PersonRef'), client: { type: 'string' }, created_at: { type: 'string' } } },
  TaskCommentInput: { type: 'object', required: ['body'], properties: { body: { type: 'string', maxLength: 2000, description: 'Plain text; < and > are rejected. URLs become links.' } } },
  ActivityPage: {
    type: 'object',
    properties: {
      data: { type: 'array', items: { type: 'object', properties: { id: { type: 'integer' }, actor: ref('PersonRef'), summary: { type: 'string' }, created_at: { type: 'string', format: 'date-time' } } } },
      next_cursor: { type: ['string', 'null'], description: 'Opaque cursor for the next page. Pass it back unchanged as ?cursor=.' }
    }
  },
  BatchRequest: {
    type: 'object', required: ['operations'],
    properties: {
      operations: {
        type: 'array', maxItems: 20,
        items: {
          type: 'object', required: ['method', 'path'],
          properties: {
            id: { type: 'string', description: 'Echoed back in the matching result' },
            method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH'] },
            path: { type: 'string', description: 'Path relative to /api/v2, with an optional query string', example: '/tasks?assignee=me' },
            body: { type: 'object' }
          }
        }
      }
    },
    example: { operations: [{ id: 'a', method: 'PATCH', path: '/tasks/19', body: { status: 'in_progress' } }, { id: 'b', method: 'GET', path: '/tasks?assignee=me' }] }
  },
  BatchResponse: { type: 'object', properties: { results: { type: 'array', items: { type: 'object', properties: { id: { type: 'string' }, status: { type: 'integer' }, body: {} } } } } }
};

// Newer v2 endpoints (releases, status page incidents, bookmarks, contact imports, team handbooks).
const created = (name) => ({ 201: { description: 'Created', content: json({ type: 'object', properties: { data: ref(name) } }) } });
const listOf = (name) => ({ 200: { description: 'List', content: json({ type: 'object', properties: { data: { type: 'array', items: ref(name) } } }) } });
const one = (name) => ({ 200: { description: 'Item', content: json({ type: 'object', properties: { data: ref(name) } }) } });
const blocked = { 403: { description: 'Blocked by the edge rules (request_blocked)', content: json(ref('Error')) } };

const workspacePaths = {
  '/releases': {
    get: { tags: ['releases'], summary: 'Release notes, newest first', responses: { ...listOf('Release'), ...pick(401) } },
    post: {
      tags: ['releases'], summary: 'Publish release notes (from your pipeline)',
      requestBody: { required: true, content: json(ref('ReleaseInput')) },
      responses: { ...created('Release'), ...blocked, ...pick(401, 422) }
    }
  },
  '/incidents': {
    get: { tags: ['incidents'], summary: 'Status page incidents', responses: { ...listOf('Incident'), ...pick(401) } },
    post: {
      tags: ['incidents'], summary: 'Open an incident (you become its commander)',
      description: 'Open incidents are listed on the public status page (/status) with their latest update.',
      requestBody: { required: true, content: json(ref('IncidentInput')) },
      responses: { ...created('Incident'), ...pick(401, 422) }
    }
  },
  '/incidents/{id}': { get: { tags: ['incidents'], summary: 'One incident', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], responses: { ...one('Incident'), ...pick(401, 404) } } },
  '/bookmarks': {
    get: { tags: ['bookmarks'], summary: 'The workspace\'s shared links', responses: { ...listOf('Bookmark'), ...pick(401) } },
    post: { tags: ['bookmarks'], summary: 'Add a shared link', requestBody: { required: true, content: json(ref('BookmarkInput')) }, responses: { ...created('Bookmark'), ...blocked, ...pick(401, 422) } }
  },
  '/imports/contacts': {
    post: {
      tags: ['imports'], summary: 'Import partner contacts from the CRM export',
      description: 'Send the CRM\'s CSV export as it is (header name,company,email,phone; 1 to 200 rows). The CRM writes names '
        + 'HTML-encoded (O&#39;Brien); the import decodes them. Rows with markup are skipped. An administrator reviews each import.',
      requestBody: { required: true, content: { 'text/csv': { schema: { type: 'string' }, example: 'name,company,email,phone\nAoife O&#39;Brien,Brightline Freight,aoife@brightline.test,+353 1 555 0101\n' } } },
      responses: { 202: { description: 'Accepted; poll the Location', headers: { Location: { schema: { type: 'string' } } }, content: json({ type: 'object', properties: { data: { type: 'object', properties: { id: { type: 'integer' }, status: { type: 'string' }, location: { type: 'string' } } } } }) }, ...pick(401, 422) }
    }
  },
  '/imports/{id}': {
    get: {
      tags: ['imports'], summary: 'An import of yours: how many rows were imported',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
      responses: { 200: { description: 'Counts', content: json({ type: 'object', properties: { data: { type: 'object', properties: { id: { type: 'integer' }, status: { type: 'string' }, rows: { type: 'integer' }, imported: { type: 'integer' }, rejected: { type: 'integer' } } } } }) }, ...pick(401, 404) }
    }
  },
  '/teams/{slug}/handbook': {
    get: { tags: ['teams'], summary: 'The team\'s published handbook', parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }], responses: { ...one('HandbookRevision'), ...pick(401, 404) } }
  },
  '/teams/{slug}/handbook/revisions': {
    get: { tags: ['teams'], summary: 'Handbook revisions (team lead)', parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }], responses: { ...listOf('HandbookRevision'), ...pick(401, 404) } },
    post: {
      tags: ['teams'], summary: 'Write a handbook revision (team lead); publish it on the team\'s handbook page',
      description: 'Plain text; paragraphs are separated by a blank line. The placeholders {{ team.members }} and {{ team.projects }} are filled in when the handbook is shown.',
      parameters: [{ name: 'slug', in: 'path', required: true, schema: { type: 'string' } }],
      requestBody: { required: true, content: json({ type: 'object', required: ['body'], properties: { body: { type: 'string', maxLength: 4000 } } }) },
      responses: { ...created('HandbookRevision'), ...pick(401, 404, 422) }
    }
  },
  '/meetings': { get: { tags: ['meetings'], summary: 'Meetings you organise or attend', responses: { ...listOf('MeetingSummary'), ...pick(401) } } },
  '/meetings/{id}': { get: { tags: ['meetings'], summary: 'One meeting, with its agenda and minutes', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], responses: { ...one('Meeting'), ...pick(401, 404) } } },
  '/meetings/{id}/minutes': {
    put: {
      tags: ['meetings'], summary: 'Attach published minutes to a meeting (organiser)',
      description: 'Minutes are published by the meeting-room panels through DocumentExchange (SOAP), which answers a MinutesId. '
        + 'The organiser attaches minutes they published; attendees see them on the meeting page.',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
      requestBody: { required: true, content: json({ type: 'object', required: ['minutes_id'], properties: { minutes_id: { type: 'integer' } } }) },
      responses: { ...one('Meeting'), ...pick(401, 404, 422) }
    }
  }
};

const workspaceSchemas = {
  Release: { type: 'object', properties: { id: { type: 'integer' }, version: { type: 'string' }, title: { type: 'string' }, notes: { type: 'string' }, author: ref('PersonRef'), created_at: { type: 'string', format: 'date-time' } } },
  ReleaseInput: {
    type: 'object', required: ['version', 'title'],
    properties: { version: { type: 'string', example: '3.15.2' }, title: { type: 'string', maxLength: 80 }, notes: { type: 'string', maxLength: 48, description: 'One line. Basic formatting is kept; scripts and event handlers are removed.' } }
  },
  Incident: {
    type: 'object',
    properties: { id: { type: 'integer' }, title: { type: 'string' }, component: { type: 'string' }, severity: { type: 'string' }, status: { type: 'string', enum: ['investigating', 'monitoring', 'resolved'] }, update: { type: 'string' }, commander: ref('PersonRef'), created_at: { type: 'string', format: 'date-time' }, resolved_at: { type: ['string', 'null'], format: 'date-time' } }
  },
  IncidentInput: {
    type: 'object', required: ['title', 'component', 'severity'],
    properties: {
      title: { type: 'string', maxLength: 100 }, component: { type: 'string', enum: ['Carrier portal', 'Shipment events', 'Mobile app', 'Public API', 'Notifications'] },
      severity: { type: 'string', enum: ['minor', 'major', 'critical'] },
      update: { type: 'string', maxLength: 600, description: 'Shown on the status page. Basic formatting is kept; scripts, event handlers and script URLs are removed.' }
    }
  },
  Bookmark: { type: 'object', properties: { id: { type: 'integer' }, title: { type: 'string' }, url: { type: 'string' }, owner: ref('PersonRef'), created_at: { type: 'string', format: 'date-time' } } },
  BookmarkInput: { type: 'object', required: ['title', 'url'], properties: { title: { type: 'string', maxLength: 60 }, url: { type: 'string', maxLength: 200, description: 'An absolute URL.' } } },
  HandbookRevision: { type: 'object', properties: { id: { type: 'integer' }, body_html: { type: 'string' }, author: ref('PersonRef'), published_at: { type: ['string', 'null'], format: 'date-time' }, created_at: { type: 'string', format: 'date-time' } } },
  PersonRef: { type: 'object', properties: { id: { type: 'integer' }, handle: { type: 'string' }, name: { type: 'string' } } },
  MeetingSummary: { type: 'object', properties: { id: { type: 'integer' }, title: { type: 'string' }, room: { type: 'string' }, starts_at: { type: 'string', format: 'date-time' }, organizer: ref('PersonRef') } },
  Meeting: {
    type: 'object',
    properties: {
      id: { type: 'integer' }, title: { type: 'string' }, room: { type: 'string' }, starts_at: { type: 'string', format: 'date-time' }, organizer: ref('PersonRef'),
      attendees: { type: 'array', items: ref('PersonRef') }, agenda_html: { type: 'string' },
      minutes: { type: ['object', 'null'], properties: { id: { type: 'integer' }, html: { type: 'string' }, author: ref('PersonRef'), created_at: { type: 'string', format: 'date-time' } } }
    }
  }
};

const internalWorkspacePaths = {
  '/views': {
    get: { summary: 'Your task views', responses: { 200: { description: 'Views' } } },
    post: {
      summary: 'Create a task view',
      requestBody: { required: true, content: json(ref('TaskViewInput')) },
      responses: { 201: { description: 'The view' }, 422: { description: 'Validation failed' } }
    }
  },
  '/views/{id}': { get: { summary: 'A view you own or that was shared with you, with its rows', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], responses: { 200: { description: 'View and rows' }, 404: { description: 'Not found' } } } },
  '/incidents/{id}/postmortem': {
    get: { summary: 'An incident\'s postmortem', parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }], responses: { 200: { description: 'Postmortem HTML' } } },
    put: {
      summary: 'Write the postmortem (incident commander)',
      description: 'HTML from the editor, cleaned with the rich-text policy. Resolved incidents and their postmortems make up the weekly reliability report.',
      parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
      requestBody: { required: true, content: json({ type: 'object', required: ['html'], properties: { html: { type: 'string', maxLength: 4000 } } }) },
      responses: { 200: { description: 'The postmortem as stored' }, 403: { description: 'Not the commander' } }
    }
  }
};

const internalWorkspaceSchemas = {
  TaskViewInput: {
    type: 'object', required: ['name', 'columns'],
    properties: {
      name: { type: 'string', maxLength: 60 },
      status: { type: 'string', enum: ['todo', 'in_progress', 'review', 'done'] },
      columns: { type: 'array', minItems: 1, maxItems: 8, items: { type: 'object', required: ['field'], properties: { field: { type: 'string', enum: ['title', 'status', 'due', 'project', 'assignee'] }, label: ref('ColumnLabel') } } }
    }
  },
  ColumnLabel: {
    description: 'A plain-text label, or a rich label from the header editor (beta): its text, and the HTML the editor produced.',
    oneOf: [{ type: 'string', maxLength: 40 }, { type: 'object', required: ['text'], properties: { text: { type: 'string', maxLength: 40 }, html: { type: 'string', maxLength: 300 } } }]
  }
};

export function openApiDocument(origin) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'NexaConnect API', version: '2.6.0',
      description: 'REST API used by the NexaConnect mobile apps and by partner integrations. Authenticate with your personal API key '
        + '(Developers page) as a bearer token. Responses are JSON; errors use the Error object.\n\n'
        + 'API v1 (/api/v1) is deprecated and will be switched off on 31 March 2027. Move to v2 before then.\n\n'
        + 'Endpoints used only by NexaConnect\'s own web client are not part of this document.'
    },
    servers: [{ url: `${origin}/api/v2` }],
    security,
    tags: [{ name: 'me' }, { name: 'people' }, { name: 'projects' }, { name: 'tasks' }, { name: 'activity' }, { name: 'batch' },
      { name: 'releases' }, { name: 'incidents' }, { name: 'bookmarks' }, { name: 'imports' }, { name: 'teams' }, { name: 'meetings' }],
    paths: {
      '/me': { get: { tags: ['me'], summary: 'Your profile', responses: { 200: { description: 'Profile', content: json(ref('Person')) }, ...pick(401) } } },
      '/me/availability': {
        put: {
          tags: ['me'], summary: 'Set your availability (shown in the People directory)',
          requestBody: { required: true, content: json(ref('AvailabilityInput')) },
          responses: { 200: { description: 'Updated profile', content: json(ref('Person')) }, ...pick(401, 422) }
        }
      },
      '/people': { get: { tags: ['people'], summary: 'Workspace members', parameters: [{ name: 'department', in: 'query', schema: { type: 'string' } }], responses: { 200: { description: 'Members', content: json({ type: 'object', properties: { data: { type: 'array', items: ref('Person') } } }) }, ...pick(401) } } },
      '/people/{handle}': { get: { tags: ['people'], summary: 'One member', parameters: [{ name: 'handle', in: 'path', required: true, schema: { type: 'string' } }], responses: { 200: { description: 'Member', content: json(ref('Person')) }, ...pick(401, 404) } } },
      '/projects': {
        get: {
          tags: ['projects'], summary: 'Projects',
          parameters: [{ name: 'status', in: 'query', schema: { type: 'string' } }],
          responses: { 200: { description: 'Projects', content: json({ type: 'object', properties: { data: { type: 'array', items: ref('Project') } } }) }, ...pick(401) }
        }
      },
      '/projects/{code}': { get: { tags: ['projects'], summary: 'One project', parameters: [{ name: 'code', in: 'path', required: true, schema: { type: 'string', example: 'P-1042' } }], responses: { 200: { description: 'Project', content: json(ref('Project')) }, ...pick(401, 404) } } },
      '/projects/{code}/updates': {
        parameters: [{ name: 'code', in: 'path', required: true, schema: { type: 'string', example: 'P-1042' } }],
        get: { tags: ['projects'], summary: 'Status updates of a project', responses: { 200: { description: 'Updates', content: json({ type: 'object', properties: { data: { type: 'array', items: ref('ProjectUpdate') } } }) }, ...pick(401, 404) } },
        post: {
          tags: ['projects'], summary: 'Post a status update (shown on the project overview)',
          requestBody: { required: true, content: json(ref('ProjectUpdateInput')) },
          responses: { 201: { description: 'Created', content: json(ref('ProjectUpdate')) }, ...pick(401, 404, 422) }
        }
      },
      '/tasks': {
        get: {
          tags: ['tasks'], summary: 'Tasks',
          parameters: [
            { name: 'assignee', in: 'query', schema: { type: 'string', default: 'me' }, description: '`me`, a handle, or `all`' },
            { name: 'project', in: 'query', schema: { type: 'string' } },
            { name: 'status', in: 'query', schema: { type: 'string', enum: ['open', 'todo', 'in_progress', 'review', 'done'] } },
            { name: 'sort', in: 'query', schema: { type: 'string', default: 'due' }, description: 'Comma-separated fields, `-` for descending. Sortable: due, title, status, project, created. Example: `-due,title`.' }
          ],
          responses: { 200: { description: 'Tasks', content: json({ type: 'object', properties: { data: { type: 'array', items: ref('Task') }, meta: { type: 'object' } } }) }, ...pick(400, 401) }
        },
        post: { tags: ['tasks'], summary: 'Create a task', requestBody: { required: true, content: json(ref('TaskInput')) }, responses: { 201: { description: 'Created', content: json(ref('Task')) }, ...pick(401, 404, 422) } }
      },
      '/tasks/{id}': {
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        get: { tags: ['tasks'], summary: 'One task', responses: { 200: { description: 'Task', content: json(ref('Task')) }, ...pick(401, 404) } },
        patch: { tags: ['tasks'], summary: 'Update status or due date', requestBody: { required: true, content: json(ref('TaskPatch')) }, responses: { 200: { description: 'Task', content: json(ref('Task')) }, ...pick(401, 404, 422) } }
      },
      '/tasks/{id}/comments': {
        parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'integer' } }],
        get: { tags: ['tasks'], summary: 'Comments on a task', responses: { 200: { description: 'Comments', content: json({ type: 'object', properties: { data: { type: 'array', items: ref('TaskComment') } } }) }, ...pick(401, 404) } },
        post: { tags: ['tasks'], summary: 'Comment on a task', requestBody: { required: true, content: json(ref('TaskCommentInput')) }, responses: { 201: { description: 'Created', content: json(ref('TaskComment')) }, ...pick(401, 404, 422) } }
      },
      '/activity': {
        get: {
          tags: ['activity'], summary: 'Workspace activity, newest first, paginated with a cursor',
          parameters: [
            { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 50, default: 10 } },
            { name: 'team', in: 'query', schema: { type: 'string' }, description: 'Team slug' },
            { name: 'cursor', in: 'query', schema: { type: 'string' }, description: 'next_cursor from the previous page' }
          ],
          responses: { 200: { description: 'One page', content: json(ref('ActivityPage')) }, ...pick(400, 401) }
        }
      },
      '/batch': {
        post: {
          tags: ['batch'], summary: 'Run up to 20 API calls in one request (used by the mobile apps to sync offline changes)',
          requestBody: { required: true, content: json(ref('BatchRequest')) },
          responses: { 200: { description: 'One result per operation, in order', content: json(ref('BatchResponse')) }, ...pick(400, 401) }
        }
      },
      ...workspacePaths
    },
    components: { securitySchemes, schemas: { ...schemas, ...workspaceSchemas } }
  };
}

export function internalOpenApiDocument(origin) {
  return {
    openapi: '3.1.0',
    info: {
      title: 'NexaConnect web client API (internal)', version: '2.6.0-internal',
      description: 'Endpoints used by NexaConnect\'s own web client. Not supported for partners and may change without notice.'
    },
    servers: [{ url: `${origin}/api/v2/internal` }],
    security,
    paths: {
      '/profile-links': {
        get: { summary: 'Links on your profile card', responses: { 200: { description: 'Links', content: json({ type: 'object', properties: { data: { type: 'array', items: ref('ProfileLink') } } }) } } },
        put: {
          summary: 'Replace the links on your profile card (new profile editor)',
          description: 'Each link object is handed to the profile card component as its properties, so the editor can '
            + 'send extra attributes (title, target, rel) without a schema change.',
          requestBody: { required: true, content: json({ type: 'object', required: ['links'], properties: { links: { type: 'array', maxItems: 6, items: ref('ProfileLink') } } }) },
          responses: { 200: { description: 'Saved links' }, 422: { description: 'Validation failed' } }
        }
      },
      ...internalWorkspacePaths
    },
    components: {
      securitySchemes,
      schemas: {
        ProfileLink: {
          type: 'object', additionalProperties: true,
          properties: { label: { type: 'string', maxLength: 40 }, href: { type: 'string', format: 'uri' }, title: { type: 'string' }, target: { type: 'string' } },
          example: { label: 'Portfolio', href: 'https://alexrivera.example', title: 'My portfolio' }
        },
        ...internalWorkspaceSchemas
      }
    }
  };
}
