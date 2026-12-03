-- NexaConnect synthetic seed data for the fictional "Halcyon Logistics" workspace.
-- Every person, company, address and number below is invented for training use.
-- Password hashes are filled in by src/db/index.js (all accounts share the lab password).

INSERT INTO users (id, handle, email, full_name, job_title, department, role, bio, website, location, timezone, phone, avatar_color, banner_url, status_text, created_at, last_seen_at) VALUES
 (1,  'alex.rivera',     'alex.rivera@halcyon-logistics.test',     'Alex Rivera',     'Senior Product Designer',       'Product Design',        'member', 'Designing calm, accessible tools for dispatchers and drivers. Previously led design for a regional rail operator. Ask me about type scales.', 'https://alexrivera.example', 'Lisbon, Portugal', 'Europe/Lisbon', '+351 21 555 0142', '#7c3aed', '', 'Heads down on brand refresh', datetime('now', '-410 days'), datetime('now', '-5 minutes')),
 (2,  'priya.shah',      'priya.shah@halcyon-logistics.test',      'Priya Shah',      'Engineering Manager',           'Platform Engineering',  'member', 'Engineering manager for the carrier platform. I care about boring deploys, fast feedback and kind code reviews.', 'https://priya.example', 'Manchester, UK', 'Europe/London', '+44 161 555 0199', '#0891b2', 'https://images.example/banners/priya-peaks.jpg', 'In planning until 3pm', datetime('now', '-820 days'), datetime('now', '-2 minutes')),
 (3,  'dana.whitfield',  'dana.whitfield@halcyon-logistics.test',  'Dana Whitfield',  'IT & Workspace Administrator',  'Operations',            'admin',  'Keeps the workspace running: access reviews, SSO, device policy and the occasional printer exorcism.', '', 'Rotterdam, Netherlands', 'Europe/Amsterdam', '+31 10 555 0177', '#0f766e', '', 'Access review week', datetime('now', '-1200 days'), datetime('now', '-30 minutes')),
 (4,  'marcus.oyelaran', 'marcus.oyelaran@halcyon-logistics.test', 'Marcus Oyelaran', 'Support Team Lead',             'Customer Support',      'agent',  'Leading the support desk. Fan of clear macros, short SLAs and long hikes.', '', 'Dublin, Ireland', 'Europe/Dublin', '+353 1 555 0123', '#ea580c', '', 'On queue duty', datetime('now', '-690 days'), datetime('now', '-12 minutes')),
 (5,  'jordan.kim',      'jordan.kim@halcyon-logistics.test',      'Jordan Kim',      'Staff Software Engineer',       'Platform Engineering',  'member', 'Backend and infrastructure. Currently untangling the shipment events pipeline.', '', 'Berlin, Germany', 'Europe/Berlin', '', '#2563eb', '', '', datetime('now', '-640 days'), datetime('now', '-3 hours')),
 (6,  'sofia.marquez',   'sofia.marquez@halcyon-logistics.test',   'Sofía Márquez',   'Senior Product Manager',        'Product Management',    'member', 'PM for onboarding and self-serve. Spreadsheets are my love language.', '', 'Madrid, Spain', 'Europe/Madrid', '', '#db2777', '', 'Customer interviews all day', datetime('now', '-530 days'), datetime('now', '-1 hours')),
 (7,  'ethan.brooks',    'ethan.brooks@halcyon-logistics.test',    'Ethan Brooks',    'Customer Success Manager',      'Customer Support',      'agent',  'Looking after our enterprise shippers in the Nordics.', '', 'Oslo, Norway', 'Europe/Oslo', '', '#65a30d', '', '', datetime('now', '-300 days'), datetime('now', '-1 days')),
 (8,  'mei.tanaka',      'mei.tanaka@halcyon-logistics.test',      'Mei Tanaka',      'Data Analyst',                  'Product Management',    'member', 'Dashboards, experiments and the occasional SQL crime.', '', 'Amsterdam, Netherlands', 'Europe/Amsterdam', '', '#9333ea', '', '', datetime('now', '-260 days'), datetime('now', '-6 hours')),
 (9,  'liam.oconnor',    'liam.oconnor@halcyon-logistics.test',    'Liam O''Connor',  'Partnerships Director',         'Sales',                 'member', 'Building the partner ecosystem around the Halcyon API.', '', 'Cork, Ireland', 'Europe/Dublin', '', '#ca8a04', '', '', datetime('now', '-900 days'), datetime('now', '-2 days')),
 (10, 'fatima.haddad',   'fatima.haddad@halcyon-logistics.test',   'Fatima Haddad',   'QA Lead',                       'Platform Engineering',  'member', 'Test strategy, release quality and making flaky tests extinct.', '', 'Lyon, France', 'Europe/Paris', '', '#dc2626', '', '', datetime('now', '-480 days'), datetime('now', '-4 hours')),
 (11, 'noah.bennett',    'noah.bennett@halcyon-logistics.test',    'Noah Bennett',    'Support Specialist',            'Customer Support',      'agent',  'Tier 2 support for carrier integrations.', '', 'Dublin, Ireland', 'Europe/Dublin', '', '#0d9488', '', '', datetime('now', '-200 days'), datetime('now', '-50 minutes')),
 (12, 'grace.adeyemi',   'grace.adeyemi@halcyon-logistics.test',   'Grace Adeyemi',   'UX Researcher',                 'Product Design',        'member', 'Research ops and usability testing with drivers in the field.', '', 'London, UK', 'Europe/London', '', '#be185d', '', '', datetime('now', '-350 days'), datetime('now', '-7 hours')),
 (13, 'oliver.schmidt',  'oliver.schmidt@halcyon-logistics.test',  'Oliver Schmidt',  'Finance Controller',            'Finance',               'member', 'Month-end close, vendor payments and budget forecasts.', '', 'Hamburg, Germany', 'Europe/Berlin', '', '#475569', '', '', datetime('now', '-1000 days'), datetime('now', '-3 days')),
 (14, 'hannah.weiss',    'hannah.weiss@halcyon-logistics.test',    'Hannah Weiss',    'Marketing Lead',                'Marketing',             'member', 'Brand, campaigns and the quarterly customer newsletter.', '', 'Zurich, Switzerland', 'Europe/Zurich', '', '#f59e0b', '', '', datetime('now', '-610 days'), datetime('now', '-9 hours'));

UPDATE users SET email_signature = 'Alex Rivera · Senior Product Designer<br>Halcyon Logistics · Lisbon' WHERE id = 1;
UPDATE users SET email_signature = 'Priya Shah<br>Engineering Manager, Platform' WHERE id = 2;

INSERT INTO teams (id, slug, name, description, color, created_at) VALUES
 (1, 'design',   'Product Design',       'Product, brand and research. We own the design system, the brand refresh and usability research with drivers and dispatchers.', '#7c3aed', datetime('now', '-900 days')),
 (2, 'platform', 'Platform Engineering', 'Carrier portal, shipment events pipeline, public API and the mobile driver app backend.', '#0891b2', datetime('now', '-1100 days')),
 (3, 'support',  'Customer Support',     'Support desk for shippers and carriers. Tier 1 and tier 2, plus customer success for enterprise accounts.', '#ea580c', datetime('now', '-1000 days')),
 (4, 'product',  'Product Management',   'Roadmap, discovery, analytics and partner launches.', '#db2777', datetime('now', '-950 days')),
 (5, 'growth',   'Marketing & Growth',   'Campaigns, website, newsletter and events.', '#f59e0b', datetime('now', '-700 days'));

