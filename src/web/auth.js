// auth.js — Discord OAuth2 sign-in and signed-cookie sessions for the dashboard.
// No extra dependencies: uses global fetch (Node 20+) and node:crypto HMAC.

import crypto from 'node:crypto';

const SESSION_COOKIE = 'tb_session';
const STATE_COOKIE = 'tb_oauth_state';
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

function sessionSecret() {
    return process.env.DASHBOARD_SESSION_SECRET || 'titanbot-dev-secret-change-me';
}

function base64url(buf) {
    return Buffer.from(buf).toString('base64url');
}

function sign(payloadB64) {
    return crypto.createHmac('sha256', sessionSecret()).update(payloadB64).digest('base64url');
}

export function createSessionToken(data) {
    const payload = base64url(JSON.stringify({ ...data, exp: Date.now() + SESSION_TTL_MS }));
    return `${payload}.${sign(payload)}`;
}

export function readSessionToken(token) {
    if (!token || typeof token !== 'string') return null;
    const dot = token.lastIndexOf('.');
    if (dot === -1) return null;
    const payload = token.slice(0, dot);
    const sig = token.slice(dot + 1);
    const expected = sign(payload);
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    try {
        const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
        if (!data.exp || data.exp < Date.now()) return null;
        return data;
    } catch {
        return null;
    }
}

export function parseCookies(req) {
    const header = req.headers.cookie || '';
    const out = {};
    for (const part of header.split(';')) {
        const idx = part.indexOf('=');
        if (idx === -1) continue;
        const k = part.slice(0, idx).trim();
        const v = part.slice(idx + 1).trim();
        if (k) out[k] = decodeURIComponent(v);
    }
    return out;
}

export function cookieMiddleware(req, res, next) {
    req.cookies = parseCookies(req);
    next();
}

export function dashboardBaseUrl(req) {
    const configured = process.env.DASHBOARD_BASE_URL?.replace(/\/$/, '');
    if (configured) return configured;
    const proto = req.headers['x-forwarded-proto'] || 'http';
    const host = req.headers['x-forwarded-host'] || req.headers.host;
    return `${proto}://${host}`;
}

export function isOAuthConfigured() {
    return Boolean((process.env.CLIENT_ID || process.env.DASHBOARD_CLIENT_ID) && process.env.DASHBOARD_CLIENT_SECRET);
}

export function getClientId() {
    return process.env.DASHBOARD_CLIENT_ID || process.env.CLIENT_ID;
}

export function isDevBypass() {
    return process.env.DASHBOARD_DEV_BYPASS === '1';
}

const DEV_USER = {
    id: 'dev-admin',
    username: 'Raze Admin',
    avatar: null,
};

export function adminIds() {
    const raw = `${process.env.DASHBOARD_ADMIN_IDS || ''},${process.env.OWNER_IDS || ''}`;
    return new Set(
        raw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
            .map((s) => s.replace(/[^0-9a-zA-Z-]/g, ''))
            .filter(Boolean),
    );
}

export function isAdmin(user) {
    if (!user) return false;
    if (isDevBypass()) return true;
    return adminIds().has(String(user.id));
}

