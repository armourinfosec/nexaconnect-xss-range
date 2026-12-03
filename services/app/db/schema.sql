-- NexaConnect application schema (SQLite).
-- Applied on every lab launch/reset by src/db/index.js, followed by seed.sql.
-- All data is synthetic. No production data belongs in this database.

PRAGMA foreign_keys = ON;

CREATE TABLE users (
  id               INTEGER PRIMARY KEY,
  handle           TEXT NOT NULL UNIQUE,
  email            TEXT NOT NULL UNIQUE,
  password_hash    TEXT NOT NULL DEFAULT '',
  full_name        TEXT NOT NULL,
  job_title        TEXT NOT NULL DEFAULT '',
  department       TEXT NOT NULL DEFAULT '',
  role             TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('member', 'agent', 'admin')),
  bio              TEXT NOT NULL DEFAULT '',
  website          TEXT NOT NULL DEFAULT '',
  location         TEXT NOT NULL DEFAULT '',
  timezone         TEXT NOT NULL DEFAULT 'UTC',
  phone            TEXT NOT NULL DEFAULT '',
  avatar_color     TEXT NOT NULL DEFAULT '#4f46e5',
  banner_url       TEXT NOT NULL DEFAULT '',
  email_signature  TEXT NOT NULL DEFAULT '',
  status_text      TEXT NOT NULL DEFAULT '',
  availability_state TEXT NOT NULL DEFAULT 'available' CHECK (availability_state IN ('available', 'busy', 'away', 'out_of_office')),
  availability_until TEXT,
  availability_note  TEXT NOT NULL DEFAULT '',
  created_at       TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen_at     TEXT
);

CREATE TABLE sessions (
  id          TEXT PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf_token  TEXT NOT NULL,
  user_agent  TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  expires_at  TEXT NOT NULL
);