INSERT INTO team_members (team_id, user_id, role) VALUES
 (1, 1, 'lead'), (1, 12, 'member'), (1, 14, 'member'),
 (2, 2, 'lead'), (2, 5, 'member'), (2, 10, 'member'),
 (3, 4, 'lead'), (3, 11, 'member'), (3, 7, 'member'),
 (4, 6, 'lead'), (4, 8, 'member'), (4, 9, 'member'),
 (5, 14, 'lead'), (5, 9, 'member'), (5, 13, 'member');

INSERT INTO announcements (team_id, author_id, title, body_html, pinned, created_at) VALUES
 (1, 1, 'Brand refresh kickoff on Thursday', '<p>We kick off the <strong>Brand Refresh 2026</strong> workstream on Thursday at 10:00 (Lisbon). Please skim the brand voice draft in the project docs beforehand.</p>', 1, datetime('now', '-2 days')),
 (1, 12, 'Usability sessions with dispatchers', '<p>Five remote sessions are booked for next week. Observers welcome — sign up in the research tracker.</p>', 0, datetime('now', '-6 days')),
 (2, 2, 'Change freeze for Carrier Portal v3', '<p>From <strong>Monday 18:00 UTC</strong> only release-blocking fixes go to <code>main</code>. Ping me if you need an exception.</p>', 1, datetime('now', '-1 days')),
 (2, 5, 'Postmortem: event pipeline lag', '<p>Write-up of last Tuesday''s 40-minute lag in shipment events is in the Engineering folder.</p>', 0, datetime('now', '-9 days')),
 (3, 4, 'Holiday coverage rota', '<p>The December rota is published. Swap shifts through the queue settings page, not by DM please.</p>', 1, datetime('now', '-3 days')),
 (4, 6, 'Q1 roadmap review', '<p>Draft roadmap is open for comments until Friday.</p>', 0, datetime('now', '-4 days')),
 (5, 14, 'Newsletter goes out Tuesday', '<p>Final copy deadline is Monday noon.</p>', 0, datetime('now', '-5 days'));

INSERT INTO projects (id, code, name, team_id, owner_id, status, priority, progress, description_html, start_date, due_date, created_at, updated_at) VALUES
 (1, 'P-1042', 'Carrier Portal v3', 2, 2, 'active', 'high', 64,
  '<p>Third major version of the carrier self-service portal: new load board, document upload and real-time tracking.</p><h3>Goals</h3><ul><li>Reduce carrier onboarding time from 5 days to 1</li><li>Replace legacy document e-mail flow</li><li>Hit p95 page load under 1.5 s</li></ul>',
  date('now', '-80 days'), date('now', '+24 days'), datetime('now', '-80 days'), datetime('now', '-1 days')),
 (2, 'P-1043', 'Driver App 2.0', 2, 5, 'active', 'medium', 41,
  '<p>Offline-first rewrite of the driver app with proof-of-delivery capture and route hints.</p>',
  date('now', '-60 days'), date('now', '+55 days'), datetime('now', '-60 days'), datetime('now', '-2 days')),
 (3, 'P-1045', 'Customer Onboarding Revamp', 4, 6, 'at_risk', 'high', 37,
  '<p>Shorten time-to-first-shipment for self-serve shippers. Blocked on billing platform decisions.</p>',
  date('now', '-45 days'), date('now', '+12 days'), datetime('now', '-45 days'), datetime('now', '-3 hours')),
 (4, 'P-1046', 'Freight Analytics Dashboard', 4, 8, 'active', 'medium', 58,
  '<p>Self-serve analytics for shippers: lane performance, on-time rate and cost per mile.</p>',
  date('now', '-50 days'), date('now', '+30 days'), datetime('now', '-50 days'), datetime('now', '-1 days')),
 (5, 'P-1047', 'Help Center Migration', 3, 4, 'planning', 'medium', 12,
  '<p>Move help articles from the legacy wiki into the NexaConnect help center and retire the old portal.</p>',
  date('now', '-10 days'), date('now', '+70 days'), datetime('now', '-10 days'), datetime('now', '-2 days')),
 (6, 'P-1048', 'Billing Platform Consolidation', 2, 10, 'on_hold', 'critical', 22,
  '<p>Consolidate three invoicing systems into one. On hold pending vendor contract.</p>',
  date('now', '-120 days'), date('now', '+90 days'), datetime('now', '-120 days'), datetime('now', '-12 days')),
 (7, 'P-1049', 'Brand Refresh 2026', 1, 1, 'active', 'medium', 46,
  '<p>Refresh the Halcyon visual identity across product, website and trucks.</p><ul><li>New logo lock-ups</li><li>Updated colour palette with AA contrast</li><li>Icon set for the driver app</li></ul>',
  date('now', '-30 days'), date('now', '+40 days'), datetime('now', '-30 days'), datetime('now', '-6 hours')),
 (8, 'P-1050', 'Design System Tokens', 1, 12, 'completed', 'low', 100,
  '<p>Migrated colours, spacing and type to design tokens shared by web and mobile.</p>',
  date('now', '-160 days'), date('now', '-20 days'), datetime('now', '-160 days'), datetime('now', '-20 days')),
 (9, 'P-1051', 'Partner API Launch', 4, 9, 'active', 'high', 71,
  '<p>Public launch of the partner API with sandbox, docs portal and rate-limit tiers.</p>',
  date('now', '-70 days'), date('now', '+15 days'), datetime('now', '-70 days'), datetime('now', '-5 hours'));

INSERT INTO project_members (project_id, user_id, role) VALUES
 (1, 2, 'owner'), (1, 5, 'contributor'), (1, 10, 'contributor'), (1, 1, 'contributor'),
 (2, 5, 'owner'), (2, 2, 'contributor'), (2, 12, 'contributor'),
 (3, 6, 'owner'), (3, 8, 'contributor'), (3, 1, 'contributor'), (3, 13, 'viewer'),
 (4, 8, 'owner'), (4, 6, 'contributor'), (4, 5, 'contributor'),
 (5, 4, 'owner'), (5, 11, 'contributor'), (5, 7, 'contributor'),
 (6, 10, 'owner'), (6, 13, 'contributor'), (6, 2, 'contributor'),
 (7, 1, 'owner'), (7, 12, 'contributor'), (7, 14, 'contributor'), (7, 2, 'viewer'),
 (8, 12, 'owner'), (8, 1, 'contributor'),
 (9, 9, 'owner'), (9, 5, 'contributor'), (9, 6, 'contributor');