async function discordApi(pathname, accessToken) {
    const res = await fetch(`https://discord.com/api/v10${pathname}`, {
        headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
        const body = await res.text().catch(() => '');
        const err = new Error(`Discord API ${pathname} failed: ${res.status}`);
        err.status = res.status;
        err.body = body;
        throw err;
    }
    return res.json();
}

export function attachSession(req, _res, next) {
    if (isDevBypass()) {
        req.user = DEV_USER;
        req.session = { user: DEV_USER, dev: true };
        return next();
    }
    const session = readSessionToken(req.cookies?.[SESSION_COOKIE]);
    req.session = session;
    req.user = session?.user || null;
    next();
}

export function requireAuth(req, res, next) {
    if (!req.user) {
        return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
    }
    next();
}

export function requireAdmin(req, res, next) {
    if (!req.user) {
        return res.redirect(`/login?next=${encodeURIComponent(req.originalUrl)}`);
    }
    if (!isAdmin(req.user)) {
        return res.status(403).send(render403(req));
    }
    next();
}

function render403(req) {
    return `<!doctype html><html lang="${req.locale || 'ar'}" dir="${req.dir || 'rtl'}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>403</title></head><body style="font-family:sans-serif;background:#0f1220;color:#fff;display:grid;place-items:center;min-height:100vh"><div><h1>403</h1><p>${req.t ? req.t('auth.forbidden') : 'Forbidden'}</p></div></body></html>`;
}

export function userCanManageGuild(guildEntry) {
    if (!guildEntry) return false;
    if (guildEntry.owner) return true;
    try {
        const perms = BigInt(guildEntry.permissions ?? 0);
        const ADMINISTRATOR = 0x8n;
        const MANAGE_GUILD = 0x20n;
        return (perms & ADMINISTRATOR) === ADMINISTRATOR || (perms & MANAGE_GUILD) === MANAGE_GUILD;
    } catch {
        return false;
    }
}

// Fetch the guilds the signed-in user can manage. In dev bypass mode the
// guild list comes from the connected bot client's cache instead.
export async function getManageableGuilds(req, client) {
    if (isDevBypass()) {
        return [...client.guilds.cache.values()].map((g) => ({
            id: g.id,
            name: g.name,
            icon: g.icon ?? null,
            owner: true,
            permissions: '8',
            botPresent: true,
        }));
    }
    const guilds = await discordApi('/users/@me/guilds', req.session.accessToken);
    const botGuildIds = new Set([...client.guilds.cache.keys()]);
    return guilds
        .filter(userCanManageGuild)
        .map((g) => ({ ...g, botPresent: botGuildIds.has(g.id) }));
}

export async function assertGuildAccess(req, client, guildId) {
    if (isDevBypass()) {
        return { ok: true, botPresent: client.guilds.cache.has(guildId) };
    }
    const guilds = await discordApi('/users/@me/guilds', req.session.accessToken);
    const entry = guilds.find((g) => g.id === guildId);
    if (!userCanManageGuild(entry)) {
        return { ok: false };
    }
    return { ok: true, botPresent: client.guilds.cache.has(guildId), entry };
}

export function registerAuthRoutes(app, client) {
    app.get('/login', (req, res) => {
        if (isDevBypass()) return res.redirect('/dashboard');
        if (!isOAuthConfigured()) {
            return res.status(500).send(req.t('auth.oauthMissing'));
        }
        const state = crypto.randomBytes(16).toString('base64url');
        res.cookie(STATE_COOKIE, state, { httpOnly: true, sameSite: 'lax', maxAge: 10 * 60 * 1000 });
        const redirectUri = `${dashboardBaseUrl(req)}/callback`;
        const params = new URLSearchParams({
            client_id: getClientId(),
            response_type: 'code',
            redirect_uri: redirectUri,
            scope: 'identify guilds',
            state,
            prompt: 'consent',
        });
        res.redirect(`https://discord.com/oauth2/authorize?${params.toString()}`);
    });

    app.get('/callback', async (req, res) => {
        try {
            const { code, state } = req.query;
            if (!code || !state || state !== req.cookies?.[STATE_COOKIE]) {
                return res.redirect('/login');
            }
            res.clearCookie(STATE_COOKIE);
            const redirectUri = `${dashboardBaseUrl(req)}/callback`;
            const tokenRes = await fetch('https://discord.com/api/v10/oauth2/token', {
                method: 'POST',
                headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                body: new URLSearchParams({
                    client_id: getClientId(),
                    client_secret: process.env.DASHBOARD_CLIENT_SECRET,
                    grant_type: 'authorization_code',
                    code: String(code),
                    redirect_uri: redirectUri,
                }),
            });
            if (!tokenRes.ok) {
                return res.redirect('/login');
            }
            const token = await tokenRes.json();
            const user = await discordApi('/users/@me', token.access_token);
            const session = createSessionToken({
                user: {
                    id: user.id,
                    username: user.global_name || user.username,
                    avatar: user.avatar,
                },
                accessToken: token.access_token,
            });
            res.cookie(SESSION_COOKIE, session, {
                httpOnly: true,
                sameSite: 'lax',
                secure: dashboardBaseUrl(req).startsWith('https'),
                maxAge: SESSION_TTL_MS,
            });
            const nextUrl = typeof req.query.next === 'string' && req.query.next.startsWith('/') ? req.query.next : '/dashboard';
            res.redirect(nextUrl);
        } catch (error) {
            req.app.locals.logger?.error?.('OAuth callback failed', { error: String(error) });
            res.redirect('/login');
        }
    });

    app.post('/logout', (req, res) => {
        res.clearCookie(SESSION_COOKIE);
        res.redirect('/');
    });

    app.get('/logout', (req, res) => {
        res.clearCookie(SESSION_COOKIE);
        res.redirect('/');
    });
}

export { discordApi };
