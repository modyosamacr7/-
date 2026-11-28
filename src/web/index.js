// index.js — mounts the raze • system dashboard onto the existing Express app.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { cookieMiddleware, attachSession, registerAuthRoutes } from './auth.js';
import { i18nMiddleware } from './i18n.js';
import { registerRoutes, registerDashboardNotFound } from './routes.js';
import { logger } from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function mountDashboard(app, client, { notFound = true } = {}) {
    app.locals.botClient = client;
    app.locals.logger = logger;

    app.use(cookieMiddleware);
    app.use(i18nMiddleware);
    app.use(attachSession);

    app.use('/static', express.static(path.join(__dirname, 'public'), { maxAge: '5m', etag: true }));

    registerAuthRoutes(app, client);
    registerRoutes(app);
    if (notFound) registerDashboardNotFound(app);

    logger.info('raze • system dashboard mounted');
}

// Adds the dashboard's 404 handler; call after the host app's own routes.
export function mountDashboardNotFound(app) {
    registerDashboardNotFound(app);
}