INSERT INTO tasks (project_id, title, status, assignee_id, due_date) VALUES
 (1, 'Load board: virtualised table for 10k rows', 'in_progress', 5, date('now', '+4 days')),
 (1, 'Document upload with virus scanning', 'review', 10, date('now', '+2 days')),
 (1, 'Carrier onboarding wizard copy review', 'todo', 1, date('now', '+6 days')),
 (1, 'Performance budget in CI', 'done', 2, date('now', '-3 days')),
 (1, 'Tracking map clustering', 'todo', 5, date('now', '+10 days')),
 (2, 'Offline sync conflict resolution', 'in_progress', 5, date('now', '+8 days')),
 (2, 'Proof-of-delivery camera flow', 'review', 12, date('now', '+3 days')),
 (3, 'Self-serve pricing page experiment', 'in_progress', 6, date('now', '+5 days')),
 (3, 'Activation funnel dashboard', 'todo', 8, date('now', '+9 days')),
 (4, 'Lane performance chart', 'done', 8, date('now', '-4 days')),
 (4, 'Cost per mile model', 'in_progress', 8, date('now', '+7 days')),
 (5, 'Inventory legacy wiki articles', 'in_progress', 11, date('now', '+12 days')),
 (6, 'Vendor shortlist', 'done', 13, date('now', '-15 days')),
 (7, 'Logo lock-up explorations', 'review', 1, date('now', '+1 days')),
 (7, 'Accessible colour palette', 'in_progress', 12, date('now', '+5 days')),
 (7, 'Truck livery mock-ups', 'todo', 14, date('now', '+14 days')),
 (9, 'Sandbox environment', 'done', 5, date('now', '-6 days')),
 (9, 'Rate limit tiers', 'review', 9, date('now', '+2 days'));

INSERT INTO comments (project_id, author_id, body, created_at) VALUES
 (1, 2, 'Kick-off notes are in the runbook doc. We are aiming for a staged rollout: 10% of carriers in week one.', datetime('now', '-6 days')),
 (1, 5, 'Load board virtualisation is working locally — 10k rows scroll at 60fps. Will open the PR tomorrow.', datetime('now', '-4 days')),
 (1, 10, 'Heads-up: document upload still fails for HEIC images from iOS. Added a test case.', datetime('now', '-2 days')),
 (1, 1, 'Updated the onboarding wizard mocks with the shorter copy. @priya.shah can you sanity-check step 3?', datetime('now', '-1 days')),
 (1, 2, 'Looks good to me — ship it. Thanks Alex!', datetime('now', '-20 hours')),
 (7, 12, 'Research summary: drivers read the app in direct sunlight, contrast is the top complaint.', datetime('now', '-5 days')),
 (7, 1, 'Agreed — the new palette targets AA for all text and AAA for the dispatch board.', datetime('now', '-4 days')),
 (7, 14, 'Marketing needs final lock-ups by the 15th for the newsletter header.', datetime('now', '-1 days')),
 (3, 6, 'Experiment results are in: the shorter form lifted activation by 7%.', datetime('now', '-3 days')),
 (9, 9, 'Two launch partners confirmed for the sandbox beta.', datetime('now', '-2 days'));

INSERT INTO project_docs (id, project_id, title, body_html, author_id, created_at, updated_at) VALUES
 (1, 1, 'Release runbook', '<h2>Release runbook</h2><p>Use this checklist for every Carrier Portal v3 release.</p><ol><li>Confirm the change freeze calendar.</li><li>Run the smoke suite against staging.</li><li>Post in <code>#carrier-portal-v3</code> before promoting.</li></ol><blockquote>Rollback is a single click in the deploy console.</blockquote>', 2, datetime('now', '-20 days'), datetime('now', '-3 days')),
 (2, 1, 'API deprecation notes', '<h2>Deprecations</h2><p>The <code>/v2/loads</code> endpoint is removed in v3. Carriers get 90 days notice.</p>', 5, datetime('now', '-15 days'), datetime('now', '-8 days')),
 (3, 7, 'Brand voice guidelines', '<h2>Brand voice</h2><p>Halcyon sounds <strong>calm, precise and helpful</strong>. We avoid jargon and exclamation marks.</p><ul><li>Say "shipment", not "consignment".</li><li>Use sentence case in headings.</li></ul>', 1, datetime('now', '-12 days'), datetime('now', '-2 days')),
 (4, 7, 'Logo usage rules', '<h2>Logo usage</h2><p>Minimum clear space equals the height of the "H". Never place the logo on busy photography.</p>', 12, datetime('now', '-10 days'), datetime('now', '-10 days'));

INSERT INTO threads (id, category, title, author_id, pinned, created_at, last_activity_at) VALUES
 (1, 'General',     'Lisbon office move — FAQ', 3, 1, datetime('now', '-14 days'), datetime('now', '-1 days')),
 (2, 'Engineering', 'Proposal: move daily standups to async updates', 5, 0, datetime('now', '-6 days'), datetime('now', '-3 hours')),
 (3, 'Product',     'Which charting library for the analytics dashboard?', 8, 0, datetime('now', '-9 days'), datetime('now', '-2 days')),
 (4, 'Design',      'Design critique: new onboarding flow (round 2)', 12, 0, datetime('now', '-4 days'), datetime('now', '-5 hours')),
 (5, 'General',     'Lunch & learn ideas for December', 14, 0, datetime('now', '-3 days'), datetime('now', '-1 days'));

INSERT INTO posts (thread_id, author_id, body_html, created_at) VALUES
 (1, 3, '<p>We move into the new Lisbon hub on the <strong>15th</strong>. Badges are ready at reception from the 12th.</p><ul><li>Parking: 20 spaces, book via the facilities form.</li><li>Lockers: first come, first served.</li></ul>', datetime('now', '-14 days')),
 (1, 1, '<p>Is there a quiet room for research calls? We run a lot of remote sessions.</p>', datetime('now', '-13 days')),
 (1, 3, '<p>Yes — two phone booths on floor 2 and a bookable focus room.</p>', datetime('now', '-1 days')),
 (2, 5, '<p>Standups are eating 15 minutes a day across 3 time zones. Proposal: written updates in the team thread by 10:00 local, sync call only on Mondays.</p>', datetime('now', '-6 days')),
 (2, 2, '<p>I like it. Let''s trial it for two sprints and review in the retro.</p>', datetime('now', '-5 days')),
 (2, 10, '<p>+1. Can we keep a short sync before releases?</p>', datetime('now', '-3 hours')),
 (3, 8, '<p>Shortlist: a canvas-based library for big lane charts vs an SVG one for accessibility. Opinions?</p>', datetime('now', '-9 days')),
 (3, 6, '<p>Accessibility wins for customer-facing charts. Canvas for internal heavy dashboards is fine.</p>', datetime('now', '-2 days')),
 (4, 12, '<p>Round 2 mocks are in the Brand Assets folder. Key changes: fewer steps, progress indicator, inline help.</p>', datetime('now', '-4 days')),
 (4, 1, '<p>The progress indicator tested well. I''d drop the illustration on step 1 — it pushes the form below the fold on laptops.</p>', datetime('now', '-5 hours')),
 (5, 14, '<p>Ideas so far: <em>writing good bug reports</em>, <em>intro to our pricing model</em>, <em>accessibility basics</em>. Add yours!</p>', datetime('now', '-3 days')),
 (5, 9, '<p>Happy to run one on how partners use the API.</p>', datetime('now', '-1 days'));

