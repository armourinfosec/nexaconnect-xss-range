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
import { initTasks, initTaskDetail } from './pages/tasks.js';
import { initDirectory } from './pages/directory.js';
import { initConsole } from './pages/console.js';
import { initActivity } from './pages/activity.js';
import { initKudos } from './pages/kudos.js';
import { initGraphqlExplorer } from './pages/graphql-explorer.js';
import { initStandups } from './pages/standups.js';
import { initBookmarks } from './pages/bookmarks.js';
import { initViews, initView } from './pages/views.js';
import { initHandbook } from './pages/handbook.js';
import { initIncident } from './pages/incident.js';
import { initMeetings } from './pages/meetings.js';
import { initMeeting } from './pages/meeting.js';
import { initPartnerTicket } from './pages/partner-ticket.js';
import { initApproval } from './pages/approval.js';
import { initShoutouts } from './pages/shoutouts.js';
import { initDraftPreview } from './pages/draft-preview.js';
import { initClientError } from './pages/client-error.js';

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
  compose: initCompose,
  tasks: initTasks,
  directory: initDirectory,
  task: initTaskDetail,
  'api-console': initConsole,
  activity: initActivity,
  kudos: initKudos,
  'graphql-explorer': initGraphqlExplorer,
  standups: initStandups,
  bookmarks: initBookmarks,
  views: initViews,
  view: initView,
  handbook: initHandbook,
  incident: initIncident,
  meetings: initMeetings,
  meeting: initMeeting,
  'partner-ticket': initPartnerTicket,
  'admin-approval': initApproval,
  shoutouts: initShoutouts,
  'draft-preview': initDraftPreview,
  'admin-client-error': initClientError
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
