// NexaConnect — fictional enterprise collaboration platform.
//
// INTENTIONALLY VULNERABLE TRAINING APPLICATION. It contains deliberate
// cross-site scripting flaws for local security training. Never deploy it on
// a network you do not control or expose it to the internet.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import { config, ROOT_DIR } from './config.js';
import { resetDatabase, q } from './db/index.js';
import { loadSession, loadApiKey, csrfProtect } from './lib/auth.js';
import { labState, clientVariant, setActiveLab } from './lib/labs.js';
import { fmt } from './lib/format.js';
import { icon, BRAND_MARK } from './lib/icons.js';
import { escapeHtml } from './lib/html.js';
import { createControlApp } from './control.js';

import authRoutes from './routes/auth.js';
import dashboardRoutes from './routes/dashboard.js';
import searchRoutes from './routes/search.js';
import projectRoutes from './routes/projects.js';
import teamRoutes from './routes/teams.js';
import discussionRoutes from './routes/discussions.js';
import supportRoutes from './routes/support.js';
import messageRoutes from './routes/messages.js';
import notificationRoutes from './routes/notifications.js';
import fileRoutes from './routes/files.js';
import peopleRoutes from './routes/people.js';
import accountRoutes from './routes/account.js';
import integrationRoutes from './routes/integrations.js';
import reportRoutes from './routes/reports.js';
import adminRoutes from './routes/admin.js';
import goRoutes from './routes/go.js';
import taskRoutes from './routes/tasks.js';
import activityRoutes from './routes/activity.js';
import developerRoutes from './routes/developers.js';
import restApiRoutes from './api/rest.js';
import soapRoutes from './routes/soap.js';
import calendarRoutes from './routes/calendar.js';
import directoryRoutes from './routes/directory.js';
import syncAdminRoutes from './routes/sync-admin.js';
import graphqlRoutes from './routes/graphql.js';
import kudosRoutes from './routes/kudos.js';
import standupRoutes from './routes/standups.js';
import digestAdminRoutes from './routes/digest-admin.js';
import restWorkspaceRoutes from './api/rest-workspace.js';
import releaseRoutes from './routes/releases.js';
import statusRoutes from './routes/status.js';
import bookmarkRoutes from './routes/bookmarks.js';
import importsAdminRoutes from './routes/imports-admin.js';
import viewRoutes from './routes/views.js';
import apiErrorsAdminRoutes from './routes/api-errors-admin.js';
import handbookRoutes from './routes/handbook.js';
import restMeetingRoutes from './api/rest-meetings.js';
import partnerTicketRoutes from './routes/partner-tickets.js';
import reportScheduleRoutes from './routes/report-schedules.js';
import meetingRoutes from './routes/meetings.js';
import contactRoutes from './routes/contacts.js';
import expenseRoutes from './routes/expenses.js';
import shoutoutRoutes from './routes/shoutouts.js';
import channelRoutes from './routes/channels.js';
import spotlightRoutes from './routes/spotlight.js';
import peopleExportRoutes from './routes/people-export.js';
import recognitionRoutes from './routes/recognition.js';
import clientErrorRoutes from './routes/client-errors.js';
import draftRoutes from './routes/drafts.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('view engine', 'ejs');
  app.set('views', path.join(ROOT_DIR, 'src', 'views'));
  app.set('trust proxy', 'loopback, uniquelocal');

  app.use((req, res, next) => {
    res.set({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'same-origin',
      'X-Frame-Options': 'SAMEORIGIN',
      'X-Training-Environment': 'intentionally-vulnerable; local-use-only'
    });
    next();
  });

  app.use('/static', express.static(path.join(ROOT_DIR, 'src', 'public'), { maxAge: '1h' }));

  // Client bundles: the variant matching the active lab is served under a
  // stable URL so page source never reveals which lab is running.
  app.get('/assets/:name', (req, res, next) => {
    const name = req.params.name;
    if (!/^[a-z-]+\.js$/.test(name)) return next();
    const file = path.join(config.distDir, 'assets', clientVariant(), name);
    if (!fs.existsSync(file)) return next();
    res.set('Cache-Control', 'no-store');
    res.type('application/javascript');
    return res.sendFile(file);
  });

  app.use(express.urlencoded({ extended: false, limit: '200kb' }));
  // The raw body is kept for the API's request checks (lib/edge-rules.js).
  app.use(express.json({ limit: '200kb', verify: (req, res, buf) => { req.rawBody = buf; } }));
  app.use(cookieParser());
  app.use(loadSession);
  app.use(loadApiKey);
  app.use(csrfProtect);

  app.use((req, res, next) => {
    const state = labState();
    res.locals.fmt = fmt;
    res.locals.icon = icon;
    res.locals.brandMark = BRAND_MARK;
    res.locals.appVersion = config.appVersion;
    res.locals.instanceId = state.instanceId;
    res.locals.asset = (name) => `/assets/${name}?v=${state.instanceId}`;
    res.locals.nav = '';
    res.locals.avatar = (u, cls = '') => {
      const color = /^#[0-9a-f]{6}$/i.test(u?.avatar_color || '') ? u.avatar_color : '#64748b';
      return `<span class="avatar ${cls}" style="background:${color}" title="${escapeHtml(u?.full_name || '')}">${escapeHtml(fmt.initials(u?.full_name))}</span>`;
    };
    res.locals.navCounts = { notifications: 0, messages: 0 };
    if (req.user) {
      res.locals.navCounts.notifications = q.one('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL', req.user.id).n;
      res.locals.navCounts.messages = q.one(
        `SELECT COUNT(*) AS n FROM messages m JOIN conversation_members cm ON cm.conversation_id = m.conversation_id
          WHERE cm.user_id = ? AND m.sender_id <> ? AND (cm.last_read_at IS NULL OR m.created_at > cm.last_read_at)`,
        req.user.id, req.user.id
      ).n;
    }
    next();
  });

  for (const router of [authRoutes, dashboardRoutes, searchRoutes, projectRoutes, teamRoutes, discussionRoutes,
    supportRoutes, messageRoutes, notificationRoutes, fileRoutes, peopleRoutes, accountRoutes,
    integrationRoutes, reportRoutes, adminRoutes, goRoutes, taskRoutes, activityRoutes, developerRoutes, restApiRoutes,
    soapRoutes, calendarRoutes, directoryRoutes, syncAdminRoutes, graphqlRoutes, kudosRoutes, standupRoutes, digestAdminRoutes,
    restWorkspaceRoutes, releaseRoutes, statusRoutes, bookmarkRoutes, importsAdminRoutes, viewRoutes, apiErrorsAdminRoutes, handbookRoutes,
    restMeetingRoutes, partnerTicketRoutes, reportScheduleRoutes, meetingRoutes, contactRoutes, expenseRoutes,
    shoutoutRoutes, channelRoutes, spotlightRoutes, peopleExportRoutes, recognitionRoutes, clientErrorRoutes, draftRoutes]) {
    app.use(router);
  }

  app.use((req, res) => {
    if (req.path.startsWith('/api/')) return res.status(404).json({ error: 'Not found' });
    res.status(404);
    if (!req.user) return res.render('errors/public-not-found', { title: 'Page not found' });
    return res.render('errors/not-found', { title: 'Page not found', nav: '' });
  });

  app.use((err, req, res, _next) => {
    const status = err.status || 500;
    if (status >= 500) console.error('[nexaconnect] request failed:', err);
    if (req.path.startsWith('/api/')) return res.status(status).json({ error: status >= 500 ? 'Internal error' : err.message });
    res.status(status);
    if (!req.user) return res.type('text/plain').send(status >= 500 ? 'Something went wrong.' : err.message);
    return res.render('errors/server', { title: 'Something went wrong', nav: '', message: status >= 500 ? '' : err.message });
  });

  return app;
}

function main() {
  resetDatabase();
  if (config.initialLab) setActiveLab(config.initialLab, config.initialProfile);

  const app = createApp();
  app.listen(config.port, config.host, () => {
    console.log(`[nexaconnect] business app listening on http://${config.host}:${config.port}`);
  });
  const control = createControlApp();
  control.listen(config.controlPort, config.controlHost, () => {
    console.log(`[nexaconnect] lab control API listening on http://${config.controlHost}:${config.controlPort}`);
  });
}

main();