INSERT INTO tickets (id, number, requester_id, assignee_id, subject, description, reference, category, priority, status, created_at, updated_at) VALUES
 (1, 'NC-4815', 1, 4, 'VPN disconnects every 20 minutes', 'Since the client update on Monday the VPN drops roughly every 20 minutes when I am on the office Wi-Fi. Reconnecting works.', 'IT-20431', 'IT & access', 'normal', 'open', datetime('now', '-3 days'), datetime('now', '-1 days')),
 (2, 'NC-4816', 6, 11, 'Invoice PDF shows wrong VAT number', 'A shipper reports that invoice INV-88213 shows our old VAT number in the footer.', 'INV-88213', 'Billing', 'high', 'pending', datetime('now', '-2 days'), datetime('now', '-5 hours')),
 (3, 'NC-4817', 2, 4, 'Need access to staging deploy console', 'Requesting deploy rights on the staging console for the Carrier Portal v3 release window.', 'ACC-3302', 'IT & access', 'normal', 'resolved', datetime('now', '-8 days'), datetime('now', '-6 days')),
 (4, 'NC-4818', 9, 7, 'Partner sandbox keys not arriving', 'Two partners have not received sandbox API keys by e-mail after signing up.', 'PRT-1190', 'Partner API', 'urgent', 'open', datetime('now', '-1 days'), datetime('now', '-2 hours')),
 (5, 'NC-4819', 13, NULL, 'Expense export missing October', 'The expense export for October is empty when filtered by cost centre FIN-02.', 'FIN-0042', 'Finance', 'normal', 'new', datetime('now', '-6 hours'), datetime('now', '-6 hours')),
 (6, 'NC-4820', 1, 11, 'Laptop dock not detected', 'The new USB-C dock is not detected after the last firmware update.', 'HW-7781', 'Hardware', 'low', 'pending', datetime('now', '-9 days'), datetime('now', '-4 days'));

INSERT INTO ticket_replies (ticket_id, author_id, body, internal, created_at) VALUES
 (1, 4, 'Thanks Alex — we are seeing this for a few people on the new client. Could you send the client log from the VPN menu?', 0, datetime('now', '-2 days')),
 (1, 1, 'Log attached in the Engineering folder (vpn-client.log).', 0, datetime('now', '-1 days')),
 (1, 4, 'Likely the DTLS keep-alive change. Escalating to network team.', 1, datetime('now', '-1 days')),
 (2, 11, 'Finance confirmed the template still has the old VAT number. Fix scheduled for Thursday.', 0, datetime('now', '-5 hours')),
 (3, 4, 'Access granted for the release window. It expires automatically in 14 days.', 0, datetime('now', '-6 days')),
 (4, 7, 'Mail logs show the messages were deferred by the partner''s mail server. Re-sending manually.', 0, datetime('now', '-2 hours'));

INSERT INTO conversations (id, title, kind, created_at) VALUES
 (1, '', 'direct', datetime('now', '-60 days')),
 (2, '', 'direct', datetime('now', '-20 days')),
 (3, 'design-crit', 'group', datetime('now', '-200 days')),
 (4, '', 'direct', datetime('now', '-90 days')),
 (5, 'carrier-portal-v3', 'group', datetime('now', '-80 days'));

INSERT INTO conversation_members (conversation_id, user_id, last_read_at) VALUES
 (1, 1, datetime('now', '-1 hours')), (1, 2, datetime('now', '-2 hours')),
 (2, 1, datetime('now', '-1 days')),  (2, 4, datetime('now', '-1 days')),
 (3, 1, datetime('now', '-3 hours')), (3, 12, datetime('now', '-3 hours')), (3, 14, datetime('now', '-1 days')),
 (4, 2, datetime('now', '-4 hours')), (4, 5, datetime('now', '-4 hours')),
 (5, 2, datetime('now', '-1 hours')), (5, 5, datetime('now', '-2 hours')), (5, 10, datetime('now', '-5 hours')), (5, 1, datetime('now', '-6 hours'));

INSERT INTO messages (conversation_id, sender_id, body, created_at) VALUES
 (1, 2, 'Hey Alex, do you have ten minutes today to go through the onboarding wizard copy?', datetime('now', '-3 hours')),
 (1, 1, 'Sure — 15:30 works. I''ll bring the **shorter** variant.', datetime('now', '-2 hours')),
 (1, 2, 'Perfect, sending an invite.', datetime('now', '-2 hours')),
 (2, 1, 'Hi Marcus, any update on the VPN ticket (NC-4815)?', datetime('now', '-1 days')),
 (2, 4, 'Escalated to the network team, should hear back tomorrow.', datetime('now', '-1 days')),
 (3, 12, 'Uploaded round 2 of the onboarding mocks. Feedback by Friday please!', datetime('now', '-4 days')),
 (3, 14, 'Love the progress bar. Can we try the brand teal for the CTA?', datetime('now', '-1 days')),
 (3, 1, 'Will do. Spec here: [Brand palette](https://design.example/palette)', datetime('now', '-3 hours')),
 (4, 5, 'Event pipeline is green again. Root cause write-up coming.', datetime('now', '-9 days')),
 (4, 2, 'Thanks Jordan. Let''s review it in the Thursday sync.', datetime('now', '-9 days')),
 (5, 2, 'Reminder: change freeze starts Monday 18:00 UTC.', datetime('now', '-1 days')),
 (5, 10, 'Smoke suite is green on staging.', datetime('now', '-6 hours'));

INSERT INTO notifications (user_id, actor_id, kind, title, excerpt, link, read_at, created_at) VALUES
 (2, 1, 'mention', 'Carrier Portal v3', 'Updated the onboarding wizard mocks with the shorter copy. @priya.shah can you sanity-check step 3?', '/projects/P-1042/comments', NULL, datetime('now', '-1 days')),
 (2, 10, 'task', 'Carrier Portal v3', 'Document upload with virus scanning moved to Review', '/projects/P-1042', NULL, datetime('now', '-2 days')),
 (2, 3, 'system', 'Access review', 'Quarterly access review starts next Monday. Please confirm your team''s access.', '/dashboard', datetime('now', '-3 days'), datetime('now', '-4 days')),
 (1, 2, 'reply', 'Carrier Portal v3', 'Looks good to me — ship it. Thanks Alex!', '/projects/P-1042/comments', NULL, datetime('now', '-20 hours')),
 (1, 4, 'ticket', 'NC-4815', 'Marcus replied to your ticket: VPN disconnects every 20 minutes', '/support/tickets/NC-4815', NULL, datetime('now', '-2 days')),
 (1, 14, 'mention', 'Brand Refresh 2026', 'Marketing needs final lock-ups by the 15th for the newsletter header.', '/projects/P-1049/comments', datetime('now', '-20 hours'), datetime('now', '-1 days')),
 (4, 1, 'ticket', 'NC-4815', 'Alex added a reply to NC-4815', '/support/console/NC-4815', NULL, datetime('now', '-1 days')),
 (3, 2, 'access', 'Access request', 'Priya requested deploy rights on staging', '/admin/users', datetime('now', '-7 days'), datetime('now', '-8 days'));

