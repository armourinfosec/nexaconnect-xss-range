// NexaConnect page scripts (bundled by scripts/build-client.mjs).
import { purgeStaleClientState, initChrome, initEditors, initTicketForm } from './lib/common.js';
import { initDashboard } from './pages/dashboard.js';
import { initProjects } from './pages/projects.js';
import { initTeam } from './pages/team.js';
import { initDiscussion } from './pages/discussion.js';
import { initFiles } from './pages/files.js';
import { initHelp } from './pages/help.js';
import { initNotifications } from './pages/notifications.js';
import { initReportBuilder, initCustomMetric } from './pages/reports.js';
import { initProfile, initCompose } from './pages/profile.js';

const PAGES = {
  dashboard: initDashboard,
  projects: initProjects,
  team: initTeam,
  discussion: initDiscussion,
  files: initFiles,
  help: initHelp,
  notifications: initNotifications,
  'report-builder': initReportBuilder,
  'report-custom': initCustomMetric,
  profile: initProfile,
  compose: initCompose
};

function start() {
  purgeStaleClientState();
  initChrome();
  initEditors();
  initTicketForm();
  const init = PAGES[document.body.dataset.page];
  if (init) init();
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
else start();
