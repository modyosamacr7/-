// index.js — mounts the raze • system dashboard onto the existing Express app.

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { cookieMiddleware, attachSession, registerAuthRoutes } from './auth.js';
import { i18nMiddleware } from './i18n.js';
import { registerRoutes, registerDashboardNotFound } from './routes.js';
import { registerSite } from './site.js';
import { logger } from '../utils/logger.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function mountDashboard(app, client, { notFound = true } = {}) {
    app.locals.botClient = client;
    app.locals.logger = logger;

    app.use(cookieMiddleware);
    app.use(i18nMiddleware);
    app.use(attachSession);

    // Static assets carry a content-hash query (?v=...), so a versioned URL is
    // immutable while an unversioned one always revalidates.
    app.use(
        '/static',
        express.static(path.join(__dirname, 'public'), {
            etag: true,
            lastModified: true,
            setHeaders(res, _filePath, _stat) {
                const versioned = Boolean(res.req && res.req.query && res.req.query.v);
                res.setHeader('Cache-Control', versioned ? 'public, max-age=31536000, immutable' : 'no-cache');
            },
        }),
    );

    // Pages themselves must never be served from a phone's cache: a stale HTML
    // document would keep pointing at the previous CSS and look like an old site.
    app.use((req, res, next) => {
        if (!req.path.startsWith('/static/')) {
            res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
            res.setHeader('Pragma', 'no-cache');
        }
        next();
    });

    registerAuthRoutes(app, client);
    // Public site first: it owns '/', '/commands', '/faq', '/privacy' and '/terms'.
    registerSite(app);
    registerRoutes(app);
    if (notFound) registerDashboardNotFound(app);

    logger.info('raze • system dashboard mounted');
}

// Adds the dashboard's 404 handler; call after the host app's own routes.
export function mountDashboardNotFound(app) {
    registerDashboardNotFound(app);
}