INSERT INTO files (public_id, owner_id, project_id, folder, name, mime_type, size_bytes, content, created_at, updated_at) VALUES
 ('fl_3x9k2m7q', 12, 7, 'Brand Assets', 'halcyon-logo-mark.svg', 'image/svg+xml', 412,
  CAST('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="240" height="240"><rect width="120" height="120" rx="26" fill="#0f766e"/><path d="M34 30h14v24h24V30h14v60H72V66H48v24H34z" fill="#fff"/><circle cx="96" cy="26" r="7" fill="#f59e0b"/></svg>' AS BLOB),
  datetime('now', '-25 days'), datetime('now', '-25 days')),
 ('fl_8p1w4r6t', 12, 7, 'Brand Assets', 'onboarding-mocks-round2.pdf', 'application/pdf', 18234, CAST('Synthetic placeholder document for NexaConnect training data.' AS BLOB), datetime('now', '-4 days'), datetime('now', '-4 days')),
 ('fl_5n7v2c9d', 1, 7, 'Brand Assets', 'palette-v4.png', 'image/png', 30422, NULL, datetime('now', '-3 days'), datetime('now', '-3 days')),
 ('fl_2h6j8k1l', 5, 1, 'Engineering', 'event-pipeline-postmortem.md', 'text/markdown', 5310, CAST('# Event pipeline lag postmortem\n\nSynthetic training document.' AS BLOB), datetime('now', '-9 days'), datetime('now', '-9 days')),
 ('fl_9q3e5r7y', 1, NULL, 'Engineering', 'vpn-client.log', 'text/plain', 2201, CAST('2026-11-27T09:12:03Z dtls keepalive timeout (synthetic)' AS BLOB), datetime('now', '-1 days'), datetime('now', '-1 days')),
 ('fl_4t6y8u2i', 13, 6, 'Contracts', 'billing-vendor-shortlist.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 48211, NULL, datetime('now', '-15 days'), datetime('now', '-15 days')),
 ('fl_7o9p1a3s', 8, 4, 'Reports', 'lane-performance-october.csv', 'text/csv', 9120, CAST('lane,on_time_rate,cost_per_mile\nRTM-HAM,0.94,1.82\nLIS-MAD,0.91,1.64\n' AS BLOB), datetime('now', '-6 days'), datetime('now', '-6 days')),
 ('fl_6d8f2g4h', 3, NULL, 'Onboarding', 'new-starter-checklist.pdf', 'application/pdf', 102400, CAST('Synthetic placeholder document for NexaConnect training data.' AS BLOB), datetime('now', '-40 days'), datetime('now', '-40 days'));

INSERT INTO activity (actor_id, verb, target_type, target_ref, summary_html, created_at) VALUES
 (2, 'commented', 'project', 'P-1042', 'commented on <a href="/projects/P-1042/comments">Carrier Portal v3</a>', datetime('now', '-20 hours')),
 (1, 'commented', 'project', 'P-1042', 'commented on <a href="/projects/P-1042/comments">Carrier Portal v3</a>', datetime('now', '-1 days')),
 (14, 'commented', 'project', 'P-1049', 'commented on <a href="/projects/P-1049/comments">Brand Refresh 2026</a>', datetime('now', '-1 days')),
 (1, 'uploaded', 'file', 'fl_9q3e5r7y', 'uploaded <a href="/files#/folder/Engineering">vpn-client.log</a> to Engineering', datetime('now', '-1 days')),
 (10, 'moved', 'task', 'P-1042', 'moved <strong>Document upload with virus scanning</strong> to Review in <a href="/projects/P-1042">Carrier Portal v3</a>', datetime('now', '-2 days')),
 (1, 'uploaded', 'file', 'fl_5n7v2c9d', 'uploaded <a href="/files#/folder/Brand%20Assets">palette-v4.png</a> to Brand Assets', datetime('now', '-3 days')),
 (12, 'uploaded', 'file', 'fl_8p1w4r6t', 'uploaded <a href="/files#/folder/Brand%20Assets">onboarding-mocks-round2.pdf</a> to Brand Assets', datetime('now', '-4 days')),
 (6, 'updated', 'project', 'P-1045', 'marked <a href="/projects/P-1045">Customer Onboarding Revamp</a> as at risk', datetime('now', '-4 days')),
 (8, 'uploaded', 'file', 'fl_7o9p1a3s', 'uploaded <a href="/files#/folder/Reports">lane-performance-october.csv</a> to Reports', datetime('now', '-6 days'));

INSERT INTO integrations (id, slug, name, vendor, category, tagline, description, installs, color, installed) VALUES
 (1, 'relay-chat',   'Relay Chat',        'Relay Labs',        'Communication', 'Mirror NexaConnect discussions into Relay channels.', 'Two-way sync between NexaConnect discussions and Relay Chat channels, with mention routing and quiet hours.', 1840, '#4f46e5', 1),
 (2, 'ledgerly',     'Ledgerly Accounting','Ledgerly Inc.',    'Finance',       'Push approved invoices and expenses to Ledgerly.', 'Sync invoices, expense reports and cost centres with Ledgerly. Supports multi-currency and VAT reports.', 920, '#16a34a', 0),
 (3, 'cargotrack',   'CargoTrack Live',   'Northbound Telematics', 'Logistics', 'Live shipment tracking inside projects and tickets.', 'Embed live vehicle positions and ETA predictions in NexaConnect projects, tickets and reports.', 2310, '#0891b2', 1),
 (4, 'calsync',      'CalSync',           'Brightday Software', 'Productivity', 'Two-way calendar sync for tasks and milestones.', 'Sync task due dates and project milestones with team calendars. Supports working hours and time zones.', 3105, '#ea580c', 0),
 (5, 'inkflow',      'InkFlow eSign',     'InkFlow',           'Documents',     'Send contracts for signature from the Files area.', 'Prepare, send and track e-signature requests for files stored in NexaConnect.', 640, '#db2777', 0),
 (6, 'statuswatch',  'StatusWatch',       'Ninefold Ops',      'Monitoring',    'Incident alerts and status pages in your workspace.', 'Route incident alerts to teams, open tickets automatically and publish status updates.', 1288, '#dc2626', 1);

INSERT INTO reviews (integration_id, author_id, rating, headline, body, created_at) VALUES
 (1, 5, 5, 'Finally one place for discussions', 'Mention routing works well and quiet hours stopped the 2am pings.', datetime('now', '-30 days')),
 (1, 14, 4, 'Great, a bit noisy at first', 'Took a day to tune channel mapping, now it is great.', datetime('now', '-12 days')),
 (3, 4, 5, 'Support team loves the ETA widget', 'We answer "where is my truck" tickets in seconds now.', datetime('now', '-20 days')),
 (3, 9, 4, 'Partners ask for this in every demo', 'Would love historical replay of routes.', datetime('now', '-8 days')),
 (3, 2, 5, 'Rock solid', 'No outages in three months and the API is well documented.', datetime('now', '-3 days')),
 (4, 6, 4, 'Does what it says', 'Milestones show up in calendars reliably.', datetime('now', '-40 days')),
 (6, 10, 5, 'Incident tickets open themselves', 'Auto-ticketing cut our response time in half.', datetime('now', '-15 days')),
 (2, 13, 3, 'Good but VAT mapping is fiddly', 'Works once configured, but setting up VAT codes took a while.', datetime('now', '-25 days'));

INSERT INTO generated_reports (kind, title, generated_by, html, row_count, created_at) VALUES
 ('access-review', 'Workspace access review — previous quarter', 3,
  '<table class="table"><thead><tr><th>Member</th><th>Job title</th><th>Department</th><th>Role</th><th>Last seen</th></tr></thead><tbody><tr><td>Dana Whitfield</td><td>IT &amp; Workspace Administrator</td><td>Operations</td><td>admin</td><td>today</td></tr></tbody></table>',
  1, datetime('now', '-92 days'));

INSERT INTO help_articles (slug, title, category, summary, body_html, updated_at) VALUES
 ('reset-password', 'Resetting your password', 'Account', 'Change or reset your NexaConnect password and sign out other sessions.', '<p>Open <strong>Account → Security</strong> and choose <em>Change password</em>. If you forgot it, use the link on the sign-in page.</p>', datetime('now', '-30 days')),
 ('invite-teammates', 'Inviting teammates to a workspace', 'Workspace', 'Admins can invite people by e-mail or enable domain sign-up.', '<p>Admins can invite people from <strong>Admin → Members</strong>.</p>', datetime('now', '-50 days')),
 ('configure-sso', 'Configuring single sign-on', 'Security', 'Connect your identity provider with SAML 2.0 or OIDC.', '<p>Single sign-on is available on the Enterprise plan.</p>', datetime('now', '-20 days')),
 ('export-reports', 'Exporting and sharing reports', 'Reports', 'Download CSV exports or share a branded print view of any report.', '<p>Every report has <strong>Export CSV</strong> and <strong>Print / share</strong> actions.</p>', datetime('now', '-10 days')),
 ('notification-settings', 'Managing notifications', 'Notifications', 'Choose which mentions, replies and ticket updates notify you.', '<p>Open the notification center and choose <em>Preferences</em>.</p>', datetime('now', '-15 days')),
 ('file-sharing-limits', 'File sharing limits and supported types', 'Files', 'Uploads up to 512 KB per file in this workspace; images, documents and vector graphics are supported.', '<p>Files are shared with everyone in the workspace unless placed in a private project.</p>', datetime('now', '-5 days')),
 ('vpn-troubleshooting', 'Troubleshooting VPN disconnects', 'IT & access', 'Steps to collect client logs and common fixes for dropped VPN sessions.', '<p>Collect the client log from the VPN menu and attach it to a ticket.</p>', datetime('now', '-3 days')),
 ('ticket-priorities', 'How ticket priorities work', 'Support', 'What low, normal, high and urgent mean and their response targets.', '<p>Urgent tickets have a 1 hour first-response target.</p>', datetime('now', '-60 days'));

-- Twelve weeks of synthetic delivery metrics per team (deterministic values).
WITH RECURSIVE weeks(n) AS (SELECT 0 UNION ALL SELECT n + 1 FROM weeks WHERE n < 11),
teams_m(slug, base, k) AS (VALUES ('platform', 38, 3), ('support', 112, 7), ('product', 21, 2), ('design', 17, 5))
INSERT INTO metrics_weekly (week_start, team_slug, opened, closed, cycle_time_hours, csat)
SELECT date('now', 'weekday 1', printf('-%d days', (12 - n) * 7)),
       slug,
       base + ((n * k + 3) % 9) - 4,
       base + ((n * (k + 2) + 5) % 11) - 5,
       round(30 + ((n * k) % 13) * 1.7 + base / 10.0, 1),
       round(4.1 + ((n + k) % 7) * 0.11, 2)
FROM weeks, teams_m;

INSERT INTO audit_log (actor_id, action, detail, created_at) VALUES
 (3, 'sso.updated', 'Updated identity provider certificate', datetime('now', '-10 days')),
 (3, 'member.role_changed', 'Granted agent role to noah.bennett', datetime('now', '-30 days')),
 (4, 'ticket.assigned', 'Assigned NC-4815 to marcus.oyelaran', datetime('now', '-3 days')),
 (2, 'access.requested', 'Requested staging deploy rights', datetime('now', '-8 days'));

-- ---------- Developer APIs: data the REST, SOAP and GraphQL clients read and write ----------

UPDATE users SET availability_state = 'out_of_office', availability_until = date('now', '+5 days'),
  availability_note = 'Campaign shoot in Zurich. Urgent brand questions to Grace.' WHERE handle = 'hannah.weiss';
UPDATE users SET availability_state = 'busy', availability_note = 'Focus time on the shipment events pipeline.' WHERE handle = 'jordan.kim';
UPDATE users SET availability_state = 'away', availability_until = date('now', '+1 days'),
  availability_note = 'Visiting the Cork partner office.' WHERE handle = 'liam.oconnor';

UPDATE tasks SET labels = '["frontend","performance"]', created_by = 2 WHERE id = 1;
UPDATE tasks SET labels = '["security"]', created_by = 2 WHERE id = 2;
UPDATE tasks SET labels = '["copy","onboarding"]', created_by = 2 WHERE id = 3;
UPDATE tasks SET labels = '["ci"]', created_by = 2 WHERE id = 4;
UPDATE tasks SET labels = '["brand"]', created_by = 14 WHERE id = 14;

INSERT INTO tasks (id, project_id, title, status, assignee_id, due_date, labels, created_by) VALUES
 (19, 1, 'Review carrier API rate limits', 'todo', 2, date('now', '+3 days'), '["api","review"]', 5),
 (20, 1, 'Sign off the staged rollout plan', 'in_progress', 2, date('now', '+5 days'), '["release"]', 2),
 (21, 2, 'Approve the offline sync design', 'review', 2, date('now', '+2 days'), '["design-review","mobile"]', 5),
 (22, 7, 'Pick the final palette for the driver app', 'todo', 1, date('now', '+4 days'), '["brand","mobile"]', 14);

INSERT INTO task_comments (task_id, author_id, body, client, created_at) VALUES
 (19, 5, 'Limits for the partner tier are in the runbook: 600 requests per minute, bursts of 50.', 'web', datetime('now', '-1 days')),
 (19, 2, 'Thanks. I will compare them with what the old mobile app still sends. See https://docs.halcyon-logistics.test/api/limits', 'web', datetime('now', '-20 hours')),
 (21, 5, 'Design doc is linked from the project. Conflict resolution is last-writer-wins per field.', 'mobile', datetime('now', '-2 days')),
 (3, 6, 'Copy deck v2 is in the Onboarding folder.', 'web', datetime('now', '-3 days'));

INSERT INTO project_updates (project_id, author_id, status, body_html, created_at) VALUES
 (1, 2, 'on_track', '<p><strong>Week 47:</strong> load board virtualisation merged; document upload in review. Staged rollout still planned for 10% of carriers.</p>', datetime('now', '-2 days')),
 (1, 5, 'at_risk', '<p>Tracking map clustering slips a week: the tile provider changed its quota. Mitigation in the runbook.</p>', datetime('now', '-6 days')),
 (2, 5, 'on_track', '<p>Offline sync prototype works on Android; iOS next.</p>', datetime('now', '-3 days'));

INSERT INTO profile_links (user_id, position, link_json) VALUES
 (1, 0, '{"label":"Portfolio","href":"https://alexrivera.example"}'),
 (1, 1, '{"label":"Type scale notes","href":"https://alexrivera.example/type"}'),
 (2, 0, '{"label":"Team runbook","href":"https://docs.halcyon-logistics.test/platform"}');

-- Legacy sync services (SOAP)
INSERT INTO directory_notes (user_id, note, updated_at) VALUES
 (2, 'Office hours Tue and Thu 14:00-15:00 (UK). Planning first, Slack second.', datetime('now', '-9 days')),
 (5, 'Pairing on the events pipeline most mornings; ping before 11:00 CET.', datetime('now', '-4 days')),
 (8, 'Dashboard requests via the analytics board, please.', datetime('now', '-15 days')),
 (14, 'Out of office until Monday. Urgent brand questions: Alex Rivera.', datetime('now', '-1 days'));

INSERT INTO partner_contacts (owner_id, name, company, email, phone, extensions_json, synced_at) VALUES
 (9, 'Ingrid Solberg', 'Nordlys Freight AS', 'ingrid.solberg@nordlys-freight.test', '+47 22 55 01 88', '[{"label":"Account","value":"Enterprise - renewal in March"},{"label":"Preferred contact","value":"E-mail"}]', datetime('now', '-6 days')),
 (9, 'Tomasz Wrona', 'Wisla Carriers', 'tomasz.wrona@wisla-carriers.test', '+48 22 555 0164', '[{"label":"Integration","value":"EDI 214 status feed"}]', datetime('now', '-6 days')),
 (2, 'Amara Okafor', 'CargoTrack Live', 'amara@cargotrack.test', '', '[{"label":"Role","value":"Partner engineer"},{"label":"Escalation","value":"#cargotrack-partners"}]', datetime('now', '-11 days'));

INSERT INTO profile_cards (user_id, headline, pronouns, office, updated_at) VALUES
 (1, 'Design systems and the driver app', '', 'Lisbon office, 2nd floor', datetime('now', '-30 days')),
 (2, 'Carrier platform engineering', '', 'Manchester office, desk 4.12', datetime('now', '-60 days')),
 (3, 'Workspace administration', '', 'Rotterdam HQ, IT corner', datetime('now', '-90 days'));

INSERT INTO calendar_events (id, uid, organizer_id, subject, starts_at, ends_at, location, meeting_url, description_html, binding, created_at) VALUES
 (1, 'nc-cal-7731', 2, 'Carrier platform weekly', '2026-12-08T09:30:00Z', '2026-12-08T10:00:00Z', 'Manchester 4.01', 'https://meet.halcyon-logistics.test/platform-weekly', '<p>Rollout status, incidents, hiring.</p>', '1.1', datetime('now', '-20 days')),
 (2, 'nc-cal-7740', 5, 'Offline sync design review', '2026-12-09T13:00:00Z', '2026-12-09T14:00:00Z', 'Berlin Spree room', 'https://meet.halcyon-logistics.test/offline-sync', '<p>Conflict resolution and the <strong>retry queue</strong>.</p>', '1.1', datetime('now', '-6 days')),
 (3, 'room-panel-118', 3, 'Access review check-in', '2026-12-10T15:00:00Z', '2026-12-10T15:30:00Z', 'Rotterdam HQ, room 2.14', 'https://meet.halcyon-logistics.test/access-review', '<p>Quarterly access review: open items only.</p>', '1.2', datetime('now', '-4 days')),
 (4, 'nc-cal-7752', 1, 'Brand refresh: driver app palette', '2026-12-11T10:00:00Z', '2026-12-11T11:00:00Z', 'Lisbon studio', 'https://meet.halcyon-logistics.test/brand-palette', '<p>Pick the final palette. Bring <em>contrast</em> numbers.</p>', '1.1', datetime('now', '-2 days')),
 (5, 'nc-cal-7760', 9, 'Nordlys Freight renewal prep', '2026-12-14T08:30:00Z', '2026-12-14T09:00:00Z', '', 'https://meet.halcyon-logistics.test/nordlys', '', '1.1', datetime('now', '-1 days'));

INSERT INTO event_attendees (event_id, user_id) VALUES
 (1, 2), (1, 5), (1, 10),
 (2, 2), (2, 5), (2, 6),
 (3, 3), (3, 2),
 (4, 1), (4, 14), (4, 12),
 (5, 9), (5, 7);

INSERT INTO sync_failures (service, operation, username, reason, client_ip, created_at) VALUES
 ('DirectorySync', 'SyncContacts', 'svc-crm-export', 'Unknown account or wrong password', '10.20.4.17', datetime('now', '-3 days')),
 ('CalendarSync', 'PublishEvent', 'room-panel-2.14', 'Unsupported password type', '10.20.9.40', datetime('now', '-2 days')),
 ('DirectorySync', 'GetContact', 'priya.shah@halcyon-logistics.test', 'Unknown account or wrong password', '10.20.4.88', datetime('now', '-20 hours'));

-- GraphQL: kudos and standups
INSERT INTO kudos (from_id, to_id, message, theme, created_at) VALUES
 (2, 5, 'Thanks for untangling the events pipeline before the release!', 'STARS', datetime('now', '-6 days')),
 (6, 12, 'Your driver interviews changed the onboarding plan. Thank you!', 'CONFETTI', datetime('now', '-4 days')),
 (1, 14, 'Great call on the palette contrast checks.', 'PLAIN', datetime('now', '-3 days')),
 (5, 2, 'Thanks for the quick review!', 'CONFETTI', datetime('now', '-2 days')),
 (10, 11, 'Thanks for reproducing the carrier webhook bug so quickly.', 'STARS', datetime('now', '-1 days'));

-- Designed cards come from the HR system's onboarding integration.
INSERT INTO kudos (from_id, to_id, message, theme, card_html, created_at) VALUES
 (3, 14, 'Welcome aboard! Thanks for diving straight into the palette work.', 'CONFETTI', '<h3>Welcome aboard!</h3><p>From everyone in <strong>Operations</strong></p>', datetime('now', '-5 days'));

INSERT INTO standups (author_id, yesterday, today, blockers, notes_html, created_at) VALUES
 (2, 'Reviewed the staged rollout plan with Jordan.', 'Carrier API rate limits; 1:1s.', '', '<p>Rollout stays at <strong>10%</strong> until Friday.</p>', datetime('now', '-2 days')),
 (5, 'Events pipeline: replay tooling.', 'Offline sync design review.', 'Waiting on the tile provider quota.', '', datetime('now', '-2 days')),
 (1, 'Driver app palette options.', 'Contrast checks with Grace.', '', '<p>Options are in the <em>Brand refresh</em> folder.</p>', datetime('now', '-1 days')),
 (10, 'Flaky webhook test quarantined.', 'Root cause for the webhook retries.', '', '', datetime('now', '-20 hours'));

-- Release notes, status page, bookmarks and team handbooks (REST API Very Hard and Insane labs).
INSERT INTO releases (author_id, version, title, notes, created_at) VALUES
 (2, '3.14.0', 'Carrier portal', 'Faster rate-card uploads.', datetime('now', '-12 days')),
 (5, '3.14.1', 'Shipment events', 'Replay tool for stuck events.', datetime('now', '-6 days')),
 (1, '3.15.0', 'Driver app', 'New palette and larger tap targets.', datetime('now', '-2 days'));

INSERT INTO incidents (commander_id, title, component, severity, update_html, status, resolved_at, created_at) VALUES
 (5, 'Delayed shipment events', 'Shipment events', 'major', '<p>Events are processed with a delay of up to <strong>15 minutes</strong>. A fix is rolling out.</p>', 'resolved', datetime('now', '-3 days'), datetime('now', '-4 days')),
 (10, 'Webhook retries for one carrier', 'Public API', 'minor', '<p>Webhook deliveries to one carrier are retried more often than usual.</p>', 'monitoring', NULL, datetime('now', '-8 hours'));

INSERT INTO bookmarks (owner_id, title, url, created_at) VALUES
 (2, 'Carrier portal runbook', 'https://wiki.halcyon-logistics.test/runbooks/carrier-portal', datetime('now', '-20 days')),
 (1, 'Brand refresh board', 'https://whiteboard.halcyon-logistics.test/boards/brand-2026', datetime('now', '-9 days')),
 (5, 'Events dashboard', 'https://grafana.halcyon-logistics.test/d/events', datetime('now', '-3 days'));

INSERT INTO handbook_revisions (team_id, author_id, body_html, published_at, created_at) VALUES
 (1, 1, '<p>Welcome to Product Design. We are {{ team.members }} people working on {{ team.projects }} active projects.</p><p>Design reviews are on Thursdays at 10:00 (Lisbon). Bring work in progress, not finished work.</p>', datetime('now', '-30 days'), datetime('now', '-30 days')),
 (2, 2, '<p>Platform Engineering keeps the carrier portal, the events pipeline and the public API running. On-call swaps go through the rota, never by DM.</p><p>We are {{ team.members }} engineers.</p>', datetime('now', '-40 days'), datetime('now', '-40 days'));

-- Partner tickets, report schedules, meetings, contacts and expense claims (SOAP API Very Hard and Insane labs).
INSERT INTO partner_tickets (submitted_by, partner, subject, description, created_at) VALUES
 (9, 'Brightline Freight', 'Proof of delivery missing for 14 shipments', 'Our drivers uploaded the PODs but the portal shows them as missing since Monday.', datetime('now', '-2 days')),
 (9, 'Northway Couriers', 'Rate card upload rejected', 'The December rate card is rejected with "invalid zone" for zone 7.', datetime('now', '-20 hours'));

INSERT INTO partner_replies (ticket_id, submitted_by, author, body, signature_html, created_at) VALUES
 (1, 9, 'Lena Hoff (Brightline Freight)', 'Attached are the tracking numbers. Thanks for looking into it.', 'Lena Hoff · Brightline Freight support · ticket {{ ticket.number }}', datetime('now', '-1 days'));

INSERT INTO report_schedules (owner_id, name, recipients, cron, created_at) VALUES
 (8, 'Weekly carrier SLA', 'ops@halcyon-logistics.test', '0 7 * * 1', datetime('now', '-30 days')),
 (6, 'Monthly support volume', 'support-leads@halcyon-logistics.test', '0 6 1 * *', datetime('now', '-12 days'));

INSERT INTO meetings (organizer_id, title, room, starts_at, agenda_html, created_at) VALUES
 (1, 'Driver app palette review', 'Lisbon studio', datetime('now', '+2 days'), '<p>Final palette and contrast check for the driver app.</p>', datetime('now', '-3 days')),
 (2, 'Carrier portal on-call handover', 'Platform room', datetime('now', '+1 days'), '<p>Open incidents and the rota for next week.</p>', datetime('now', '-1 days'));

INSERT INTO meeting_attendees (meeting_id, user_id) VALUES (1, 1), (1, 2), (1, 12), (2, 2), (2, 1), (2, 5);

INSERT INTO contacts (owner_id, full_name, organisation, email, phone, created_at) VALUES
 (2, 'Lena Hoff', 'Brightline Freight', 'lena.hoff@brightline.test', '+49 40 555 0144', datetime('now', '-40 days')),
 (1, 'Tomás Ruiz', 'Northway Couriers', 'tomas.ruiz@northway.test', '+34 91 555 0102', datetime('now', '-15 days'));

INSERT INTO expense_claims (user_id, merchant, amount_cents, currency, spent_on, category, note, status, submitted_at, created_at) VALUES
 (2, 'Rail Europe', 12850, 'EUR', date('now', '-9 days'), 'Travel', 'Hamburg carrier visit', 'submitted', datetime('now', '-8 days'), datetime('now', '-9 days')),
 (1, 'Lisbon Print Studio', 4200, 'EUR', date('now', '-4 days'), 'Supplies', 'Palette swatches', 'draft', NULL, datetime('now', '-4 days'));

-- Shout-outs, channels, spotlight posts, skills, nominations and drafts (GraphQL API Very Hard and Insane labs).
INSERT INTO shoutouts (author_id, text, created_at) VALUES
 (2, '<b>Huge thanks</b> to the on-call crew!', datetime('now', '-2 days')),
 (6, 'Roadmap review moved to <i>Thursday</i>.', datetime('now', '-1 days'));

INSERT INTO shoutout_imports (owner_id, status, approved_by, created_at) VALUES (4, 'approved', 4, datetime('now', '-20 days'));
INSERT INTO shoutouts (author_id, text, import_id, posted_on, created_at) VALUES
 (11, 'Thanks Ethan for covering the Saturday queue.', 1, '2025-11-08', datetime('now', '-20 days'));

INSERT INTO channels (slug, name, topic, updated_by, updated_at) VALUES
 ('carrier-ops', 'Carrier operations', 'Daily carrier issues. <b>Escalations</b> go to the on-call lead.', 2, datetime('now', '-5 days')),
 ('design-crit', 'Design critique', 'Thursdays 10:00, <i>work in progress</i> welcome.', 1, datetime('now', '-9 days'));

INSERT INTO spotlight_posts (author_id, slug, title, body_json, created_at) VALUES
 (6, 'q4-roadmap', 'Q4 roadmap in one page', '{"html":"<p>The <strong>carrier self-service</strong> launch moves to January.</p>"}', datetime('now', '-6 days')),
 (12, 'research-week', 'Research week', '{"sections":[{"heading":"What we did","html":"<p>Twelve driver interviews in Porto.</p>"},{"heading":"Next","html":"<p>Synthesis on Friday.</p>"}]}', datetime('now', '-3 days'));

INSERT INTO member_skills (user_id, skills_json, updated_at) VALUES
 (2, '[{"name":"Incident command","level":5,"endorsements":[{"from":"jordan.kim","note":"Calm under pressure."}]}]', datetime('now', '-10 days')),
 (12, '[{"name":"Usability testing","level":4,"endorsements":[]}]', datetime('now', '-4 days'));

INSERT INTO nominations (nominator_id, nominee_id, citation, citation_html, status, submitted_at, created_at) VALUES
 (6, 8, 'Mei rebuilt the SLA dashboard in a week.', '<p>Mei rebuilt the <strong>SLA dashboard</strong> in a week.</p>', 'submitted', datetime('now', '-3 days'), datetime('now', '-4 days'));
