// render.js — HTML layout helpers for the dashboard (no template engine).

import fs from 'node:fs';
import crypto from 'node:crypto';

export function esc(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

// Inline SVG icons — no emoji-font dependency, identical in every browser.
const SVG_ICONS = {
    discord: '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M20.317 4.37a19.79 19.79 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.865-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.058a.082.082 0 0 0 .031.056 19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.1 13.1 0 0 1-1.872-.892.077.077 0 0 1-.008-.128c.126-.094.252-.192.372-.291a.074.074 0 0 1 .078-.01c3.928 1.793 8.18 1.793 12.061 0a.074.074 0 0 1 .079.009c.12.099.246.198.373.292a.077.077 0 0 1-.007.128 12.3 12.3 0 0 1-1.873.891.077.077 0 0 0-.04.107c.36.698.772 1.363 1.225 1.993a.076.076 0 0 0 .084.029 19.84 19.84 0 0 0 6.002-3.03.077.077 0 0 0 .032-.055c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.029zM8.02 15.331c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2 3 14h7l-1 8 10-12h-7l1-8z"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>',
    ticket: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="M13 5v2"/><path d="M13 17v2"/><path d="M13 11v2"/></svg>',
    chart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 3v18h18"/><path d="m7 14 4-4 4 4 5-5"/></svg>',
    coin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v10"/><path d="M15 9.5c-.6-1-1.7-1.5-3-1.5-1.8 0-3 1-3 2.4 0 3.1 6 1.6 6 4.6 0 1.4-1.2 2.4-3 2.4-1.3 0-2.4-.5-3-1.5"/></svg>',
    gift: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="18" height="4" rx="1"/><path d="M12 8v13"/><path d="M5 12v7a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-7"/><path d="M12 8s-1.5-5-4.5-5C5.3 3 4 4.4 4 6c0 1.2 1 2 2 2h6Z"/><path d="M12 8s1.5-5 4.5-5C18.7 3 20 4.4 20 6c0 1.2-1 2-2 2h-6Z"/></svg>',
    music: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/></svg>',
    cart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="9" cy="20" r="1.5"/><circle cx="18" cy="20" r="1.5"/><path d="M2 3h3l2.6 12.4a2 2 0 0 0 2 1.6h7.9a2 2 0 0 0 2-1.6L21 7H6"/></svg>',
    cup: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17 8h1a3 3 0 0 1 0 6h-1"/><path d="M4 8h13v7a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V8z"/><path d="M7 2v2"/><path d="M11 2v2"/><path d="M15 2v2"/></svg>',
    tool: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a4.5 4.5 0 0 0-6 6L3 18l3 3 5.7-5.7a4.5 4.5 0 0 0 6-6L14 13l-3-3 3.7-3.7z"/></svg>',
    tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.6 13.4 12 22 2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7.5" cy="7.5" r="1.5"/></svg>',
    gear: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 2L11 13"/><path d="M22 2l-7 20-4-9-9-4z"/></svg>',
    mic: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="2" width="6" height="12" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v4"/></svg>',
    palette: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 22a10 10 0 1 1 10-10c0 3-2 4-4 4h-2a2 2 0 0 0-1 3.700c.6.7.3 2.300-3 2.300z"/><circle cx="7.500" cy="11" r="1"/><circle cx="12" cy="7" r="1"/><circle cx="16.500" cy="11" r="1"/></svg>',
    crown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 7l4 4 5-7 5 7 4-4-2 12H5z"/></svg>',
    chev: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 6l6 6-6 6"/></svg>',
    menu: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 6h16M4 12h16M4 18h16"/></svg>',
    close: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    swap: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M7 4L3 8l4 4"/><path d="M3 8h14"/><path d="M17 20l4-4-4-4"/><path d="M21 16H7"/></svg>',
    logout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>',
};

export function icon(name, size = 26) {
    const svg = SVG_ICONS[name] || SVG_ICONS.bolt;
    return `<span class="svg-icon" style="width:${size}px;height:${size}px" aria-hidden="true">${svg}</span>`;
}

export function hasIcon(name) {
    return Object.prototype.hasOwnProperty.call(SVG_ICONS, name);
}

function initials(name) {
    const words = String(name || '?').trim().split(/\s+/);
    return words.slice(0, 2).map((w) => [...w][0]).join('').toUpperCase() || '?';
}

function langUrl(req, target) {
    const url = new URL(req.originalUrl, 'http://x');
    url.searchParams.set('lang', target);
    return url.pathname + url.search;
}

// Cache-busting: a short hash of the static files themselves. Every deploy that
// changes app.css or a page script changes the URL, so phones pick it up at once.
function computeAssetVersion() {
    const parts = [];
    for (const f of ['app.css', 'tabs.js', 'picker.js', 'welcome.js']) {
        try {
            const buf = fs.readFileSync(new URL(`./public/${f}`, import.meta.url));
            parts.push(`${f}:${crypto.createHash('sha1').update(buf).digest('hex').slice(0, 8)}`);
        } catch {
            /* file missing: ignore */
        }
    }
    return crypto.createHash('sha1').update(parts.join('|')).digest('hex').slice(0, 10);
}

export const ASSET_V = computeAssetVersion();
export const assetUrl = (p) => `/static/${p}?v=${ASSET_V}`;

export function layout(req, { title, content, active = '', guild = null, user = null, isAdminUser = false, flush = false, siteNav = null }) {
    const t = req.t;
    // Labels the caller supplies itself (the public site keeps its copy in site.js).
    const F = (ar, en) => (req.locale === 'en' ? en : ar);
    const locale = req.locale;
    const dir = req.dir;
    const other = locale === 'ar' ? 'en' : 'ar';
    const brandHref = user ? '/dashboard' : '/';

    const gid = guild ? guild.id : '';
    const item = (key, path, label, ic, vipBadge = false) =>
        `<a class="nav-item ${active === key ? 'nav-active' : ''}" href="/dashboard/${gid}${path}">${icon(ic, 20)}<span class="nav-label">${esc(label)}</span>${vipBadge ? '<span class="nav-vip">VIP</span>' : ''}<span class="nav-chev">${icon('chev', 16)}</span></a>`;
    const tabsHtml = guild
        ? `<div class="drawer-backdrop" id="drawerBackdrop"></div>
<aside class="drawer" id="drawer" aria-label="menu">
    <div class="drawer-head">
        <a class="switcher" href="/dashboard">${guildIcon(guild, 36)}<span class="switcher-name">${esc(guild.name)}</span>${icon('swap', 18)}</a>
        <button class="drawer-close" id="drawerClose" type="button" aria-label="close">${icon('close', 20)}</button>
    </div>
    <a class="premium-entry ${active === 'vip' ? 'nav-active' : ''}" href="/dashboard/${gid}/vip">${icon('crown', 20)}<span class="nav-label">${esc(t('nav.vip'))}</span><span class="nav-chev">${icon('chev', 16)}</span></a>
    ${item('overview', '', t('nav.overview'), 'home')}
    <div class="nav-group">${esc(t('nav.groupMod'))}</div>
    ${item('settings', '/settings', t('nav.settings'), 'gear')}
    ${item('logs', '/logs', t('nav.logs'), 'chart')}
    ${item('moderation', '/moderation', t('nav.moderation'), 'shield')}
    ${item('tickets', '/tickets', t('nav.tickets'), 'ticket')}
    <div class="nav-group">${esc(t('nav.groupGeneral'))}</div>
    ${item('welcome', '/welcome', t('nav.welcome'), 'gift')}
    ${item('leveling', '/leveling', t('nav.leveling'), 'chart')}
    ${item('economy', '/economy', t('nav.economy'), 'coin')}
    ${item('giveaways', '/giveaways', t('nav.giveaways'), 'cup')}
    ${item('games', '/games', t('nav.games'), 'bolt')}
    ${item('commands', '/commands', t('nav.commands'), 'tool')}
    ${item('rolepanels', '/rolepanels', t('nav.rolepanels'), 'tag')}
    ${item('templates', '/templates', t('nav.templates'), 'tag')}
    ${item('send', '/send', t('nav.send'), 'send')}
    ${item('rooms', '/rooms', t('nav.rooms'), 'mic', true)}
    ${item('tournaments', '/tournaments', t('nav.tournaments'), 'cup')}
    ${item('customize', '/customize', t('nav.customize'), 'palette')}
</aside>`
        : '';
    const menuBtn = guild ? `<button class="menu-btn" id="menuBtn" type="button" aria-label="${esc(t('nav.menu'))}">${icon('menu', 22)}</button>` : '';

    const userBlock = user
        ? `<div class="user-chip">
               <span class="user-avatar">${esc(initials(user.username))}</span>
               <span class="user-name">${esc(user.username)}</span>
               <a class="btn btn-ghost btn-sm btn-logout" href="/logout" title="${esc(t('nav.logout'))}"><span class="logout-text">${esc(t('nav.logout'))}</span>${icon('logout', 18)}</a>
           </div>`
        : `<a class="btn btn-primary btn-sm" href="/login">${esc(t('nav.login'))}</a>`;

    const adminLink = isAdminUser
        ? `<a class="tab topbar-admin ${active === 'admin' ? 'tab-active' : ''}" href="/admin">${esc(t('nav.admin'))}</a>`
        : '';

    const brandLogo = `<img class="brand-mark" src="${assetUrl('logo-avatar.webp')}" alt="raze">`;
    const pillItems = Array.isArray(siteNav)
        ? siteNav
        : guild
          ? [['overview', '', t('nav.overview')], ['tournaments', '/tournaments', t('nav.tournaments')], ['commands', '/commands', t('nav.commands')], ['settings', '/settings', t('nav.settings')]]
          : user
            ? [['servers', '/dashboard', t('nav.servers')], ['vip', '/vip-compare', t('nav.vip')]]
            : [['home', '/', t('nav.home')], ['vip', '/vip-compare', t('nav.vip')]];
    const pillsHtml = `<nav class="nav-pills" aria-label="${esc(t('nav.menu'))}">${pillItems
        .map(([key, path, label]) => `<a class="nav-pill ${active === key ? 'active' : ''}" href="${guild ? `/dashboard/${gid}${path}` : path}">${esc(label)}</a>`)
        .join('')}</nav>`;

    return `<!doctype html>
<html lang="${locale}" dir="${dir}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#07080b">
<title>${esc(title)} — ${esc(t('meta.tagline'))}</title>
<link rel="icon" type="image/png" href="${assetUrl('favicon.png')}">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${assetUrl('app.css')}">
<script src="${assetUrl('tabs.js')}" defer></script>
<script src="${assetUrl('picker.js')}" defer></script>
</head>
<body>
<header class="topbar">
    ${menuBtn}
    <a class="brand" href="${brandHref}">
        ${brandLogo}
        <span class="brand-text"><span class="brand-name">${esc(t('meta.siteName'))}</span><span class="brand-bar"></span></span>
    </a>
    ${pillsHtml}
    <div class="topbar-actions">
        <a class="btn btn-lang" href="${esc(langUrl(req, other))}" hreflang="${other}">${esc(t('lang.switch'))}</a>
        ${adminLink}
        ${userBlock}
    </div>
</header>
${tabsHtml}
<main class="${flush ? 'page page-flush' : 'page'}">
${content}
</main>
<footer class="footer">
<div class="footer-inner">
    <div class="footer-grid">
        <div>
            <div class="footer-brand"><img src="${assetUrl('logo-avatar.webp')}" alt="">${esc(t('meta.siteName'))}</div>
            <p class="footer-note">${esc(t('landing.footerNote'))}</p>
        </div>
        <div class="footer-col">
            <h4>${esc(t('footer.explore'))}</h4>
            <ul>
                <li><a href="/">${esc(t('nav.home'))}</a></li>
                <li><a href="/commands">${esc(F('الأوامر', 'Commands'))}</a></li>
                <li><a href="/faq">${esc(F('الأسئلة الشائعة', 'FAQ'))}</a></li>
                <li><a href="/vip-compare">${esc(t('nav.vip'))}</a></li>
            </ul>
        </div>
        <div class="footer-col">
            <h4>${esc(t('footer.support'))}</h4>
            <ul>
                <li><a href="/dashboard">${esc(t('footer.dashboard'))}</a></li>
                <li><a href="/privacy">${esc(F('الخصوصية', 'Privacy'))}</a></li>
                <li><a href="/terms">${esc(F('الشروط', 'Terms'))}</a></li>
            </ul>
        </div>
    </div>
    <div class="footer-bottom">
        <span>© ${new Date().getFullYear()} ${esc(t('meta.siteName'))} — ${esc(t('footer.rights'))}</span>
        <a class="btn btn-lang" href="${esc(langUrl(req, other))}" hreflang="${other}">${esc(t('lang.switch'))}</a>
    </div>
</div>
</footer>
</body>
</html>`;
}

export function statCard(label, value, hint = '', iconName = '') {
    return `<div class="card stat">
        ${iconName ? tile(iconName) : ''}
        <div class="stat-value">${esc(value)}</div>
        <div class="stat-label">${esc(label)}</div>
        ${hint ? `<div class="stat-hint">${esc(hint)}</div>` : ''}
    </div>`;
}

export function badge(text, kind = '') {
    return `<span class="badge ${kind}">${esc(text)}</span>`;
}

export function notice(text, kind = 'info') {
    return `<div class="notice notice-${kind}">${esc(text)}</div>`;
}

export function formField({ label, hint, input }) {
    return `<label class="field">
        <span class="field-label">${esc(label)}</span>
        ${input}
        ${hint ? `<span class="field-hint">${esc(hint)}</span>` : ''}
    </label>`;
}

export function textInput(name, value = '', attrs = '') {
    return `<input class="input" type="text" name="${esc(name)}" value="${esc(value)}" ${attrs}>`;
}

export function guildIcon(guild, size = 48) {
    if (guild.icon) {
        const url = `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`;
        return `<img class="guild-icon" width="${size}" height="${size}" src="${esc(url)}" alt="">`;
    }
    return `<span class="guild-icon guild-icon-fallback" style="width:${size}px;height:${size}px">${esc((String(guild.name || '?').normalize('NFKC').match(/[A-Za-z0-9\u0600-\u06FF]/) || ['?'])[0])}</span>`;
}

export function formatUptime(seconds) {
    const s = Math.floor(seconds || 0);
    const d = Math.floor(s / 86400);
    const h = Math.floor((s % 86400) / 3600);
    const m = Math.floor((s % 3600) / 60);
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
}

export function formatDate(ts, locale) {
    if (!ts) return '—';
    try {
        return new Intl.DateTimeFormat(locale === 'ar' ? 'ar-EG' : 'en-GB', {
            dateStyle: 'medium',
            timeStyle: 'short',
        }).format(new Date(Number(ts)));
    } catch {
        return new Date(Number(ts)).toISOString();
    }
}

// Channel / role pickers: dropdowns fed from the bot's cached guild data.
// Falls back to a plain ID box when the guild is not cached (bot not in it).
export function channelSelect(name, value, guild, t, { voice = false, multiple = false, categories = false } = {}) {
    const channels = guild?.channels?.cache;
    if (!channels || !channels.size) return textInput(name, value || '', 'inputmode="numeric"');
    const types = categories ? [4] : voice ? [2, 13] : [0, 5];
    const list = [...channels.values()].filter((c) => types.includes(c.type));
    const cats = new Map();
    for (const c of list) {
        const key = c.parentId || '_';
        if (!cats.has(key)) cats.set(key, []);
        cats.get(key).push(c);
    }
    const sel = new Set([].concat(value || []).map(String));
    const opt = (c) => `<option value="${esc(c.id)}" ${sel.has(c.id) ? 'selected' : ''}>${voice || categories ? '' : '#'}${esc(c.name)}</option>`;
    let html = `<select class="input" data-picker="channel" ${multiple ? 'multiple' : ''} data-ph="${esc(t('common.none'))}" name="${esc(name)}">${multiple ? '' : `<option value="">${esc(t('common.none'))}</option>`}`;
    const known = new Set(list.map((c) => c.id));
    for (const [key, items] of [...cats.entries()].sort((a, b) => (channels.get(a[0])?.rawPosition ?? -1) - (channels.get(b[0])?.rawPosition ?? -1))) {
        items.sort((a, b) => a.rawPosition - b.rawPosition);
        const label = key === '_' ? '' : channels.get(key)?.name || '';
        html += label ? `<optgroup label="${esc(label)}">${items.map(opt).join('')}</optgroup>` : items.map(opt).join('');
    }
    for (const v of sel) if (!known.has(v)) html += `<option value="${esc(v)}" selected>${esc(v)}</option>`;
    return html + '</select>';
}

export function roleSelect(name, value, guild, t, { multiple = false, bots = false } = {}) {
    const roles = guild?.roles?.cache;
    if (!roles || !roles.size) return textInput(name, value || '', 'inputmode="numeric"');
    const list = [...roles.values()].filter((r) => r.id !== guild.id && !r.managed).sort((a, b) => b.position - a.position);
    const known = new Set(list.map((r) => r.id));
    const sel = new Set([].concat(value || []).map(String));
    let html = `<select class="input" data-picker="role" ${multiple ? 'multiple' : ''} data-ph="${esc(t('common.none'))}" name="${esc(name)}">${multiple ? '' : `<option value="">${esc(t('common.none'))}</option>`}`;
    html += list.map((r) => `<option value="${esc(r.id)}" data-color="${r.color ? esc(r.hexColor) : ''}" ${sel.has(r.id) ? 'selected' : ''}>${esc(r.name)}</option>`).join('');
    for (const v of sel) if (!known.has(v)) html += `<option value="${esc(v)}" selected>${esc(v)}</option>`;
    return html + '</select>';
}

// ---- landing / section helpers (editorial layout) ----
export function pageHead({ eyebrowText = '', title, sub = '', actions = '' }) {
    return `<div class="page-head">
        <div class="page-head-main">${eyebrowText ? eyebrow(eyebrowText) : ''}<h1 class="page-title">${esc(title)}</h1>${sub ? `<p class="page-sub">${esc(sub)}</p>` : ''}</div>
        ${actions ? `<div class="page-head-actions">${actions}</div>` : ''}
    </div>`;
}

export function eyebrow(text) {
    return `<span class="eyebrow">${esc(text)}</span>`;
}

export function sectionHead(eyebrowText, title, sub = '') {
    return `<div class="section-head">${eyebrowText ? eyebrow(eyebrowText) : ''}<h2 class="sec-title">${esc(title)}</h2>${sub ? `<p class="sec-sub">${esc(sub)}</p>` : ''}</div>`;
}

export function tile(iconName, muted = false) {
    return `<div class="tile ${muted ? 'tile-muted' : ''}">${icon(iconName, 26)}</div>`;
}