CREATE TABLE teams (
  id           INTEGER PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  description  TEXT NOT NULL DEFAULT '',
  color        TEXT NOT NULL DEFAULT '#4f46e5',
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE team_members (
  team_id  INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  user_id  INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role     TEXT NOT NULL DEFAULT 'member' CHECK (role IN ('lead', 'member')),
  PRIMARY KEY (team_id, user_id)
);

CREATE TABLE announcements (
  id          INTEGER PRIMARY KEY,
  team_id     INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  author_id   INTEGER NOT NULL REFERENCES users(id),
  title       TEXT NOT NULL,
  body_html   TEXT NOT NULL,
  pinned      INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE projects (
  id                INTEGER PRIMARY KEY,
  code              TEXT NOT NULL UNIQUE,
  name              TEXT NOT NULL,
  team_id           INTEGER REFERENCES teams(id),
  owner_id          INTEGER NOT NULL REFERENCES users(id),
  status            TEXT NOT NULL DEFAULT 'planning'
                    CHECK (status IN ('planning', 'active', 'at_risk', 'on_hold', 'completed')),
  priority          TEXT NOT NULL DEFAULT 'medium'
                    CHECK (priority IN ('low', 'medium', 'high', 'critical')),
  progress          INTEGER NOT NULL DEFAULT 0,
  description_html  TEXT NOT NULL DEFAULT '',
  start_date        TEXT,
  due_date          TEXT,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE project_members (
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role        TEXT NOT NULL DEFAULT 'contributor',
  PRIMARY KEY (project_id, user_id)
);

CREATE TABLE tasks (
  id           INTEGER PRIMARY KEY,
  project_id   INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title        TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'in_progress', 'review', 'done')),
  assignee_id  INTEGER REFERENCES users(id),
  due_date     TEXT,
  labels       TEXT NOT NULL DEFAULT '[]',
  created_by   INTEGER REFERENCES users(id),
  created_at   TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE comments (
  id          INTEGER PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  author_id   INTEGER NOT NULL REFERENCES users(id),
  body        TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE project_docs (
  id          INTEGER PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  body_html   TEXT NOT NULL DEFAULT '',
  author_id   INTEGER NOT NULL REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE threads (
  id                INTEGER PRIMARY KEY,
  category          TEXT NOT NULL,
  title             TEXT NOT NULL,
  author_id         INTEGER NOT NULL REFERENCES users(id),
  pinned            INTEGER NOT NULL DEFAULT 0,
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  last_activity_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE posts (
  id          INTEGER PRIMARY KEY,
  thread_id   INTEGER NOT NULL REFERENCES threads(id) ON DELETE CASCADE,
  author_id   INTEGER NOT NULL REFERENCES users(id),
  body_html   TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE tickets (
  id            INTEGER PRIMARY KEY,
  number        TEXT NOT NULL UNIQUE,
  requester_id  INTEGER NOT NULL REFERENCES users(id),
  assignee_id   INTEGER REFERENCES users(id),
  subject       TEXT NOT NULL,
  description   TEXT NOT NULL,
  reference     TEXT NOT NULL DEFAULT '',
  category      TEXT NOT NULL DEFAULT 'General',
  priority      TEXT NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
  status        TEXT NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'open', 'pending', 'resolved', 'closed')),
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE ticket_replies (
  id          INTEGER PRIMARY KEY,
  ticket_id   INTEGER NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
  author_id   INTEGER NOT NULL REFERENCES users(id),
  body        TEXT NOT NULL,
  internal    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE conversations (
  id          INTEGER PRIMARY KEY,
  title       TEXT NOT NULL DEFAULT '',
  kind        TEXT NOT NULL DEFAULT 'direct' CHECK (kind IN ('direct', 'group')),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE conversation_members (
  conversation_id  INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  user_id          INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  last_read_at     TEXT,
  PRIMARY KEY (conversation_id, user_id)
);

CREATE TABLE messages (
  id               INTEGER PRIMARY KEY,
  conversation_id  INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id        INTEGER NOT NULL REFERENCES users(id),
  body             TEXT NOT NULL,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE notifications (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  actor_id    INTEGER REFERENCES users(id),
  kind        TEXT NOT NULL,
  title       TEXT NOT NULL,
  excerpt     TEXT NOT NULL DEFAULT '',
  link        TEXT NOT NULL DEFAULT '/',
  read_at     TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE files (
  id          INTEGER PRIMARY KEY,
  public_id   TEXT NOT NULL UNIQUE,
  owner_id    INTEGER NOT NULL REFERENCES users(id),
  project_id  INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  folder      TEXT NOT NULL DEFAULT 'General',
  name        TEXT NOT NULL,
  mime_type   TEXT NOT NULL,
  size_bytes  INTEGER NOT NULL DEFAULT 0,
  content     BLOB,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE activity (
  id            INTEGER PRIMARY KEY,
  actor_id      INTEGER NOT NULL REFERENCES users(id),
  verb          TEXT NOT NULL,
  target_type   TEXT NOT NULL,
  target_ref    TEXT NOT NULL DEFAULT '',
  summary_html  TEXT NOT NULL,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE integrations (
  id           INTEGER PRIMARY KEY,
  slug         TEXT NOT NULL UNIQUE,
  name         TEXT NOT NULL,
  vendor       TEXT NOT NULL,
  category     TEXT NOT NULL,
  tagline      TEXT NOT NULL,
  description  TEXT NOT NULL,
  installs     INTEGER NOT NULL DEFAULT 0,
  color        TEXT NOT NULL DEFAULT '#4f46e5',
  installed    INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE reviews (
  id              INTEGER PRIMARY KEY,
  integration_id  INTEGER NOT NULL REFERENCES integrations(id) ON DELETE CASCADE,
  author_id       INTEGER NOT NULL REFERENCES users(id),
  rating          INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  headline        TEXT NOT NULL,
  body            TEXT NOT NULL,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE generated_reports (
  id            INTEGER PRIMARY KEY,
  kind          TEXT NOT NULL,
  title         TEXT NOT NULL,
  generated_by  INTEGER NOT NULL REFERENCES users(id),
  html          TEXT NOT NULL,
  row_count     INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE help_articles (
  id          INTEGER PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  title       TEXT NOT NULL,
  category    TEXT NOT NULL,
  summary     TEXT NOT NULL,
  body_html   TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE metrics_weekly (
  week_start        TEXT NOT NULL,
  team_slug         TEXT NOT NULL,
  opened            INTEGER NOT NULL,
  closed            INTEGER NOT NULL,
  cycle_time_hours  REAL NOT NULL,
  csat              REAL NOT NULL,
  PRIMARY KEY (week_start, team_slug)
);

CREATE TABLE audit_log (
  id          INTEGER PRIMARY KEY,
  actor_id    INTEGER REFERENCES users(id),
  action      TEXT NOT NULL,
  detail      TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- ---------- Developer APIs (REST v2/v1, SOAP, GraphQL) ----------

CREATE TABLE api_keys (
  user_id       INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  token         TEXT NOT NULL UNIQUE,
  created_at    TEXT NOT NULL DEFAULT (datetime('now')),
  last_used_at  TEXT
);

CREATE TABLE task_comments (
  id          INTEGER PRIMARY KEY,
  task_id     INTEGER NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  author_id   INTEGER NOT NULL REFERENCES users(id),
  body        TEXT NOT NULL,
  client      TEXT NOT NULL DEFAULT 'web',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE project_updates (
  id          INTEGER PRIMARY KEY,
  project_id  INTEGER NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  author_id   INTEGER NOT NULL REFERENCES users(id),
  status      TEXT NOT NULL DEFAULT 'on_track' CHECK (status IN ('on_track', 'at_risk', 'off_track')),
  body_html   TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE task_reports (
  id            INTEGER PRIMARY KEY,
  title         TEXT NOT NULL,
  generated_by  INTEGER NOT NULL REFERENCES users(id),
  html          TEXT NOT NULL,
  row_count     INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE profile_links (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL DEFAULT 0,
  link_json   TEXT NOT NULL
);

-- Legacy sync services (SOAP): directory notes, partner contacts and profile cards from DirectorySync; calendar
-- events from CalendarSync; failed WS-Security sign-ins and the sync reports built from them.
CREATE TABLE directory_notes (
  user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  note        TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE partner_contacts (
  id               INTEGER PRIMARY KEY,
  owner_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  company          TEXT NOT NULL DEFAULT '',
  email            TEXT NOT NULL DEFAULT '',
  phone            TEXT NOT NULL DEFAULT '',
  extensions_json  TEXT NOT NULL DEFAULT '[]',
  synced_at        TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE profile_cards (
  user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  headline    TEXT NOT NULL DEFAULT '',
  pronouns    TEXT NOT NULL DEFAULT '',
  office      TEXT NOT NULL DEFAULT '',
  card_html   TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE calendar_events (
  id                INTEGER PRIMARY KEY,
  uid               TEXT NOT NULL,
  organizer_id      INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  subject           TEXT NOT NULL,
  starts_at         TEXT NOT NULL,
  ends_at           TEXT NOT NULL,
  location          TEXT NOT NULL DEFAULT '',
  meeting_url       TEXT NOT NULL DEFAULT '',
  description_html  TEXT NOT NULL DEFAULT '',
  binding           TEXT NOT NULL DEFAULT '1.1',
  created_at        TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (organizer_id, uid)
);

CREATE TABLE event_attendees (
  event_id  INTEGER NOT NULL REFERENCES calendar_events(id) ON DELETE CASCADE,
  user_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (event_id, user_id)
);

CREATE TABLE sync_failures (
  id          INTEGER PRIMARY KEY,
  service     TEXT NOT NULL,
  operation   TEXT NOT NULL,
  username    TEXT NOT NULL,
  reason      TEXT NOT NULL,
  client_ip   TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE sync_reports (
  id            INTEGER PRIMARY KEY,
  title         TEXT NOT NULL,
  generated_by  INTEGER NOT NULL REFERENCES users(id),
  html          TEXT NOT NULL,
  row_count     INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- GraphQL (the newer web client): kudos between colleagues, daily standups, and the weekly standup digest.
CREATE TABLE kudos (
  id            INTEGER PRIMARY KEY,
  from_id       INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  to_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  message       TEXT NOT NULL,
  message_html  TEXT NOT NULL DEFAULT '',
  theme         TEXT NOT NULL DEFAULT 'CONFETTI' CHECK (theme IN ('CONFETTI', 'STARS', 'PLAIN')),
  card_html     TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE standups (
  id          INTEGER PRIMARY KEY,
  author_id   INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  yesterday   TEXT NOT NULL,
  today       TEXT NOT NULL,
  blockers    TEXT NOT NULL DEFAULT '',
  notes_html  TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE standup_digests (
  id            INTEGER PRIMARY KEY,
  title         TEXT NOT NULL,
  generated_by  INTEGER NOT NULL REFERENCES users(id),
  html          TEXT NOT NULL,
  row_count     INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_comments_project ON comments(project_id, created_at);
CREATE INDEX idx_posts_thread ON posts(thread_id, created_at);
CREATE INDEX idx_messages_conversation ON messages(conversation_id, created_at);
CREATE INDEX idx_notifications_user ON notifications(user_id, created_at);
CREATE INDEX idx_activity_created ON activity(created_at);
CREATE INDEX idx_files_folder ON files(folder);
CREATE INDEX idx_tickets_requester ON tickets(requester_id);
CREATE INDEX idx_task_comments_task ON task_comments(task_id, created_at);
CREATE INDEX idx_project_updates_project ON project_updates(project_id, created_at);
CREATE INDEX idx_calendar_events_start ON calendar_events(starts_at);
CREATE INDEX idx_sync_failures_created ON sync_failures(created_at);
CREATE INDEX idx_kudos_created ON kudos(created_at);
CREATE INDEX idx_standups_created ON standups(created_at);

-- Release notes, status page incidents, bookmarks, contact imports, task views, API error log, team handbooks
-- (REST API, Very Hard and Insane labs).
CREATE TABLE releases (
  id          INTEGER PRIMARY KEY,
  author_id   INTEGER NOT NULL REFERENCES users(id),
  version     TEXT NOT NULL,
  title       TEXT NOT NULL,
  notes       TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE incidents (
  id              INTEGER PRIMARY KEY,
  commander_id    INTEGER NOT NULL REFERENCES users(id),
  title           TEXT NOT NULL,
  component       TEXT NOT NULL,
  severity        TEXT NOT NULL CHECK (severity IN ('minor', 'major', 'critical')),
  update_html     TEXT NOT NULL DEFAULT '',
  postmortem_html TEXT NOT NULL DEFAULT '',
  status          TEXT NOT NULL DEFAULT 'investigating' CHECK (status IN ('investigating', 'monitoring', 'resolved')),
  resolved_at     TEXT,
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE reliability_reports (
  id            INTEGER PRIMARY KEY,
  title         TEXT NOT NULL,
  generated_by  INTEGER NOT NULL REFERENCES users(id),
  html          TEXT NOT NULL,
  incident_count INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE bookmarks (
  id          INTEGER PRIMARY KEY,
  owner_id    INTEGER NOT NULL REFERENCES users(id),
  title       TEXT NOT NULL,
  url         TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE contact_imports (
  id          INTEGER PRIMARY KEY,
  owner_id    INTEGER NOT NULL REFERENCES users(id),
  rows_total  INTEGER NOT NULL DEFAULT 0,
  imported    INTEGER NOT NULL DEFAULT 0,
  rejected    INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE contact_import_rows (
  id          INTEGER PRIMARY KEY,
  import_id   INTEGER NOT NULL REFERENCES contact_imports(id) ON DELETE CASCADE,
  row_no      INTEGER NOT NULL,
  name        TEXT NOT NULL,
  company     TEXT NOT NULL DEFAULT '',
  email       TEXT NOT NULL DEFAULT '',
  phone       TEXT NOT NULL DEFAULT ''
);

CREATE TABLE task_views (
  id            INTEGER PRIMARY KEY,
  owner_id      INTEGER NOT NULL REFERENCES users(id),
  name          TEXT NOT NULL,
  columns_json  TEXT NOT NULL,
  status_filter TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE task_view_shares (
  view_id     INTEGER NOT NULL REFERENCES task_views(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shared_at   TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (view_id, user_id)
);

CREATE TABLE api_errors (
  id            INTEGER PRIMARY KEY,
  ref           TEXT NOT NULL UNIQUE,
  user_id       INTEGER REFERENCES users(id),
  method        TEXT NOT NULL,
  path          TEXT NOT NULL,
  status        INTEGER NOT NULL,
  code          TEXT NOT NULL,
  message       TEXT NOT NULL,
  client_name   TEXT NOT NULL DEFAULT '',
  ticket_number TEXT,
  escalated_at  TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE handbook_revisions (
  id            INTEGER PRIMARY KEY,
  team_id       INTEGER NOT NULL REFERENCES teams(id) ON DELETE CASCADE,
  author_id     INTEGER NOT NULL REFERENCES users(id),
  body_html     TEXT NOT NULL,
  published_at  TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX idx_incidents_created ON incidents(created_at);
CREATE INDEX idx_api_errors_escalated ON api_errors(escalated_at);

-- SOAP services of the Very Hard and Insane labs: partner tickets (HelpdeskSync), report schedules
-- (ReportingService), meetings with agendas and minutes (DocumentExchange), contacts (ContactExchange) and expense
-- claims (ExpenseSync).
CREATE TABLE partner_tickets (
  id            INTEGER PRIMARY KEY,
  submitted_by  INTEGER NOT NULL REFERENCES users(id),
  partner       TEXT NOT NULL,
  subject       TEXT NOT NULL,
  description   TEXT NOT NULL DEFAULT '',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE partner_replies (
  id             INTEGER PRIMARY KEY,
  ticket_id      INTEGER NOT NULL REFERENCES partner_tickets(id) ON DELETE CASCADE,
  submitted_by   INTEGER NOT NULL REFERENCES users(id),
  author         TEXT NOT NULL,
  body           TEXT NOT NULL,
  signature_html TEXT NOT NULL DEFAULT '',
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE partner_ticket_shares (
  ticket_id  INTEGER NOT NULL REFERENCES partner_tickets(id) ON DELETE CASCADE,
  user_id    INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shared_by  INTEGER NOT NULL REFERENCES users(id),
  shared_at  TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (ticket_id, user_id)
);

CREATE TABLE report_schedules (
  id          INTEGER PRIMARY KEY,
  owner_id    INTEGER NOT NULL REFERENCES users(id),
  name        TEXT NOT NULL,
  recipients  TEXT NOT NULL,
  cron        TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE meeting_minutes (
  id          INTEGER PRIMARY KEY,
  author_id   INTEGER NOT NULL REFERENCES users(id),
  html        TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE meetings (
  id            INTEGER PRIMARY KEY,
  organizer_id  INTEGER NOT NULL REFERENCES users(id),
  title         TEXT NOT NULL,
  room          TEXT NOT NULL DEFAULT '',
  starts_at     TEXT NOT NULL,
  agenda_html   TEXT NOT NULL DEFAULT '',
  minutes_id    INTEGER REFERENCES meeting_minutes(id),
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE meeting_attendees (
  meeting_id  INTEGER NOT NULL REFERENCES meetings(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (meeting_id, user_id)
);

CREATE TABLE contacts (
  id            INTEGER PRIMARY KEY,
  owner_id      INTEGER NOT NULL REFERENCES users(id),
  full_name     TEXT NOT NULL,
  organisation  TEXT NOT NULL DEFAULT '',
  email         TEXT NOT NULL DEFAULT '',
  phone         TEXT NOT NULL DEFAULT '',
  note          TEXT NOT NULL DEFAULT '',
  source        TEXT NOT NULL DEFAULT 'manual',
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE contact_shares (
  contact_id  INTEGER NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shared_at   TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (contact_id, user_id)
);

CREATE TABLE expense_claims (
  id            INTEGER PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  merchant      TEXT NOT NULL,
  amount_cents  INTEGER NOT NULL,
  currency      TEXT NOT NULL CHECK (currency IN ('EUR', 'GBP', 'USD')),
  spent_on      TEXT NOT NULL,
  category      TEXT NOT NULL,
  note          TEXT NOT NULL DEFAULT '',
  status        TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'approved', 'rejected')),
  submitted_at  TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

-- GraphQL API of the Very Hard and Insane labs: shout-outs (and imports from the old intranet), channel topics,
-- spotlight posts, member skills and the people export, recognition nominations and reports, the client error
-- console, and drafts with preview links.
CREATE TABLE shoutout_imports (
  id          INTEGER PRIMARY KEY,
  owner_id    INTEGER NOT NULL REFERENCES users(id),
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved')),
  approved_by INTEGER REFERENCES users(id),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE shoutouts (
  id          INTEGER PRIMARY KEY,
  author_id   INTEGER NOT NULL REFERENCES users(id),
  text        TEXT NOT NULL,
  import_id   INTEGER REFERENCES shoutout_imports(id) ON DELETE CASCADE,
  posted_on   TEXT,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE channels (
  id          INTEGER PRIMARY KEY,
  slug        TEXT NOT NULL UNIQUE,
  name        TEXT NOT NULL,
  topic       TEXT NOT NULL DEFAULT '',
  updated_by  INTEGER REFERENCES users(id),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE spotlight_posts (
  id          INTEGER PRIMARY KEY,
  author_id   INTEGER NOT NULL REFERENCES users(id),
  slug        TEXT NOT NULL UNIQUE,
  title       TEXT NOT NULL,
  body_json   TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE member_skills (
  user_id     INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  skills_json TEXT NOT NULL,
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE people_exports (
  id          INTEGER PRIMARY KEY,
  built_by    INTEGER NOT NULL REFERENCES users(id),
  html        TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE nominations (
  id             INTEGER PRIMARY KEY,
  nominator_id   INTEGER NOT NULL REFERENCES users(id),
  nominee_id     INTEGER NOT NULL REFERENCES users(id),
  citation       TEXT NOT NULL,
  citation_html  TEXT NOT NULL DEFAULT '',
  status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted')),
  submitted_at   TEXT,
  created_at     TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE recognition_reports (
  id          INTEGER PRIMARY KEY,
  built_by    INTEGER NOT NULL REFERENCES users(id),
  html        TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE graphql_traces (
  id          INTEGER PRIMARY KEY,
  user_id     INTEGER NOT NULL REFERENCES users(id),
  field       TEXT NOT NULL,
  message     TEXT NOT NULL,
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE client_error_reports (
  id            INTEGER PRIMARY KEY,
  user_id       INTEGER NOT NULL REFERENCES users(id),
  trace_id      INTEGER NOT NULL REFERENCES graphql_traces(id),
  note          TEXT NOT NULL DEFAULT '',
  escalated_at  TEXT,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE drafts (
  id          INTEGER PRIMARY KEY,
  author_id   INTEGER NOT NULL REFERENCES users(id),
  title       TEXT NOT NULL,
  body_html   TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
