// i18n.js — locale loading and translation helpers for the dashboard.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const LOCALES_DIR = path.join(__dirname, 'locales');
const SUPPORTED = ['ar', 'en'];
const DEFAULT_LOCALE = 'ar';

const bundles = {};
for (const locale of SUPPORTED) {
    const file = path.join(LOCALES_DIR, `${locale}.json`);
    bundles[locale] = JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function resolveLocale(req) {
    const q = req.query?.lang;
    if (q && SUPPORTED.includes(q)) return q;
    const cookie = req.cookies?.tb_lang;
    if (cookie && SUPPORTED.includes(cookie)) return cookie;
    return DEFAULT_LOCALE;
}

export function makeT(locale) {
    return function t(key) {
        return bundles[locale]?.[key] ?? bundles[DEFAULT_LOCALE]?.[key] ?? key;
    };
}

export function i18nMiddleware(req, res, next) {
    // ?lang=ar|en switches and persists the choice.
    const q = req.query?.lang;
    if (q && SUPPORTED.includes(q)) {
        res.cookie('tb_lang', q, {
            httpOnly: false,
            sameSite: 'lax',
            maxAge: 365 * 24 * 60 * 60 * 1000,
        });
    }
    const locale = resolveLocale(req);
    req.locale = locale;
    req.dir = locale === 'ar' ? 'rtl' : 'ltr';
    req.t = makeT(locale);
    res.locals.locale = locale;
    res.locals.dir = req.dir;
    res.locals.t = req.t;
    next();
}

export { SUPPORTED, DEFAULT_LOCALE };
