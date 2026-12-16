// routes.js — dashboard pages: landing, server picker, per-guild sections,
// VIP management and the platform admin page.

import express from 'express';
import { getGuildConfig, patchGuildConfig } from '../services/config/guildConfig.js';
import { getWelcomeConfig, saveWelcomeConfig } from '../utils/database.js';
import { getModerationCases } from '../utils/moderation.js';
import { Routes } from 'discord.js';
import { getJoinToCreateConfig, saveJoinToCreateConfig } from '../utils/database.js';
import { getGuildLook, setGuildLook } from '../utils/guildLook.js';
import { loadTournaments, saveTournaments, newId, announcement, toCsv, countryLabel, COUNTRIES } from '../services/tournament.js';
import { registerAdmin } from './admin.js';
import { MESSAGE_TEMPLATES, SERVER_TEMPLATES, getServerTemplate, countTemplate, applyServerTemplate } from '../services/templates.js';
import { loadPanel, savePanel, publishPanel, MAX_TYPES, validEmoji } from '../services/ticketPanel.js';
import { loadPanels, savePanels, newPanelId, publishRolePanel, MAX_BUTTONS, MAX_PANELS } from '../services/rolePanel.js';
import { validEmoji as validEmojiRp } from '../services/ticketPanel.js';
import { loadRemoved, saveRemoved, loadCustom, saveCustom, syncCustom, usageOf, MAX_CUSTOM, NAME_RE } from '../services/commandAdmin.js';
import { registerCommands as registerSlashCommands } from '../handlers/loaders/commandLoader.js';
import { COMMANDS_AR } from '../config/commands/commandLocalizations.js';
import { requireAuth, requireAdmin, assertGuildAccess, getManageableGuilds, isAdmin, getClientId, isDevBypass } from './auth.js';
import { getVipStatus, hasVipAccess, grantVip, revokeVip, FEATURE_MATRIX, GATED_CONFIG_KEYS } from './vip.js';
import { layout, esc, statCard, badge, notice, formField, textInput, channelSelect, roleSelect, guildIcon, formatUptime, formatDate, icon, hasIcon, eyebrow, sectionHead, tile, pageHead, ASSET_V, assetUrl } from './render.js';

// Permissions the bot's commands actually use (grounded in src/commands):
// ManageGuild, ManageChannels, ManageRoles, Kick/Ban/ModerateMembers,
// ManageMessages, ViewAuditLog, ViewChannel, SendMessages, EmbedLinks,
// AttachFiles, ReadMessageHistory, AddReactions, MentionEveryone,
// Connect, Speak, MoveMembers, PrioritySpeaker, ChangeNickname (per-guild identity).
const BOT_PERMISSIONS = [
    0x20n, // ManageGuild
    0x10n, // ManageChannels
    0x10000000n, // ManageRoles
    0x2n, // KickMembers
    0x4n, // BanMembers
    0x10000000000n, // ModerateMembers (timeouts)
    0x2000n, // ManageMessages (purge)
    0x80n, // ViewAuditLog (cases)
    0x400n, // ViewChannel
    0x800n, // SendMessages
    0x4000n, // EmbedLinks
    0x8000n, // AttachFiles
    0x10000n, // ReadMessageHistory
    0x40n, // AddReactions
    0x20000n, // MentionEveryone (giveaways)
    0x100000n, // Connect (music)
    0x200000n, // Speak
    0x100n, // PrioritySpeaker
    0x1000000n, // MoveMembers
    0x4000000n, // ChangeNickname (per-guild bot identity)
].reduce((a, b) => a | b, 0n);

function botInviteUrl(req) {
    const clientId = getClientId();
    const params = new URLSearchParams({
        client_id: String(clientId),
        permissions: BOT_PERMISSIONS.toString(),
        scope: 'bot applications.commands',
    });
    return `https://discord.com/oauth2/authorize?${params.toString()}`;
}

async function loadGuildPage(req, res) {
    const { guildId } = req.params;
    const access = await assertGuildAccess(req, req.app.locals.botClient, guildId);
    if (!access.ok) {
        res.status(403).send(
            layout(req, {
                title: '403',
                content: `<div class="card"><h1 class="page-title">403</h1><p class="page-sub">${esc(req.t('auth.forbidden'))}</p></div>`,
                user: req.user,
                isAdminUser: isAdmin(req.user),
            }),
        );
        return null;
    }
    if (!access.botPresent) {
        res.status(404).send(
            layout(req, {
                title: req.t('auth.botMissing'),
                content: `<div class="card"><h1 class="page-title">${esc(req.t('auth.botMissing'))}</h1>
                    <a class="btn btn-primary" href="${esc(botInviteUrl(req))}" rel="noopener">${esc(req.t('auth.inviteBot'))}</a></div>`,
                user: req.user,
                isAdminUser: isAdmin(req.user),
            }),
        );
        return null;
    }
    const client = req.app.locals.botClient;
    const guild = client.guilds.cache.get(guildId) || { id: guildId, name: access.entry?.name || guildId, icon: access.entry?.icon || null };
    return { client, guild };
}

async function safeList(client, prefix) {
    try {
        if (!client.db || typeof client.db.list !== 'function') return [];
        return await client.db.list(prefix);
    } catch {
        return [];
    }
}

async function safeGet(client, key, fallback = null) {
    try {
        if (!client.db || typeof client.db.get !== 'function') return fallback;
        const value = await client.db.get(key, fallback);
        return value ?? fallback;
    } catch {
        return fallback;
    }
}

// ---------- pages ----------

function landingPage(req, res) {
    const t = req.t;
    const feats = [
        ['shield', t('landing.featModerationT'), t('landing.featModerationD')],
        ['ticket', t('landing.featTicketsT'), t('landing.featTicketsD')],
        ['chart', t('landing.featLevelingT'), t('landing.featLevelingD')],
        ['coin', t('landing.featEconomyT'), t('landing.featEconomyD')],
        ['gift', t('landing.featGiveawaysT'), t('landing.featGiveawaysD')],
        ['music', t('landing.featMusicT'), t('landing.featMusicD')],
    ];
    const bot = req.app.locals.botClient;
    const nGuilds = bot?.guilds?.cache?.size ?? 0;
    const nMembers = bot?.guilds?.cache ? [...bot.guilds.cache.values()].reduce((n, g) => n + (g.memberCount || 0), 0) : 0;
    const nCmds = bot?.commands?.size || 99;
    const stat = (v, l) => `<div class="landing-stat"><div class="landing-stat-v">${esc(v)}</div><div class="landing-stat-l">${esc(l)}</div></div>`;
    const steps = [
        ['1', t('landing.step1T'), t('landing.step1D')],
        ['2', t('landing.step2T'), t('landing.step2D')],
        ['3', t('landing.step3T'), t('landing.step3D')],
    ];
    const ctaHref = req.user ? '/dashboard' : '/login';
    const tourHref = req.user ? '/dashboard' : '/login';
    const faq = [
        [t('landing.faq1Q'), t('landing.faq1A')],
        [t('landing.faq2Q'), t('landing.faq2A')],
        [t('landing.faq3Q'), t('landing.faq3A')],
    ];
    const content = `
    <section class="hero">
        <div class="hero-inner hero-xl">
            ${eyebrow(t('landing.heroEyebrow'))}
            <h1 class="hero-title">${esc(t('landing.heroTitle'))}</h1>
            <p class="hero-sub">${esc(t('landing.heroSubtitle'))}</p>
            <div class="hero-actions">
                <a class="btn btn-primary btn-lg" href="${ctaHref}">${icon('bolt', 18)}<span>${esc(req.user ? t('landing.ctaServers') : t('landing.ctaLogin'))}</span></a>
                <a class="btn btn-lg" href="/vip-compare">${esc(t('landing.vipTeaserCta'))}${icon('chev', 16)}</a>
            </div>
        </div>
    </section>
    <section class="section" style="border-top:none;padding-top:34px">
        <div class="section-inner">
            <div class="landing-stats">
                ${stat(nGuilds, t('landing.statServers'))}${stat(nMembers.toLocaleString('en'), t('landing.statMembers'))}${stat(nCmds + '+', t('landing.statCommands'))}${stat(formatUptime(process.uptime()), t('landing.statUptime'))}
            </div>
        </div>
    </section>
    <section class="section">
        <div class="section-inner">
            ${sectionHead(t('landing.heroEyebrow'), t('landing.stepsTitle'), t('landing.stepsSub'))}
            <div class="grid grid-3">
                ${steps.map(([n, title, body]) => `<div class="card step-card"><div class="step-num">${n}</div><h3>${esc(title)}</h3><p>${esc(body)}</p></div>`).join('')}
            </div>
        </div>
    </section>
    <section class="section">
        <div class="section-inner">
            ${sectionHead(t('landing.featuresEyebrow'), t('landing.featuresTitle'), t('landing.featuresSub'))}
            <div class="grid grid-3">
                ${feats.map(([iconName, title, body]) => `<div class="card feat-card">${tile(iconName)}<h3>${esc(title)}</h3><p>${esc(body)}</p></div>`).join('')}
            </div>
        </div>
    </section>
    <section class="section">
        <div class="section-inner">
            ${sectionHead(t('landing.tournEyebrow'), t('landing.tournTitle'), t('landing.tournSub'))}
            <div class="grid grid-2">
                <div class="card feat-card">
                    ${tile('cup')}
                    ${eyebrow(t('landing.tournCardEyebrow'))}
                    <h3>${esc(t('landing.tournCardT'))}</h3>
                    <p>${esc(t('landing.tournCardD'))}</p>
                    <a class="link-arrow" href="${tourHref}">${esc(t('landing.tournCardCta'))}</a>
                </div>
                <div class="card feat-card">
                    ${tile('ticket', true)}
                    ${eyebrow(t('landing.commCardEyebrow'))}
                    <h3>${esc(t('landing.commCardT'))}</h3>
                    <p>${esc(t('landing.commCardD'))}</p>
                    <a class="link-arrow" href="${esc(botInviteUrl(req))}" rel="noopener">${esc(t('landing.commCardCta'))}</a>
                </div>
            </div>
        </div>
    </section>
    <section class="section">
        <div class="section-inner">
            <div class="cta-bottom">
                ${eyebrow(t('landing.vipTeaserT'))}
                <h2>${esc(t('landing.vipTeaserT'))}</h2>
                <p>${esc(t('landing.vipTeaserD'))}</p>
                <a class="btn btn-primary" href="/vip-compare">${esc(t('landing.vipTeaserCta'))}</a>
            </div>
        </div>
    </section>
    <section class="section">
        <div class="section-inner">
            ${sectionHead(t('landing.faqEyebrow'), t('landing.faqTitle'))}
            <div class="grid" style="gap:10px">
                ${faq.map(([q, a]) => `<details class="card" style="padding:16px 18px"><summary style="cursor:pointer;font-weight:800">${esc(q)}</summary><p class="page-sub" style="margin:10px 0 0">${esc(a)}</p></details>`).join('')}
            </div>
        </div>
    </section>
    <section class="section">
        <div class="section-inner">
            <div class="cta-bottom">
                <h2>${esc(t('landing.ctaBottomT'))}</h2>
                <p>${esc(t('landing.ctaBottomD'))}</p>
                <a class="btn btn-primary btn-lg" href="${ctaHref}">${esc(req.user ? t('landing.ctaServers') : t('landing.ctaLogin'))}</a>
            </div>
        </div>
    </section>`;
    res.send(layout(req, { title: t('meta.tagline'), content, user: req.user, isAdminUser: isAdmin(req.user), flush: true }));
}

function vipComparePage(req, res) {
    const t = req.t;
    const rows = FEATURE_MATRIX.map(
        ({ key, tier }) => `<div class="matrix-row">
            <span class="matrix-name">${esc(t(key))}</span>
            ${tier === 'vip' ? badge(t('common.vip'), 'badge-vip') : badge(t('common.free'), 'badge-free')}
        </div>`,
    ).join('');
    const content = `
        <h1 class="page-title">${esc(t('vip.matrixTitle'))}</h1>
        <p class="page-sub">${esc(t('landing.vipTeaserD'))}</p>
        <div class="card">${rows}</div>
        ${notice(t('vip.upgradeNote'), 'warn')}`;
    res.send(layout(req, { title: t('vip.matrixTitle'), content, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function serversPage(req, res) {
    const t = req.t;
    const client = req.app.locals.botClient;
    let guilds = [];
    try {
        guilds = await getManageableGuilds(req, client);
    } catch {
        guilds = [];
    }
    const rows = guilds
        .map(
            (g) => `<div class="guild-row">
            ${guildIcon(g)}
            <div class="row-grow">
                <div class="row-title">${esc(g.name)}</div>
                <div class="row-sub">${g.botPresent ? '' : esc(t('auth.botMissing'))}</div>
            </div>
            ${
                g.botPresent
                    ? `<a class="btn btn-primary btn-sm" href="/dashboard/${g.id}">${esc(t('servers.manage'))}</a>`
                    : `<a class="btn btn-sm" href="${esc(botInviteUrl(req))}" rel="noopener">${esc(t('auth.inviteBot'))}</a>`
            }
        </div>`,
        )
        .join('');
    const content = `
        <h1 class="page-title">${esc(t('servers.title'))}</h1>
        <p class="page-sub">${esc(t('servers.subtitle'))}</p>
        ${rows || notice(t('servers.empty'))}`;
    res.send(layout(req, { title: t('servers.title'), content, active: 'servers', user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function overviewPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;
    const dbStatus = client.db?.getStatus?.() || { isDegraded: true, connectionType: 'none' };
    const vip = await getVipStatus(client, guild.id);
    const online = typeof client.isReady === 'function' ? client.isReady() : true;
    const ping = client.ws?.ping ?? '—';
    const vipRow = vip.active
        ? badge(t('vip.active'), 'badge-vip')
        : `<a class="btn btn-primary btn-sm" href="/dashboard/${guild.id}/vip">${esc(t('nav.vip'))}</a>`;
    const stats = `
    <div class="grid grid-stats">
        ${statCard(t('overview.botStatus'), online ? t('overview.online') : '—', dbStatus.isDegraded ? t('overview.degraded') : '', 'bolt')}
        ${statCard(t('overview.memberCount'), guild.memberCount ?? '—', '', 'shield')}
        ${statCard(t('common.ping'), ping === '—' ? '—' : `${Math.round(ping)} ${t('common.ms')}`, '', 'chart')}
        ${statCard(t('common.uptime'), formatUptime(process.uptime()), '', 'tool')}
    </div>`;
    const quick = [
        ['/settings', t('nav.settings'), 'gear'],
        ['/logs', t('nav.logs'), 'chart'],
        ['/tournaments', t('nav.tournaments'), 'cup'],
        ['/commands', t('nav.commands'), 'tool'],
        ['/welcome', t('nav.welcome'), 'gift'],
        ['/tickets', t('nav.tickets'), 'ticket'],
    ]
        .map(([path, label, ic]) => `<a class="tile-link" href="/dashboard/${guild.id}${path}">${tile(ic)}<span>${esc(label)}</span></a>`)
        .join('');
    const content = `
        ${pageHead({ eyebrowText: guild.name, title: t('overview.title'), sub: `${t('overview.guildId')}: ${guild.id}`, actions: vipRow })}
        <div class="card dash-hero">
            <div class="guild-row" style="border:0;background:none;padding:0">
                ${guildIcon(guild, 64)}
                <div class="row-grow">
                    <div class="row-title">${esc(guild.name)}</div>
                    <div class="row-sub">${esc(guild.memberCount ?? '—')} ${esc(t('overview.memberCount'))} · ${esc(t('overview.dbMode'))}: ${esc(dbStatus.connectionType || '—')}${dbStatus.isDegraded ? ` — ${esc(t('overview.degraded'))}` : ''}</div>
                </div>
            </div>
        </div>
        <div style="height:14px"></div>
        ${stats}
        <div style="height:18px"></div>
        <h2 class="card-title" style="margin-bottom:10px">${esc(t('overview.quickLinks'))}</h2>
        <div class="tile-grid">${quick}</div>`;
    res.send(layout(req, { title: t('overview.title'), content, active: 'overview', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

export async function getEmbedColor(client, guildId) {
    return (await getGuildLook(client, guildId)).color || '#3b82f6';
}

const LOG_TOGGLES = [
    { key: 'command.use', ar: 'تأكيد بعد كل أمر بينفذ', en: 'Confirmation after every command' },
    { key: 'moderation.*', ar: 'إجراءات الإدارة (حظر، طرد، كتم، تحذير، مسح)', en: 'Moderation actions (ban, kick, mute, warn, purge)' },
    { key: 'member.join', ar: 'دخول عضو', en: 'Member joined' },
    { key: 'member.leave', ar: 'خروج عضو', en: 'Member left' },
    { key: 'member.ban', ar: 'حظر / فك حظر من ديسكورد', en: 'Bans and unbans done in Discord' },
    { key: 'member.roles', ar: 'تغيير رتب عضو', en: 'Member role changes' },
    { key: 'member.namechange', ar: 'تغيير اللقب', en: 'Nickname changes' },
    { key: 'message.delete', ar: 'رسائل اتمسحت', en: 'Deleted messages' },
    { key: 'message.edit', ar: 'رسائل اتعدلت', en: 'Edited messages' },
    { key: 'role.create', ar: 'رتبة جديدة', en: 'Role created' },
    { key: 'role.delete', ar: 'رتبة اتمسحت', en: 'Role deleted' },
    { key: 'channel.create', ar: 'قناة جديدة', en: 'Channel created' },
    { key: 'channel.delete', ar: 'قناة اتمسحت', en: 'Channel deleted' },
    { key: 'member.kick', ar: 'طرد عضو من ديسكورد', en: 'Kicks done in Discord' },
    { key: 'member.timeout', ar: 'تايم أوت لعضو', en: 'Member timeouts' },
    { key: 'message.bulkdelete', ar: 'مسح رسائل بالجملة', en: 'Bulk message deletes' },
    { key: 'channel.update', ar: 'تعديل قناة (اسم، وصف، سلو مود...)', en: 'Channel edits (name, topic, slowmode...)' },
    { key: 'role.update', ar: 'تعديل رتبة (اسم، لون...)', en: 'Role edits (name, color...)' },
    { key: 'permissions.update', ar: 'تغيير الصلاحيات (رتب وقنوات)', en: 'Permission changes (roles and channels)' },
    { key: 'server.update', ar: 'تعديل إعدادات السيرفر', en: 'Server settings changes' },
    { key: 'emoji.*', ar: 'الإيموجي (إضافة، حذف، تعديل)', en: 'Emojis (add, remove, rename)' },
    { key: 'sticker.*', ar: 'الستيكرات (إضافة، حذف، تعديل)', en: 'Stickers (add, remove, rename)' },
    { key: 'invite.*', ar: 'الدعوات (إنشاء وحذف)', en: 'Invites (created, deleted)' },
    { key: 'voice.*', ar: 'الرومات الصوتية (دخول، خروج، انتقال)', en: 'Voice (join, leave, move)' },
    { key: 'thread.*', ar: 'الثريدات (إنشاء، حذف، تعديل)', en: 'Threads (create, delete, update)' },
];
function logToggleField(key) { return 'log_' + key.replace(/[^a-z]/gi, '_'); }

async function settingsPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;
    const config = await getGuildConfig(client, guild.id);
    const wc = await getWelcomeConfig(client, guild.id);
    const embedColor = await getEmbedColor(client, guild.id);
    const botLang = (await getGuildLook(client, guild.id)).lang || 'ar';
    const saved = req.query.saved === '1';
    const content = `
        <h1 class="page-title">${esc(t('settings.title'))}</h1>
        ${saved ? notice(t('common.saved'), 'good') : ''}
        <div class="card">
        <form method="post" action="/dashboard/${guild.id}/settings">
            ${formField({ label: t('settings.prefix'), hint: t('settings.prefixHint'), input: textInput('prefix', config.prefix || '!', 'maxlength="5"') })}
            ${formField({ label: t('settings.modRole'), input: roleSelect('modRole', config.modRole || '', guild, t) })}
            ${formField({ label: t('settings.adminRole'), input: roleSelect('adminRole', config.adminRole || '', guild, t) })}
            <h2 class="card-title" style="margin-top:22px">${esc(t('settings.botLang'))}</h2>
            <select class="input" name="botLang"><option value="ar" ${botLang === 'ar' ? 'selected' : ''}>العربية</option><option value="en" ${botLang === 'en' ? 'selected' : ''}>English</option></select>
            <p class="page-sub">${esc(t('settings.botLangHint'))}</p>
            <h2 class="card-title" style="margin-top:22px">${esc(t('settings.embedColor'))}</h2>
            <p class="page-sub">${esc(t('settings.embedColorHint'))}</p>
            <input class="input input-color" type="color" id="defColor" name="embedColor" value="${esc(embedColor)}">
            <div class="embed-preview" id="defPrev" style="--prev:${esc(embedColor)}"><div><div class="ep-title">${esc(t('settings.prevTitle'))}</div><div class="ep-desc">${esc(t('settings.prevDesc'))}</div></div></div>
            <script>document.getElementById('defColor').addEventListener('input',function(e){document.getElementById('defPrev').style.setProperty('--prev',e.target.value)})</script>
            <h2 class="card-title" style="margin-top:22px">${esc(t('settings.autoRole'))}</h2>
            ${formField({ label: t('settings.userRoles'), hint: t('settings.userRolesHint'), input: roleSelect('userRoles', wc.roleIds || [], guild, t, { multiple: true }) })}
            ${formField({ label: t('settings.botRoles'), hint: t('settings.botRolesHint'), input: roleSelect('botRoles', wc.botRoleIds || [], guild, t, { multiple: true }) })}
            <div class="note-box"><strong>${esc(t('settings.importantNote'))}</strong> ${esc(t('settings.roleNote'))}</div>
            <div class="form-actions"><button class="btn btn-primary" type="submit">${esc(t('common.save'))}</button></div>
        </form>
        </div>`;
    res.send(layout(req, { title: t('settings.title'), content, active: 'settings', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function settingsSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const { prefix, modRole, adminRole } = req.body || {};
    try {
        const b = req.body || {};
        const ids = (v) => [].concat(v || []).map(String).filter((id) => guild.roles?.cache?.has(id));
        const color = /^#[0-9a-fA-F]{6}$/.test(String(b.embedColor || '')) ? String(b.embedColor) : '#3b82f6';
        await setGuildLook(client, guild.id, { color, lang: b.botLang === 'en' ? 'en' : 'ar' });
        const wcur = await getWelcomeConfig(client, guild.id);
        await saveWelcomeConfig(client, guild.id, { ...wcur, roleIds: ids(b.userRoles), botRoleIds: ids(b.botRoles) });
        await patchGuildConfig(client, guild.id, {
            prefix: String(prefix || '!').slice(0, 5),
            modRole: modRole || null,
            adminRole: adminRole || null,
        });
        res.redirect(`/dashboard/${guild.id}/settings?saved=1`);
    } catch {
        res.redirect(`/dashboard/${guild.id}/settings?saved=0`);
    }
}


async function logsPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;
    const config = await getGuildConfig(client, guild.id);
    const saved = req.query.saved === '1';
    const content = `
        <h1 class="page-title">${esc(t('logs.title'))}</h1>
        <p class="page-sub">${esc(t('logs.sub'))}</p>
        ${saved ? notice(t('common.saved'), 'good') : ''}
        <div class="card">
        <form method="post" action="/dashboard/${guild.id}/logs">
            ${formField({ label: t('settings.logChannel'), hint: t('logs.channelHint'), input: channelSelect('auditChannel', config.logging?.channels?.audit || '', guild, t) })}
            <h2 class="card-title" style="margin-top:22px">${esc(t('settings.logEvents'))}</h2>
            <p class="page-sub">${esc(t('settings.logEventsHint'))}</p>
            ${LOG_TOGGLES.map((x) => checkField(logToggleField(x.key), x[req.locale === 'en' ? 'en' : 'ar'], config.logging?.enabledEvents?.[x.key] !== false)).join('')}
            <div class="form-actions"><button class="btn btn-primary" type="submit">${esc(t('common.save'))}</button></div>
        </form>
        </div>`;
    res.send(layout(req, { title: t('logs.title'), content, active: 'logs', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function logsSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    try {
        const b = req.body || {};
        const auditChannel = b.auditChannel || null;
        await patchGuildConfig(client, guild.id, {
            logging: {
                channels: { ...((await getGuildConfig(client, guild.id)).logging?.channels || {}), audit: auditChannel },
                enabled: !!auditChannel,
                enabledEvents: Object.fromEntries(LOG_TOGGLES.map((x) => [x.key, !!b[logToggleField(x.key)]])),
            },
        });
        res.redirect(`/dashboard/${guild.id}/logs?saved=1`);
    } catch {
        res.redirect(`/dashboard/${guild.id}/logs?saved=0`);
    }
}

const GAME_KEYS = ['xo', 'rps', 'guess', 'quiz'];

async function gamesPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;
    const config = await getGuildConfig(client, guild.id);
    const saved = req.query.saved === '1';
    const content = `
        <h1 class="page-title">${esc(t('games.title'))}</h1>
        <p class="page-sub">${esc(t('games.sub'))}</p>
        ${saved ? notice(t('common.saved'), 'good') : ''}
        <div class="card">
        <form method="post" action="/dashboard/${guild.id}/games">
            ${GAME_KEYS.map((k) => checkField('game_' + k, t('games.' + k), config.games?.[k] !== false)).join('')}
            <div class="form-actions"><button class="btn btn-primary" type="submit">${esc(t('common.save'))}</button></div>
        </form>
        </div>`;
    res.send(layout(req, { title: t('games.title'), content, active: 'games', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function gamesSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    try {
        const b = req.body || {};
        await patchGuildConfig(client, guild.id, { games: Object.fromEntries(GAME_KEYS.map((k) => [k, !!b['game_' + k]])) });
        res.redirect(`/dashboard/${guild.id}/games?saved=1`);
    } catch {
        res.redirect(`/dashboard/${guild.id}/games?saved=0`);
    }
}


// ---------- role panels (get-roles buttons) ----------

const RP_STYLES = [['blue', 'أزرق', 'Blue'], ['grey', 'رمادي', 'Grey'], ['green', 'أخضر', 'Green'], ['red', 'أحمر', 'Red']];
const rpBase = (guild) => `/dashboard/${guild.id}/rolepanels`;

async function rolePanelsPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const L = (ar, en) => (req.locale === 'en' ? en : ar);
    const panels = await loadPanels(client, guild.id);
    const sv = req.query.saved;
    const msg = sv === 'del' ? notice(L('تم حذف اللوحة.', 'Panel deleted.'), 'good') : '';
    const cards = panels.map((p) => `<div class="card"><h2 class="card-title">${esc(p.title || L('لوحة بدون عنوان', 'Untitled panel'))}</h2>
        <p class="page-sub">${esc(L(`${(p.buttons || []).length} زر`, `${(p.buttons || []).length} buttons`))} ${p.messageId ? '· ' + esc(L('منشورة', 'published')) : '· ' + esc(L('لسه ما اتنشرتش', 'not published yet'))}</p>
        <div class="form-actions"><a class="btn btn-primary btn-sm" href="${rpBase(guild)}/${esc(p.id)}">${esc(L('تعديل', 'Edit'))}</a>
        <form method="post" action="${rpBase(guild)}/${esc(p.id)}/delete" style="display:inline" onsubmit="return confirm('${esc(L('تحذف اللوحة؟', 'Delete this panel?'))}')"><button class="btn btn-sm" type="submit">${esc(L('حذف', 'Delete'))}</button></form></div></div>`).join('');
    const content = `
        <h1 class="page-title">${esc(L('لوحات الرتب', 'Role panels'))}</h1>
        <p class="page-sub">${esc(L('رسالة فيها أزرار، العضو يدوس على الزر ياخد الرتبة، ويدوس تاني تتشال منه. اعمل لوحة، اختار الأزرار والرتب، وانشرها في أي روم.', 'A message with buttons. Members click a button to get the role and click again to remove it. Build a panel, pick buttons and roles, and publish it to any channel.'))}</p>
        ${msg}
        ${cards || `<div class="card"><p class="page-sub">${esc(L('مفيش لوحات لسه.', 'No panels yet.'))}</p></div>`}
        <form method="post" action="${rpBase(guild)}/new"><div class="form-actions"><button class="btn btn-primary" type="submit">${esc(L('+ لوحة جديدة', '+ New panel'))}</button></div></form>`;
    res.send(layout(req, { title: L('لوحات الرتب', 'Role panels'), content, active: 'rolepanels', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function rolePanelNew(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const panels = await loadPanels(client, guild.id);
    if (panels.length >= MAX_PANELS) return res.redirect(rpBase(guild));
    const p = { id: newPanelId(), title: 'CHOOSE YOUR ROLES | اختر أدوارك', description: '', color: '#3b82f6', footer: '', mode: 'multi', perRow: 3, buttons: [], channelId: '' };
    panels.push(p);
    await savePanels(client, guild.id, panels);
    res.redirect(`${rpBase(guild)}/${p.id}`);
}

async function rolePanelEdit(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const L = (ar, en) => (req.locale === 'en' ? en : ar);
    const t = req.t;
    const panels = await loadPanels(client, guild.id);
    const panel = panels.find((p) => p.id === req.params.pid);
    if (!panel) return res.redirect(rpBase(guild));
    const sv = req.query.saved;
    const msgs = { 1: notice(t('common.saved'), 'good'), pub: notice(L('تم نشر اللوحة في الروم.', 'Panel published to the channel.'), 'good'), nochan: notice(L('اختار الروم الأول.', 'Choose a channel first.'), 'bad'), nobtn: notice(L('ضيف زر واحد على الأقل (اسم + رتبة).', 'Add at least one button (label + role).'), 'bad'), noperm: notice(L('البوت مش عنده صلاحية يبعت في الروم ده (Send Messages, Embed Links, Attach Files).', 'The bot cannot post in that channel (needs Send Messages, Embed Links, Attach Files).'), 'bad'), 0: notice(t('send.fail'), 'bad') };
    const btns = panel.buttons || [];
    const rows = [];
    for (let i = 0; i < MAX_BUTTONS; i++) {
        const b = btns[i] || {};
        const filled = !!b.label;
        if (!filled && i > btns.length + 1) continue;
        rows.push(`<details class="tp-type" ${filled ? '' : (i === btns.length ? 'open' : '')}>
            <summary class="tp-sum">${esc(filled ? `${b.emoji || ''} ${b.label}`.trim() : L('زر جديد', 'New button'))}</summary>
            <div class="tp-body">
                <div class="tp-two">
                    ${formField({ label: L('الأيقونة (إيموجي)', 'Icon (emoji)'), input: textInput(`b${i}_emoji`, b.emoji || '', 'maxlength="64" dir="ltr"') })}
                    ${formField({ label: L('اسم الزر', 'Button label'), input: textInput(`b${i}_label`, b.label || '', 'maxlength="80"') })}
                </div>
                ${formField({ label: L('لون الزر', 'Button colour'), input: `<select class="input" name="b${i}_style">${RP_STYLES.map(([k, ar, en]) => `<option value="${k}" ${(b.style || 'blue') === k ? 'selected' : ''}>${esc(L(ar, en))}</option>`).join('')}</select>` })}
                ${formField({ label: L('الرتبة اللي الزر بيديها', 'Role this button gives'), input: roleSelect(`b${i}_role`, b.roleId || '', guild, t) })}
                <p class="muted-inline">${esc(L('سيب الاسم فاضي عشان تمسح الزر.', 'Leave the label empty to remove the button.'))}</p>
            </div>
        </details>`);
    }
    const bannerNow = panel.bannerData || panel.bannerUrl || '';
    const content = `
        <h1 class="page-title">${esc(L('لوحة رتب', 'Role panel'))}</h1>
        <p class="page-sub"><a href="${rpBase(guild)}">← ${esc(L('كل اللوحات', 'All panels'))}</a></p>
        ${msgs[sv] || ''}
        <form method="post" action="${rpBase(guild)}/${esc(panel.id)}" id="rpForm">
        <div class="card">
            ${formField({ label: L('الروم اللي هتتنشر فيه', 'Channel to publish in'), input: channelSelect('channelId', panel.channelId || '', guild, t) })}
            ${formField({ label: t('welcome.embedTitle'), input: textInput('title', panel.title || '', 'maxlength="256"') })}
            ${formField({ label: t('welcome.embedBody'), input: `<textarea class="input" name="description" rows="8" maxlength="3500">${esc(panel.description || '')}</textarea>` })}
            ${formField({ label: t('welcome.embedColor'), input: `<input class="input input-color" type="color" name="color" value="${esc(panel.color || '#3b82f6')}">` })}
            ${formField({ label: L('نص الفوتر (فاضي = اسم السيرفر)', 'Footer text (empty = server name)'), input: textInput('footer', panel.footer || '', 'maxlength="100"') })}
            <div class="field"><span class="field-label">${esc(L('صورة البانر الكبيرة', 'Big banner image'))}</span>
                <img class="tp-banner" id="rpPrev" ${bannerNow ? `src="${esc(bannerNow)}"` : 'hidden'} alt="">
                <input type="file" id="rpFile" accept="image/png,image/jpeg,image/webp,image/gif" class="input">
                <input type="hidden" name="bannerData" id="rpData" value="">
                <label class="tp-chk"><input type="checkbox" name="bannerClear" value="1"> <span>${esc(L('شيل الصورة', 'Remove the image'))}</span></label>
                <span class="muted-inline">${esc(L('الصورة بتتصغر تلقائي.', 'The image is shrunk automatically.'))}</span>
            </div>
            ${formField({ label: L('نظام الاختيار', 'Selection mode'), input: `<select class="input" name="mode"><option value="multi" ${panel.mode !== 'single' ? 'selected' : ''}>${esc(L('اختيار متعدد (ياخد أكتر من رتبة)', 'Multiple (can hold several roles)'))}</option><option value="single" ${panel.mode === 'single' ? 'selected' : ''}>${esc(L('اختيار واحد (رتبة واحدة بس من اللوحة)', 'Single (only one role from this panel)'))}</option></select>` })}
            ${formField({ label: L('عدد الأزرار في الصف', 'Buttons per row'), input: `<select class="input" name="perRow">${[1, 2, 3, 4, 5].map((n) => `<option ${Number(panel.perRow || 3) === n ? 'selected' : ''}>${n}</option>`).join('')}</select>` })}
        </div>
        <div class="card">
            <h2 class="card-title">${esc(L('الأزرار', 'Buttons'))}</h2>
            ${rows.join('')}
            <p class="muted-inline">${esc(L('بعد الحفظ بيظهر خانة زر جديد. أقصى عدد 25.', 'After saving, a new empty button slot appears. Maximum 25.'))}</p>
        </div>
        <div class="form-actions tp-actions">
            <button class="btn btn-primary" type="submit" name="act" value="save">${esc(t('common.save'))}</button>
            <button class="btn" type="submit" name="act" value="publish">${esc(L('حفظ ونشر', 'Save and publish'))}</button>
        </div>
        </form>
        <script>
        (function(){var F=document.getElementById('rpForm'),f=document.getElementById('rpFile');
        f.addEventListener('change',function(){var file=f.files[0];if(!file)return;var img=new Image(),u=URL.createObjectURL(file);
        img.onload=function(){var sc=Math.min(1,1600/Math.max(img.width,img.height)),q=0.85,d='',n=0,type='image/jpeg';
        do{var w=Math.max(1,Math.round(img.width*sc)),h=Math.max(1,Math.round(img.height*sc));var c=document.createElement('canvas');c.width=w;c.height=h;var x=c.getContext('2d');x.fillStyle='#fff';x.fillRect(0,0,w,h);x.drawImage(img,0,0,w,h);d=c.toDataURL(type,q);n++;
        if(d.length>380000){if(q>0.55)q-=0.15;else{sc*=0.8;q=0.8;}}}while(d.length>380000&&n<14);
        document.getElementById('rpData').value=d.length>380000?'':d;var p=document.getElementById('rpPrev');p.src=d;p.hidden=false;URL.revokeObjectURL(u);};img.src=u;});
        F.addEventListener('submit',function(e){var tot=0;Array.prototype.forEach.call(F.elements,function(el){if(el.name&&el.type!=='file'&&el.value)tot+=el.value.length;});
        if(tot>800000){e.preventDefault();alert('الصورة كبيرة. اختار صورة أصغر.\\nThe image is too large. Pick a smaller one.');}});})();
        </script>`;
    res.send(layout(req, { title: L('لوحة رتب', 'Role panel'), content, active: 'rolepanels', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function rolePanelSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const b = req.body || {};
    const base = `${rpBase(guild)}/${req.params.pid}`;
    try {
        const panels = await loadPanels(client, guild.id);
        const panel = panels.find((p) => p.id === req.params.pid);
        if (!panel) return res.redirect(rpBase(guild));
        const buttons = [];
        for (let i = 0; i < MAX_BUTTONS; i++) {
            const label = String(b[`b${i}_label`] || '').trim().slice(0, 80);
            if (!label) continue;
            const roleId = /^\d{5,25}$/.test(String(b[`b${i}_role`] || '')) ? String(b[`b${i}_role`]) : '';
            buttons.push({ label, emoji: validEmojiRp(b[`b${i}_emoji`]), style: ['blue', 'grey', 'green', 'red'].includes(b[`b${i}_style`]) ? b[`b${i}_style`] : 'blue', roleId });
        }
        panel.buttons = buttons;
        panel.channelId = /^\d{5,25}$/.test(String(b.channelId || '')) ? String(b.channelId) : '';
        panel.title = String(b.title || '').slice(0, 256);
        panel.description = String(b.description || '').slice(0, 3500);
        panel.color = /^#[0-9a-fA-F]{6}$/.test(String(b.color || '')) ? String(b.color) : '#3b82f6';
        panel.footer = String(b.footer || '').slice(0, 100);
        panel.mode = b.mode === 'single' ? 'single' : 'multi';
        panel.perRow = Math.min(5, Math.max(1, parseInt(b.perRow, 10) || 3));
        if (b.bannerClear) { panel.bannerData = ''; panel.bannerUrl = ''; }
        else if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(String(b.bannerData || '')) && b.bannerData.length < 900000) panel.bannerData = b.bannerData;
        await savePanels(client, guild.id, panels);
        if (b.act === 'publish') {
            if (!panel.channelId) return res.redirect(`${base}?saved=nochan`);
            if (!buttons.some((x) => x.roleId)) return res.redirect(`${base}?saved=nobtn`);
            const ch = guild.channels?.cache?.get(panel.channelId);
            const me = guild.members?.me;
            if (!ch || (me && !ch.permissionsFor(me)?.has(['ViewChannel', 'SendMessages', 'EmbedLinks', 'AttachFiles']))) return res.redirect(`${base}?saved=noperm`);
            panel.messageId = await publishRolePanel(guild, panel);
            panel.messageChannelId = panel.channelId;
            await savePanels(client, guild.id, panels);
            return res.redirect(`${base}?saved=pub`);
        }
        res.redirect(`${base}?saved=1`);
    } catch (err) {
        req.app.locals.logger?.warn?.('role panel save failed', { error: err?.message });
        res.redirect(`${base}?saved=0`);
    }
}

async function rolePanelDelete(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    try {
        const panels = await loadPanels(client, guild.id);
        const p = panels.find((x) => x.id === req.params.pid);
        if (p?.messageId && p.messageChannelId) {
            const ch = guild.channels?.cache?.get(p.messageChannelId);
            const m = await ch?.messages?.fetch?.(p.messageId).catch(() => null);
            await m?.delete?.().catch(() => {});
        }
        await savePanels(client, guild.id, panels.filter((x) => x.id !== req.params.pid));
    } catch { /* ignore */ }
    res.redirect(`${rpBase(guild)}?saved=del`);
}


// ---------- commands page (toggle / remove / custom commands) ----------

const CAT_AR = { Birthday: 'أعياد الميلاد', Community: 'المجتمع', Core: 'أساسية', Economy: 'الاقتصاد', Fun: 'ترفيه وألعاب', Giveaway: 'الجيف أواي', JoinToCreate: 'الرومات المؤقتة', Leveling: 'المستويات', Logging: 'اللوج', Moderation: 'الإدارة', Music: 'الموسيقى', Reaction_roles: 'رتب بالتفاعل', Search: 'البحث', ServerStats: 'إحصائيات السيرفر', Ticket: 'التذاكر', Tools: 'أدوات', Utility: 'خدمات', Verification: 'التوثيق', Welcome: 'الترحيب' };
const CMD_PROTECTED = new Set(['commands', 'configwizard']);
const cmBase = (guild) => `/dashboard/${guild.id}/commands`;

function commandRows(client, config, L, locale) {
    const dis = config.disabledCommands || {};
    const cats = new Map();
    for (const c of client.commands.values()) {
        if (!c?.data?.toJSON || c.custom) continue;
        const json = c.data.toJSON();
        const cat = c.category || 'Core';
        if (!cats.has(cat)) cats.set(cat, []);
        const ar = COMMANDS_AR[json.name];
        const subs = (json.options || []).filter((o) => o.type === 1);
        cats.get(cat).push({ json, ar, subs, removed: client.removedCommands?.has(json.name) });
    }
    return [...cats.entries()].sort((a, b) => a[0].localeCompare(b[0]));
}

async function commandsPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const L = (ar, en) => (req.locale === 'en' ? en : ar);
    const config = await getGuildConfig(client, guild.id);
    const dis = config.disabledCommands || {};
    const admin = isAdmin(req.user);
    const sv = req.query.saved;
    const msgs = { 1: notice(L('تم الحفظ.', 'Saved.'), 'good'), rem: notice(L('اتشال من ديسكورد. هيختفي من قايمة الأوامر خلال لحظات.', 'Removed from Discord. It disappears from the command list in a moment.'), 'good'), res: notice(L('اترجع ورجع يظهر في ديسكورد.', 'Restored and visible in Discord again.'), 'good'), full: notice(L('وصلت لحد 100 أمر. شيل أمر الأول.', 'Limit of 100 commands reached. Remove one first.'), 'bad'), noadmin: notice(L('الحذف والاسترجاع للأدمن فقط لأنه بيأثر على كل السيرفرات.', 'Remove and restore are admin-only because they affect every server.'), 'bad'), 0: notice(L('حصلت مشكلة.', 'Something went wrong.'), 'bad') };
    const removed = [...(client.removedCommands || [])];
    const cats = commandRows(client, config, L, req.locale).map(([cat, list]) => {
        const items = list.filter((x) => !x.removed).sort((a, b) => a.json.name.localeCompare(b.json.name)).map(({ json, ar, subs }) => {
            const prot = CMD_PROTECTED.has(json.name);
            const desc = (req.locale === 'en' ? json.description : (ar?.[1] || json.description)) || '';
            const nm = req.locale === 'en' ? `/${json.name}` : `/${ar?.[0] || json.name}`;
            const row = (key, name, d, usage, isSub) => `<div class="cm-row ${isSub ? 'cm-sub' : ''}" data-q="${esc((key + ' ' + name + ' ' + d).toLowerCase())}">
                <div class="cm-main"><div class="cm-name">${esc(name)} <span class="cm-use">${esc(usage)}</span></div><div class="cm-desc">${esc(d)}</div></div>
                ${prot ? `<span class="badge">${esc(L('أساسي', 'core'))}</span>` : `<label class="cm-sw"><input type="checkbox" name="on_${esc(key.replace(/ /g, '__'))}" ${dis[key] ? '' : 'checked'}><span></span></label>`}
                ${!isSub && !prot && admin ? `<button class="btn btn-sm cm-rm" type="submit" formaction="${cmBase(guild)}/remove" name="cmd" value="${esc(json.name)}" onclick="return confirm('${esc(L('تشيل الأمر ده من ديسكورد؟ تقدر ترجعه بعدين.', 'Remove this command from Discord? You can restore it later.'))}')">${esc(L('حذف', 'Remove'))}</button>` : ''}
            </div>`;
            const subRows = subs.map((sd) => {
                const sar = COMMANDS_AR[`${json.name}/${sd.name}`];
                return row(`${json.name} ${sd.name}`, `${nm} ${req.locale === 'en' ? sd.name : (sar?.[0] || sd.name)}`, req.locale === 'en' ? sd.description : (sar?.[1] || sd.description), usageOf(json, sd.name), true);
            }).join('');
            return row(json.name, nm, desc, subs.length ? '' : usageOf(json), false) + subRows;
        }).join('');
        const n = list.filter((x) => !x.removed).length;
        return `<details class="card cm-cat" open><summary class="card-title" style="cursor:pointer">${esc(req.locale === 'en' ? cat.replace(/_/g, ' ') : (CAT_AR[cat] || cat))} <span class="muted-inline">(${n})</span></summary>${items}</details>`;
    }).join('');
    const customs = await loadCustom(client, guild.id);
    const total = [...client.commands.values()].filter((c) => !c.custom && !client.removedCommands?.has(c.data?.name)).length;
    const content = `
        <h1 class="page-title">${esc(L('الأوامر', 'Commands'))}</h1>
        <p class="page-sub">${esc(L('كل أوامر البوت مع شرح بسيط. شغل أو اقفل أي أمر للسيرفر ده. زر "حذف" بيشيل الأمر من ديسكورد خالص وتقدر ترجعه.', 'Every bot command with a short explanation. Turn any command on or off for this server. "Remove" takes the command out of Discord and you can restore it.'))}</p>
        ${msgs[sv] || ''}
        <div class="card"><div class="cm-top"><span class="badge">${esc(L(`الأوامر المسجلة: ${total} / 100`, `Registered commands: ${total} / 100`))}</span>
        <a class="btn btn-sm btn-primary" href="${cmBase(guild)}/custom">${esc(L(`أوامري الخاصة (${customs.length})`, `My custom commands (${customs.length})`))}</a></div>
        <input class="input" id="cmSearch" type="search" placeholder="${esc(L('ابحث عن أمر...', 'Search commands...'))}" style="margin-top:12px"></div>
        <style>.cm-row{display:flex;align-items:center;gap:10px;padding:10px 0;border-top:1px solid rgba(255,255,255,.07)}.cm-sub{padding-inline-start:22px;opacity:.9}.cm-main{flex:1;min-width:0}.cm-name{font-weight:700;word-break:break-word}.cm-use{font-weight:400;color:#8b97b5;font-size:12px;direction:ltr;unicode-bidi:plaintext}.cm-desc{color:#a9b4d0;font-size:13px}.cm-top{display:flex;gap:10px;align-items:center;justify-content:space-between;flex-wrap:wrap}.cm-sw{position:relative;width:44px;height:24px;flex:none}.cm-sw input{opacity:0;width:100%;height:100%;position:absolute;margin:0;cursor:pointer;z-index:1}.cm-sw span{position:absolute;inset:0;background:#3a4262;border-radius:12px;transition:.2s}.cm-sw span:before{content:'';position:absolute;top:3px;inset-inline-start:3px;width:18px;height:18px;background:#fff;border-radius:50%;transition:.2s}.cm-sw input:checked+span{background:#3b82f6}.cm-sw input:checked+span:before{inset-inline-start:23px}.cm-rm{flex:none}</style>
        <form method="post" action="${cmBase(guild)}" id="cmForm">
            ${cats}
            <div class="form-actions"><button class="btn btn-primary" type="submit">${esc(t_save(req))}</button></div>
        </form>
        ${removed.length ? `<form method="post" action="${cmBase(guild)}/restore"><div class="card"><h2 class="card-title">${esc(L('أوامر محذوفة (تقدر ترجعها)', 'Removed commands (you can restore them)'))}</h2>
            ${removed.map((n) => `<div class="cm-row"><div class="cm-main"><div class="cm-name">/${esc(n)}</div></div>${admin ? `<button class="btn btn-sm" type="submit" name="cmd" value="${esc(n)}">${esc(L('استرجاع', 'Restore'))}</button>` : ''}</div>`).join('')}</div></form>` : ''}
        <script>(function(){var s=document.getElementById('cmSearch');s.addEventListener('input',function(){var q=s.value.trim().toLowerCase();document.querySelectorAll('.cm-row[data-q]').forEach(function(r){r.style.display=!q||r.dataset.q.indexOf(q)>-1?'':'none';});});})();</script>`;
    res.send(layout(req, { title: L('الأوامر', 'Commands'), content, active: 'commands', guild, user: req.user, isAdminUser: admin }));
}
const t_save = (req) => req.t('common.save');

async function commandsSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    try {
        const b = req.body || {};
        const patch = {};
        for (const c of client.commands.values()) {
            if (!c?.data?.toJSON || c.custom) continue;
            const json = c.data.toJSON();
            if (CMD_PROTECTED.has(json.name)) continue;
            const keys = [json.name, ...(json.options || []).filter((o) => o.type === 1).map((o) => `${json.name} ${o.name}`)];
            for (const k of keys) patch[k] = !b['on_' + k.replace(/ /g, '__')];
        }
        // commands removed from Discord are not on the page: keep their old state
        for (const n of client.removedCommands || []) delete patch[n];
        const old = (await getGuildConfig(client, guild.id)).disabledCommands || {};
        await patchGuildConfig(client, guild.id, { disabledCommands: { ...old, ...patch } });
        res.redirect(`${cmBase(guild)}?saved=1`);
    } catch {
        res.redirect(`${cmBase(guild)}?saved=0`);
    }
}

async function commandsRemove(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    if (!isAdmin(req.user)) return res.redirect(`${cmBase(guild)}?saved=noadmin`);
    try {
        const name = String(req.body?.cmd || '');
        if (!client.commands.has(name) || CMD_PROTECTED.has(name)) return res.redirect(`${cmBase(guild)}?saved=0`);
        const list = await loadRemoved(client);
        await saveRemoved(client, [...list, name]);
        await registerSlashCommands(client, { clientId: client.config.bot.clientId });
        res.redirect(`${cmBase(guild)}?saved=rem`);
    } catch (err) {
        req.app.locals.logger?.warn?.('command remove failed', { error: err?.message });
        res.redirect(`${cmBase(guild)}?saved=0`);
    }
}

async function commandsRestore(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    if (!isAdmin(req.user)) return res.redirect(`${cmBase(guild)}?saved=noadmin`);
    try {
        const name = String(req.body?.cmd || '');
        const list = await loadRemoved(client);
        const registered = [...client.commands.values()].filter((c) => !c.custom && !list.includes(c.data?.name)).length;
        if (registered >= 100) return res.redirect(`${cmBase(guild)}?saved=full`);
        await saveRemoved(client, list.filter((n) => n !== name));
        await registerSlashCommands(client, { clientId: client.config.bot.clientId });
        res.redirect(`${cmBase(guild)}?saved=res`);
    } catch (err) {
        req.app.locals.logger?.warn?.('command restore failed', { error: err?.message });
        res.redirect(`${cmBase(guild)}?saved=0`);
    }
}

async function customCommandsPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;
    const L = (ar, en) => (req.locale === 'en' ? en : ar);
    const list = await loadCustom(client, guild.id);
    const edit = list.find((c) => c.name === String(req.query.edit || '')) || {};
    const sv = req.query.saved;
    const msgs = { 1: notice(L('تم الحفظ. الأمر هيظهر في ديسكورد خلال لحظات.', 'Saved. The command appears in Discord in a moment.'), 'good'), del: notice(L('اتمسح.', 'Deleted.'), 'good'), name: notice(L('الاسم غلط: حروف أو أرقام أو - _ بس، ومينفعش يطابق أمر موجود.', 'Invalid name: letters, numbers, - or _ only, and it cannot match an existing command.'), 'bad'), max: notice(L('وصلت للحد الأقصى (25 أمر).', 'Maximum reached (25 commands).'), 'bad'), 0: notice(L('حصلت مشكلة.', 'Something went wrong.'), 'bad') };
    const cards = list.map((c) => `<div class="cm-row"><div class="cm-main"><div class="cm-name">/${esc(c.name)}</div><div class="cm-desc">${esc(c.description)}</div></div>
        <a class="btn btn-sm" href="${cmBase(guild)}/custom?edit=${encodeURIComponent(c.name)}">${esc(L('تعديل', 'Edit'))}</a>
        <form method="post" action="${cmBase(guild)}/custom/delete" style="margin:0" onsubmit="return confirm('${esc(L('تمسح الأمر؟', 'Delete this command?'))}')"><input type="hidden" name="name" value="${esc(c.name)}"><button class="btn btn-sm" type="submit">${esc(L('حذف', 'Delete'))}</button></form></div>`).join('');
    const content = `
        <h1 class="page-title">${esc(L('أوامري الخاصة', 'My custom commands'))}</h1>
        <p class="page-sub"><a href="${cmBase(guild)}">← ${esc(L('كل الأوامر', 'All commands'))}</a> · ${esc(L('أوامر بتعملها بنفسك: لما حد يكتبها البوت يرد بالنص اللي أنت كاتبه. بتتسجل للسيرفر ده بس ومبتاخدش من حد الـ100 أمر.', 'Commands you make yourself: the bot replies with your text. They are registered for this server only and do not use the 100-command limit.'))}</p>
        ${msgs[sv] || ''}
        ${list.length ? `<div class="card">${cards}</div>` : ''}
        <div class="card"><h2 class="card-title">${esc(edit.name ? L('تعديل أمر', 'Edit command') : L('أمر جديد', 'New command'))}</h2>
        <form method="post" action="${cmBase(guild)}/custom">
            ${formField({ label: L('اسم الأمر (من غير /)', 'Command name (without /)'), hint: L('حروف صغيرة أو عربي أو أرقام أو - _', 'lowercase letters, Arabic, numbers, - or _'), input: textInput('name', edit.name || '', 'maxlength="32" dir="ltr"') })}
            ${formField({ label: L('وصف قصير يظهر في ديسكورد', 'Short description shown in Discord'), input: textInput('description', edit.description || '', 'maxlength="100"') })}
            ${formField({ label: L('رد البوت', 'Bot reply'), hint: L('تقدر تكتب {user} و {server} و {channel}', 'You can use {user}, {server} and {channel}'), input: `<textarea class="input" name="reply" rows="5" maxlength="3500">${esc(edit.reply || '')}</textarea>` })}
            <label class="field" style="display:flex;align-items:center;gap:10px"><input type="checkbox" name="embed" value="1" ${edit.embed ? 'checked' : ''} style="width:22px;height:22px"><span class="field-label" style="margin:0">${esc(L('ارسل الرد كـ Embed', 'Send the reply as an embed'))}</span></label>
            ${formField({ label: L('عنوان الـ Embed (اختياري)', 'Embed title (optional)'), input: textInput('title', edit.title || '', 'maxlength="256"') })}
            ${formField({ label: t('welcome.embedColor'), input: `<input class="input input-color" type="color" name="color" value="${esc(edit.color || '#3b82f6')}">` })}
            <label class="field" style="display:flex;align-items:center;gap:10px"><input type="checkbox" name="private" value="1" ${edit.private ? 'checked' : ''} style="width:22px;height:22px"><span class="field-label" style="margin:0">${esc(L('الرد يظهر لصاحب الأمر بس', 'Reply visible only to the person who used it'))}</span></label>
            ${formField({ label: L('مقصور على رتبة (اختياري)', 'Restrict to a role (optional)'), input: roleSelect('roleId', edit.roleId || '', guild, t) })}
            <div class="form-actions"><button class="btn btn-primary" type="submit">${esc(t('common.save'))}</button></div>
        </form></div>`;
    res.send(layout(req, { title: L('أوامري الخاصة', 'Custom commands'), content, active: 'commands', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function customCommandSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const base = `${cmBase(guild)}/custom`;
    try {
        const b = req.body || {};
        const name = String(b.name || '').trim().toLowerCase().replace(/^\/+/, '');
        const list = await loadCustom(client, guild.id);
        const exists = list.findIndex((c) => c.name === name);
        const builtIn = client.commands.get(name);
        if (!NAME_RE.test(name) || (builtIn && !builtIn.custom) || (client.removedCommands?.has(name))) return res.redirect(`${base}?saved=name`);
        if (exists < 0 && list.length >= MAX_CUSTOM) return res.redirect(`${base}?saved=max`);
        const c = {
            name,
            description: String(b.description || name).trim().slice(0, 100) || name,
            reply: String(b.reply || '').slice(0, 3500),
            embed: !!b.embed,
            title: String(b.title || '').slice(0, 256),
            color: /^#[0-9a-fA-F]{6}$/.test(String(b.color || '')) ? String(b.color) : '#3b82f6',
            private: !!b.private,
            roleId: /^\d{5,25}$/.test(String(b.roleId || '')) ? String(b.roleId) : '',
        };
        if (exists >= 0) list[exists] = c; else list.push(c);
        await saveCustom(client, guild.id, list);
        await syncCustom(client, guild.id);
        res.redirect(`${base}?saved=1`);
    } catch (err) {
        req.app.locals.logger?.warn?.('custom command save failed', { error: err?.message });
        res.redirect(`${base}?saved=0`);
    }
}

async function customCommandDelete(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const base = `${cmBase(guild)}/custom`;
    try {
        const name = String(req.body?.name || '');
        const list = (await loadCustom(client, guild.id)).filter((c) => c.name !== name);
        await saveCustom(client, guild.id, list);
        await syncCustom(client, guild.id);
        res.redirect(`${base}?saved=del`);
    } catch {
        res.redirect(`${base}?saved=0`);
    }
}


// ---------- send a message / embed to a chosen channel ----------

async function sendPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { guild, client } = ctx;
    const sendColor = await getEmbedColor(client, guild.id);
    const t = req.t;
    let stickers = [];
    try { stickers = [...((await guild.stickers?.fetch?.()) || guild.stickers?.cache || new Map()).values()].filter((x) => x.available !== false).slice(0, 60); } catch { stickers = [...(guild.stickers?.cache?.values?.() || [])]; }
    const savedList = await loadSavedEmbeds(client, guild.id);
    const ed = savedList.find((x) => x.id === String(req.query.edit || '')) || {};
    const status = req.query.sent;
    const msg = req.query.saved === '1' ? notice(t('eb.saved'), 'good') : req.query.saved === 'del' ? notice(t('eb.deleted'), 'good') : req.query.saved === 'dup' ? notice(t('eb.duped'), 'good') : req.query.saved === '0' ? notice(t('eb.saveFail'), 'bad') : status === '1' ? notice(t('send.ok'), 'good') : status === '0' ? notice(t('send.fail'), 'bad') : status === 'perm' ? notice(t('send.noPerm'), 'bad') : '';
    const sbase = `/dashboard/${guild.id}/send`;
    const savedHtml = `<div class="card"><h2 class="card-title">${esc(t('eb.listTitle'))}</h2>${savedList.length ? `<div class="eb-list">${savedList.map((x) => `<div class="eb-item"><div class="eb-prev" style="border-inline-start:4px solid ${esc(x.color || '#3b82f6')}">${x.thumb ? `<img src="${esc(x.thumb)}" alt="">` : ''}<div><b>${esc(x.title || x.name || '-')}</b><div class="muted-inline">${esc(String(x.body || x.text || '').slice(0, 90))}</div></div></div><div class="muted-inline">${esc(x.name || '')} · ${esc(String(x.date || '').slice(0, 10))}</div><div class="eb-act"><a class="btn btn-sm btn-primary" href="${sbase}?edit=${esc(x.id)}">${esc(t('eb.open'))}</a><form method="post" action="${sbase}/saved/send" class="eb-send"><input type="hidden" name="id" value="${esc(x.id)}">${channelSelect('channelId', '', guild, t)}<button class="btn btn-sm" type="submit">${esc(t('eb.sendAgain'))}</button></form><form method="post" action="${sbase}/saved/dup"><input type="hidden" name="id" value="${esc(x.id)}"><button class="btn btn-sm btn-ghost" type="submit">${esc(t('eb.dup'))}</button></form><form method="post" action="${sbase}/saved/delete" onsubmit="return confirm('${esc(t('eb.confirmDel'))}')"><input type="hidden" name="id" value="${esc(x.id)}"><button class="btn btn-sm btn-ghost" type="submit">${esc(t('eb.del'))}</button></form></div></div>`).join('')}</div>` : `<p class="muted-inline">${esc(t('eb.empty'))}</p>`}</div>`;
    const content = `
        <h1 class="page-title">${esc(t('send.title'))}</h1>
        <p class="page-sub">${esc(t('send.sub'))}</p>
        ${msg}
        <div class="card">
            <h2 class="card-title">${esc(t('templates.msgTitle'))}</h2>
            <div class="tpl-chips">${MESSAGE_TEMPLATES.map((m) => `<button type="button" class="btn btn-sm btn-ghost" data-tpl="${esc(m.id)}">${esc(m[req.locale === 'en' ? 'en' : 'ar'].name)}</button>`).join('')}</div>
            <script type="application/json" id="tplData">${JSON.stringify(MESSAGE_TEMPLATES.map((m) => ({ id: m.id, color: m.color, t: m[req.locale === 'en' ? 'en' : 'ar'] }))).replace(/</g, '\\u003c')}</script>
        </div>
        <div class="card">
            <h2 class="card-title">${esc(t('send.preview'))}</h2>
            <div class="dc-embed" id="dcEmbed" style="border-inline-start:4px solid ${esc(sendColor)}">
                <div class="dc-main">
                    <div class="dc-title" id="pvTitle"></div>
                    <div class="dc-desc" id="pvBody"></div>
                </div>
                <img class="dc-thumb" id="pvThumb" alt="" hidden>
                <img class="dc-big" id="pvImage" alt="" hidden>
                <div class="dc-foot"><img id="pvFootIcon" alt="" hidden><span id="pvFooter"></span></div>
            </div>
        </div>
        <style>
        .dc-embed{background:#2b2d31;border-radius:8px;padding:12px 14px;max-width:520px;display:grid;grid-template-columns:1fr auto;gap:8px 12px;color:#dbdee1;font-size:14px}
        .dc-main{min-width:0}.dc-title{font-weight:700;color:#fff;font-size:16px;margin-bottom:4px;white-space:pre-wrap;word-break:break-word}
        .dc-desc{white-space:pre-wrap;word-break:break-word}
        .dc-thumb{width:72px;height:72px;object-fit:cover;border-radius:6px;grid-column:2;grid-row:1}
        .dc-big{grid-column:1/-1;width:100%;border-radius:6px;max-height:320px;object-fit:cover}
        .dc-foot{grid-column:1/-1;display:flex;align-items:center;gap:8px;font-size:12px;color:#b5bac1}
        .dc-foot img{width:20px;height:20px;border-radius:50%;object-fit:cover}
        .eb-list{display:grid;gap:12px}.eb-item{border:1px solid rgba(255,255,255,.12);border-radius:12px;padding:12px;display:grid;gap:8px}
        .eb-prev{display:flex;gap:10px;align-items:center;padding:8px 10px;background:rgba(255,255,255,.04);border-radius:8px}.eb-prev img{width:44px;height:44px;border-radius:8px;object-fit:cover}
        .eb-act{display:flex;flex-wrap:wrap;gap:8px;align-items:center}.eb-act form{margin:0;display:flex;gap:6px;align-items:center}.eb-send select{max-width:170px}
        .sd-stickers{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0}
        .sd-st{display:flex;flex-direction:column;align-items:center;gap:4px;width:84px;padding:6px;border:1px solid rgba(255,255,255,.12);border-radius:10px;cursor:pointer;font-size:11px;text-align:center}
        .sd-st img{width:64px;height:64px;object-fit:contain}
        .sd-st:has(input:checked){border-color:#3b82f6;background:rgba(59,130,246,.15)}
        .sd-st input{position:absolute;opacity:0;pointer-events:none}
        </style>
        <div class="card">
            <form method="post" action="/dashboard/${guild.id}/send" id="sendForm">
                ${formField({ label: t('send.channel'), input: channelSelect('channelId', '', guild, t) })}
                ${formField({ label: t('send.text'), input: `<textarea class="input" name="text" rows="4" maxlength="2000">${esc(ed.text || '')}</textarea>` })}
                <h2 class="card-title" style="margin-top:8px">${esc(t('send.embedSection'))} <span class="muted-inline">${esc(t('common.optional'))}</span></h2>
                ${formField({ label: t('welcome.embedTitle'), input: textInput('embedTitle', ed.title || '', 'maxlength="256"') })}
                ${formField({ label: t('welcome.embedBody'), input: `<textarea class="input" name="embedBody" rows="4" maxlength="4000">${esc(ed.body || '')}</textarea>` })}
                ${formField({ label: t('welcome.embedColor'), input: `<input class="input input-color" type="color" name="embedColor" value="${esc(ed.color || sendColor)}">` })}
                <div class="field"><span class="field-label">${esc(t('send.thumbFile'))} <span class="muted-inline">${esc(t('common.optional'))}</span></span>
                    <input type="file" data-pick="embedThumb" accept="image/png,image/jpeg,image/webp,image/gif" class="input">
                    <input type="hidden" name="embedThumb" id="sd_embedThumb" value="${esc(ed.thumb || '')}">
                    <button type="button" class="btn btn-sm btn-ghost" data-clear="embedThumb" hidden style="margin-top:8px">${esc(t('send.imageClear'))}</button>
                    <span class="muted-inline">${esc(t('send.thumbHint'))}</span>
                </div>
                <div class="field"><span class="field-label">${esc(t('send.imageFile'))} <span class="muted-inline">${esc(t('common.optional'))}</span></span>
                    <input type="file" data-pick="embedData" accept="image/png,image/jpeg,image/webp,image/gif" class="input">
                    <input type="hidden" name="embedData" id="sd_embedData" value="${esc(ed.image || '')}">
                    <button type="button" class="btn btn-sm btn-ghost" data-clear="embedData" hidden style="margin-top:8px">${esc(t('send.imageClear'))}</button>
                    <span class="muted-inline">${esc(t('send.imageHint'))}</span>
                </div>
                ${formField({ label: t('send.footerText'), input: textInput('embedFooter', ed.id ? (ed.footer || '') : (guild.name || ''), 'maxlength="200"') })}
                <div class="field"><span class="field-label">${esc(t('send.footerIcon'))} <span class="muted-inline">${esc(t('common.optional'))}</span></span>
                    <input type="file" data-pick="embedFooterIcon" accept="image/png,image/jpeg,image/webp,image/gif" class="input">
                    <input type="hidden" name="embedFooterIcon" id="sd_embedFooterIcon" value="${esc(ed.footerIcon || '')}">
                    <button type="button" class="btn btn-sm btn-ghost" data-clear="embedFooterIcon" hidden style="margin-top:8px">${esc(t('send.imageClear'))}</button>
                    <span class="muted-inline">${esc(t('send.footerIconHint'))}</span>
                </div>
                <div class="field"><span class="field-label">${esc(t('send.stickers'))} <span class="muted-inline">${esc(t('common.optional'))}</span></span>
                    ${stickers.length ? `<div class="sd-stickers">${stickers.map((x) => `<label class="sd-st"><input type="checkbox" name="stickerIds" value="${esc(x.id)}"><img src="${esc(x.url)}" alt="${esc(x.name)}" loading="lazy"><span>${esc(x.name)}</span></label>`).join('')}</div>` : `<span class="muted-inline">${esc(t('send.noStickers'))}</span>`}
                    <span class="muted-inline">${esc(t('send.stickersHint'))}</span>
                </div>
                <input type="hidden" name="eid" value="${esc(ed.id || '')}">
                ${formField({ label: t('eb.name'), input: textInput('saveName', ed.name || '', 'maxlength="60"') })}
                <div class="form-actions"><button class="btn btn-primary" type="submit">${esc(t('send.btn'))}</button> <button class="btn btn-ghost" type="submit" formaction="/dashboard/${guild.id}/send/save">${esc(t('eb.save'))}</button></div>
            </form>
        </div>
        ${savedHtml}
        <script>
        (function(){var d=JSON.parse(document.getElementById('tplData').textContent);document.querySelectorAll('[data-tpl]').forEach(function(b){b.addEventListener('click',function(){
        var m=d.filter(function(x){return x.id===b.dataset.tpl})[0];if(!m)return;var f=document.getElementById('sendForm');
        f.elements.embedTitle.value=m.t.title;f.elements.embedBody.value=m.t.body;f.elements.embedColor.value=m.color;f.elements.embedBody.scrollIntoView({block:'center'});});});})();
        (function(){var F=document.getElementById('sendForm');
        var cfg={embedThumb:{max:256,type:'image/png',budget:90000,prev:'pvThumb'},embedData:{max:1600,type:'image/jpeg',budget:380000,prev:'pvImage'},embedFooterIcon:{max:128,type:'image/png',budget:40000,prev:'pvFootIcon'}};
        function $(i){return document.getElementById(i)}
        function render(){var ti=F.elements.embedTitle.value,bo=F.elements.embedBody.value,ft=F.elements.embedFooter.value;
        $('pvTitle').textContent=ti;$('pvTitle').style.display=ti?'':'none';$('pvBody').textContent=bo;$('pvBody').style.display=bo?'':'none';
        $('pvFooter').textContent=ft;$('dcEmbed').style.borderInlineStartColor=F.elements.embedColor.value;
        $('pvFootIcon').hidden=!F.elements.embedFooterIcon.value;
        Object.keys(cfg).forEach(function(k){var v=F.elements[k].value,e=$(cfg[k].prev);if(v){e.src=v;e.hidden=false;}else{e.hidden=true;}});
        document.querySelectorAll('[data-clear]').forEach(function(c){c.hidden=!F.elements[c.dataset.clear].value;});}
        F.addEventListener('change',function(e){if(e.target.name==='stickerIds'&&F.querySelectorAll('input[name=stickerIds]:checked').length>3){e.target.checked=false;}});
        F.addEventListener('input',render);
        document.querySelectorAll('[data-tpl]').forEach(function(b){b.addEventListener('click',function(){setTimeout(render,0)})});
        document.querySelectorAll('[data-clear]').forEach(function(c){c.addEventListener('click',function(){var k=c.dataset.clear;F.elements[k].value='';F.querySelector('[data-pick='+k+']').value='';render();});});
        document.querySelectorAll('[data-pick]').forEach(function(f){var k=f.dataset.pick,o=cfg[k];f.addEventListener('change',function(){var file=f.files[0];if(!file){F.elements[k].value='';render();return;}
        var img=new Image(),u=URL.createObjectURL(file);img.onerror=function(){F.elements[k].value='';f.value='';render();alert('Unsupported image');};
        img.onload=function(){var sc=Math.min(1,o.max/Math.max(img.width,img.height)),type=o.type,q=0.85,out='',n=0;
        do{var w=Math.max(1,Math.round(img.width*sc)),h=Math.max(1,Math.round(img.height*sc));
        var cv=document.createElement('canvas');cv.width=w;cv.height=h;var x=cv.getContext('2d');
        if(type==='image/jpeg'){x.fillStyle='#fff';x.fillRect(0,0,w,h);}
        x.drawImage(img,0,0,w,h);out=cv.toDataURL(type,q);n++;
        if(out.length>o.budget){if(type==='image/png'){type='image/jpeg';}else if(q>0.55){q-=0.15;}else{sc*=0.8;q=0.8;}}}
        while(out.length>o.budget&&n<14);
        F.elements[k].value=out.length>o.budget?'':out;URL.revokeObjectURL(u);render();};img.src=u;});});
        F.addEventListener('submit',function(e){var tot=0;Array.prototype.forEach.call(F.elements,function(el){if(el.name&&el.type!=='file'&&el.value)tot+=el.value.length;});
        if(tot>800000){e.preventDefault();alert('حجم الصور كبير على السيرفر. شيل صورة أو اختار صورة أصغر.\\nThe images are too large. Remove one or pick smaller images.');}});
        render();})();
        </script>`;
    res.send(layout(req, { title: t('send.title'), content, active: 'send', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

const EMB_KEY = (gid) => `guild:${gid}:savedembeds`;
async function loadSavedEmbeds(client, gid) {
    try { let v = await client.db.get(EMB_KEY(gid), null); if (v && typeof v === 'object' && !Array.isArray(v) && 'value' in v) v = v.value; return Array.isArray(v) ? v : []; } catch { return []; }
}
const embImg = (v, max) => { const m = /^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(String(v || '')); return m && String(v).length <= max ? String(v) : ''; };
function embRecord(b, id, old = {}) {
    const title = String(b.embedTitle || '').slice(0, 256);
    return {
        id, name: String(b.saveName || '').trim().slice(0, 60) || title.slice(0, 60) || 'Embed', date: new Date().toISOString(),
        text: String(b.text || '').slice(0, 2000), title, body: String(b.embedBody || '').slice(0, 4000),
        color: /^#[0-9a-fA-F]{6}$/.test(String(b.embedColor || '')) ? String(b.embedColor) : '#3b82f6',
        footer: String(b.embedFooter || '').slice(0, 200),
        thumb: embImg(b.embedThumb, 120000), image: embImg(b.embedData, 420000), footerIcon: embImg(b.embedFooterIcon, 60000),
        created: old.created || new Date().toISOString(),
    };
}
async function embedSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const base = `/dashboard/${guild.id}/send`;
    try {
        const list = await loadSavedEmbeds(client, guild.id);
        const eid = String(req.body?.eid || '');
        const i = list.findIndex((x) => x.id === eid);
        const id = i >= 0 ? eid : `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
        const rec = embRecord(req.body || {}, id, i >= 0 ? list[i] : {});
        if (i >= 0) list[i] = rec; else { if (list.length >= 40) return res.redirect(`${base}?saved=0`); list.unshift(rec); }
        await client.db.set(EMB_KEY(guild.id), list);
        res.redirect(`${base}?edit=${id}&saved=1`);
    } catch { res.redirect(`${base}?saved=0`); }
}
async function embedDup(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const base = `/dashboard/${guild.id}/send`;
    try {
        const list = await loadSavedEmbeds(client, guild.id);
        const o = list.find((x) => x.id === String(req.body?.id || ''));
        if (!o || list.length >= 40) return res.redirect(`${base}?saved=0`);
        list.unshift({ ...o, id: `e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`, name: `${o.name} (copy)`.slice(0, 60), date: new Date().toISOString() });
        await client.db.set(EMB_KEY(guild.id), list);
        res.redirect(`${base}?saved=dup`);
    } catch { res.redirect(`${base}?saved=0`); }
}
async function embedDelete(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const base = `/dashboard/${guild.id}/send`;
    try {
        const list = (await loadSavedEmbeds(client, guild.id)).filter((x) => x.id !== String(req.body?.id || ''));
        await client.db.set(EMB_KEY(guild.id), list);
        res.redirect(`${base}?saved=del`);
    } catch { res.redirect(`${base}?saved=0`); }
}
async function embedSendSaved(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const list = await loadSavedEmbeds(ctx.client, ctx.guild.id);
    const o = list.find((x) => x.id === String(req.body?.id || ''));
    if (!o) return res.redirect(`/dashboard/${ctx.guild.id}/send?sent=0`);
    return doSend(req, res, ctx, { channelId: req.body.channelId, text: o.text, embedTitle: o.title, embedBody: o.body, embedColor: o.color, embedFooter: o.footer, embedThumb: o.thumb, embedData: o.image, embedFooterIcon: o.footerIcon });
}
async function sendPost(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    return doSend(req, res, ctx, req.body || {});
}
async function doSend(req, res, ctx, b) {
    const { client, guild } = ctx;
    const base = `/dashboard/${guild.id}/send`;
    try {
        const channel = guild.channels?.cache?.get(String(b.channelId || ''));
        if (!channel || ![0, 5].includes(channel.type)) return res.redirect(`${base}?sent=0`);
        const me = guild.members?.me;
        const perms = me ? channel.permissionsFor(me) : null;
        if (perms && !(perms.has('ViewChannel') && perms.has('SendMessages'))) return res.redirect(`${base}?sent=perm`);
        const text = String(b.text || '').slice(0, 2000);
        const title = String(b.embedTitle || '').slice(0, 256);
        const body = String(b.embedBody || '').slice(0, 4000);
        const pickImg = (v, name, kind) => {
            const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(v || ''));
            if (!m || m[2].length > 4000000) return null;
            const ext = m[1] === 'jpeg' ? 'jpg' : 'png';
            return { attachment: Buffer.from(m[2], 'base64'), name: `${name}.${ext}` };
        };
        const fBig = pickImg(b.embedData, 'image');
        const fThumb = pickImg(b.embedThumb, 'thumb');
        const fIcon = pickImg(b.embedFooterIcon, 'footer');
        const footerText = String(b.embedFooter || '').trim().slice(0, 2048);
        if (b.stickerIds) await guild.stickers?.fetch?.().catch(() => {});
        const wantSt = [].concat(b.stickerIds || []).map(String);
        const stickerIds = wantSt.filter((id) => guild.stickers?.cache?.has(id)).slice(0, 3);
        const payload = { allowedMentions: { parse: [] } };
        if (stickerIds.length) payload.stickers = stickerIds;
        payload.files = [fBig, fThumb, fIcon].filter(Boolean);
        if (text) payload.content = text;
        if (title || body || fBig || fThumb) {
            const embed = {};
            if (title) embed.title = title;
            if (body) embed.description = body;
            if (/^#[0-9a-fA-F]{6}$/.test(String(b.embedColor || ''))) embed.color = parseInt(String(b.embedColor).slice(1), 16);
            if (fBig) embed.image = { url: `attachment://${fBig.name}` };
            if (fThumb) embed.thumbnail = { url: `attachment://${fThumb.name}` };
            if (footerText) {
                embed.footer = { text: footerText };
                if (fIcon) embed.footer.icon_url = `attachment://${fIcon.name}`;
                else { const gi = guild.iconURL?.({ extension: 'png', size: 64 }) || client.user?.displayAvatarURL?.({ extension: 'png', size: 64 }); if (gi) embed.footer.icon_url = gi; }
            }
            payload.embeds = [embed];
        }
        if (!payload.content && !payload.embeds && !payload.stickers) return res.redirect(`${base}?sent=0`);
        if (!payload.embeds) delete payload.files;
        await channel.send(payload);
        res.redirect(`${base}?sent=1`);
    } catch (err) {
        req.app.locals.logger?.warn?.('dashboard send failed', { error: err?.message });
        res.redirect(`${base}?sent=0`);
    }
}

async function roomsPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;
    const vipStatus = await getVipStatus(client, guild.id);
    const unlocked = hasVipAccess(req, vipStatus);
    const cfg = await getJoinToCreateConfig(client, guild.id);
    const saved = req.query.saved === '1';
    const voice = [...(guild.channels?.cache?.values() || [])].filter((c) => [2, 13].includes(c.type)).sort((a, b) => a.rawPosition - b.rawPosition);
    const trig = new Set(cfg.triggerChannels || []);
    const form = `<form method="post" action="/dashboard/${guild.id}/rooms">
        ${checkField('enabled', t('rooms.enabled'), !!cfg.enabled)}
        ${formField({ label: t('rooms.triggers'), input: channelSelect('triggers', [...trig], guild, t, { voice: true, multiple: true }) })}
        ${formField({ label: t('rooms.template'), hint: t('rooms.templateHint'), input: textInput('template', cfg.channelNameTemplate || "{username}'s Room") })}
        ${formField({ label: t('rooms.limit'), input: textInput('userLimit', String(cfg.userLimit || 0), 'inputmode="numeric"') })}
        ${formField({ label: t('rooms.bitrate'), input: textInput('bitrate', String(Math.round((cfg.bitrate || 64000) / 1000)), 'inputmode="numeric"') })}
        ${checkField('panelEnabled', t('rooms.panel'), cfg.panelEnabled !== false)}
        <div class="form-actions"><button class="btn btn-primary" type="submit">${esc(t('common.save'))}</button></div>
    </form>`;
    const content = `
        <h1 class="page-title">${esc(t('rooms.title'))}</h1>
        <p class="page-sub">${esc(t('rooms.sub'))}</p>
        ${saved ? notice(t('common.saved'), 'good') : ''}
        <div class="card">${unlocked ? form : notice(t('rooms.vipOnly'), 'warn')}</div>`;
    res.send(layout(req, { title: t('rooms.title'), content, active: 'rooms', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function roomsSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const vipStatus = await getVipStatus(client, guild.id);
    if (!hasVipAccess(req, vipStatus)) return res.redirect(`/dashboard/${guild.id}/rooms`);
    const b = req.body || {};
    const raw = [].concat(b.triggers || []);
    const triggers = raw.filter((id) => guild.channels?.cache?.get(String(id))?.type === 2 || guild.channels?.cache?.get(String(id))?.type === 13).map(String);
    const clampInt = (v, lo, hi, d) => { const n = parseInt(v, 10); return Number.isFinite(n) ? Math.max(lo, Math.min(hi, n)) : d; };
    await saveJoinToCreateConfig(client, guild.id, {
        enabled: b.enabled === 'on',
        triggerChannels: triggers,
        channelNameTemplate: String(b.template || "{username}'s Room").slice(0, 100),
        userLimit: clampInt(b.userLimit, 0, 99, 0),
        bitrate: clampInt(b.bitrate, 8, 384, 64) * 1000,
        panelEnabled: b.panelEnabled === 'on',
    });
    res.redirect(`/dashboard/${guild.id}/rooms?saved=1`);
}

// ---------- tournament registration ----------

// ---------- tournaments: shared helpers ----------
const TOUR_STATUSES = ['upcoming', 'open', 'live', 'finished'];
const tourL = (req, ar, en) => (req.locale === 'en' ? en : ar);
function tourStatusBadge(status, req) {
    const map = {
        upcoming: [tourL(req, 'قادمة', 'Upcoming'), 'badge'],
        open: [tourL(req, 'التسجيل مفتوح', 'Registration open'), 'badge badge-open'],
        live: [tourL(req, 'جارية الآن', 'Live now'), 'badge badge-live'],
        finished: [tourL(req, 'انتهت', 'Finished'), 'badge badge-free'],
    };
    const [label, cls] = map[status] || map.upcoming;
    return `<span class="${cls}">${esc(label)}</span>`;
}
const tourImgKey = (gid, tid) => `guild:${gid}:tourbanner:${tid}`;
async function loadTourBanner(client, gid, tid) {
    try {
        const raw = await client.db.get(tourImgKey(gid, tid), null);
        const v = raw && typeof raw === 'object' && 'value' in raw ? raw.value : raw;
        return typeof v === 'string' ? v : '';
    } catch { return ''; }
}
async function saveTourBanner(client, gid, tid, dataUrl) {
    const v = String(dataUrl || '');
    if (!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v) || v.length > 420000) return false;
    try { await client.db.set(tourImgKey(gid, tid), v); return true; } catch { return false; }
}
const webRegPath = (gid, tid) => `/tournaments/${gid}/${tid}/register`;
// Registration links disappear once a tournament is closed, so the public page
// never offers a button that would only be rejected.
const tourRegHref = (gid, x) => {
    if (!x || !x.open) return '';
    if (x.webReg) return webRegPath(gid, x.id);
    return x.regUrl || (x.messageId && x.announceChannelId ? `https://discord.com/channels/${gid}/${x.announceChannelId}/${x.messageId}` : '');
};
function tourDate(v, locale) {
    if (!v) return '';
    const d = new Date(`${v}T00:00:00Z`);
    if (Number.isNaN(d.getTime())) return String(v);
    try { return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ar-EG', { day: 'numeric', month: 'short', year: 'numeric' }).format(d); } catch { return String(v); }
}
const tourRange = (x, locale) => [tourDate(x.startAt, locale), tourDate(x.endAt, locale)].filter(Boolean).join(' — ');

function tourCard(req, guild, x, base) {
    const banner = x.bannerVer ? `<img class="tour-banner" src="/tournaments/banner/${esc(guild.id)}/${esc(x.id)}?v=${esc(x.bannerVer)}" alt="">` : `<div class="tour-banner tour-banner-empty">${icon('cup', 34)}</div>`;
    const reg = tourRegHref(guild.id, x);
    return `<article class="card tour-card">
        ${banner}
        <div class="tour-body">
            <div class="tour-top">${tourStatusBadge(x.status, req)}${x.game ? `<span class="badge">${esc(x.game)}</span>` : ''}</div>
            <h3 class="tour-title">${esc(x.title)}</h3>
            ${x.description ? `<p class="tour-desc">${esc(String(x.description).slice(0, 150))}</p>` : ''}
            <div class="tour-meta">
                ${tourRange(x, req.locale) ? `<span>${icon('chart', 15)}${esc(tourRange(x, req.locale))}</span>` : ''}
                ${x.prizePool ? `<span>${icon('cup', 15)}${esc(x.prizePool)}</span>` : ''}
            </div>
            <div class="tour-actions">
                <a class="btn btn-sm btn-primary" href="${base}/${esc(guild.id)}/${esc(x.id)}">${esc(tourL(req, 'التفاصيل', 'Details'))}</a>
                ${reg ? `<a class="btn btn-sm" href="${esc(reg)}" rel="noopener">${esc(tourL(req, 'سجّل الآن', 'Register'))}</a>` : ''}
            </div>
        </div>
    </article>`;
}

// ---------- public site: all published tournaments ----------
async function publicTournamentsPage(req, res) {
    const client = req.app.locals.botClient;
    const guilds = client?.guilds?.cache ? [...client.guilds.cache.values()] : [];
    const items = [];
    for (const g of guilds.slice(0, 25)) {
        let list = [];
        try { list = await loadTournaments(client, g.id); } catch { list = []; }
        for (const x of list) if (x.published) items.push({ guild: g, x });
    }
    items.sort((p, q) => String(p.x.startAt || '9999').localeCompare(String(q.x.startAt || '9999')));
    const cards = items.map(({ guild, x }) => tourCard(req, guild, x, '/tournaments')).join('');
    const content = `<section class="hero"><div class="hero-inner">
        ${eyebrow(tourL(req, 'بطولات RAZE', 'RAZE tournaments'))}
        <h1 class="hero-title">${esc(tourL(req, 'بطولات ومجتمع', 'Tournaments & community'))}</h1>
        <p class="hero-sub">${esc(tourL(req, 'تابع بطولات RAZE: المواعيد، المراحل، الجوائز، والتسجيل.', 'Follow RAZE tournaments: dates, stages, prizes and registration.'))}</p>
    </div></section>
    <section class="section" style="border-top:none;padding-top:34px"><div class="section-inner">
        ${cards ? `<div class="grid grid-3">${cards}</div>` : `<div class="card"><p class="page-sub" style="margin:0">${esc(tourL(req, 'مفيش بطولات منشورة دلوقتي. تابعنا قريب.', 'No tournaments published right now. Check back soon.'))}</p></div>`}
    </div></section>`;
    res.send(layout(req, { title: tourL(req, 'البطولات', 'Tournaments'), content, user: req.user, isAdminUser: isAdmin(req.user), flush: true, active: 'tournaments' }));
}

async function publicTournamentDetail(req, res) {
    const client = req.app.locals.botClient;
    const guild = client?.guilds?.cache?.get(String(req.params.gid));
    if (!guild) return res.status(404).send('Not found');
    const list = await loadTournaments(client, guild.id);
    const x = list.find((y) => y.id === req.params.tid);
    if (!x || !x.published) return res.status(404).send('Not found');
    const banner = x.bannerVer ? `<div class="tour-hero-img"><img src="/tournaments/banner/${esc(guild.id)}/${esc(x.id)}?v=${esc(x.bannerVer)}" alt=""></div>` : '';
    const stages = (x.stages || []).map((st, i) => `<li class="stage-row">
        <span class="stage-dot ${st.status === 'done' ? 'done' : st.status === 'live' ? 'live' : ''}"></span>
        <div class="stage-main"><b>${esc(st.name || `${tourL(req, 'مرحلة', 'Stage')} ${i + 1}`)}</b><div class="muted-inline">${esc(tourDate(st.date, req.locale))}</div></div>
        ${tourStatusBadge(st.status === 'done' ? 'finished' : st.status === 'live' ? 'live' : 'upcoming', req)}
    </li>`).join('');
    const prizes = String(x.prizeBreakdown || '').split('\n').map((l) => l.trim()).filter(Boolean);
    const winners = (x.winners || []).filter((w) => w.name).map((w) => `<div class="winner-row"><span class="badge badge-vip">${esc(w.place || '-')}</span><b>${esc(w.name)}</b><span class="muted-inline">${esc(w.note || '')}</span></div>`).join('');
    const reg = tourRegHref(guild.id, x);
    const content = `<section class="hero"><div class="hero-inner">
        ${eyebrow(x.game || tourL(req, 'بطولة', 'Tournament'))}
        <h1 class="hero-title">${esc(x.title)}</h1>
        <div class="tour-meta tour-meta-lg">
            ${tourStatusBadge(x.status, req)}
            ${tourRange(x, req.locale) ? `<span>${icon('chart', 15)}${esc(tourRange(x, req.locale))}</span>` : ''}
            ${x.prizePool ? `<span>${icon('cup', 15)}${esc(x.prizePool)}</span>` : ''}
        </div>
        <div class="hero-actions" style="margin-top:22px">
            ${reg ? `<a class="btn btn-primary btn-lg" href="${esc(reg)}" rel="noopener">${icon('bolt', 18)}<span>${esc(tourL(req, 'سجّل الآن', 'Register now'))}</span></a>` : ''}
            <a class="btn btn-lg" href="/tournaments">${esc(tourL(req, 'كل البطولات', 'All tournaments'))}</a>
        </div>
    </div></section>
    <section class="section" style="border-top:none;padding-top:0"><div class="section-inner">
        ${banner}
        <div class="grid grid-2" style="margin-top:24px">
            <div class="card">
                <h2 class="card-title">${esc(tourL(req, 'عن البطولة', 'About'))}</h2>
                <p style="white-space:pre-wrap;margin:0">${esc(x.description || tourL(req, 'مفيش تفاصيل لسه.', 'No details yet.'))}</p>
            </div>
            <div class="card">
                <h2 class="card-title">${esc(tourL(req, 'الجوائز', 'Prizes'))}</h2>
                ${prizes.length ? `<ul class="plain-list">${prizes.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : `<p class="muted-inline" style="margin:0">${esc(tourL(req, 'هتتعلن قريب.', 'To be announced.'))}</p>`}
                ${winners ? `<h3 class="card-title" style="margin-top:18px">${esc(tourL(req, 'الفايزين', 'Winners'))}</h3><div class="winner-list">${winners}</div>` : ''}
            </div>
        </div>
        ${stages ? `<div class="card" style="margin-top:16px"><h2 class="card-title">${esc(tourL(req, 'المراحل', 'Stages'))}</h2><ul class="stage-list">${stages}</ul></div>` : ''}
        ${x.rules ? `<div class="card" style="margin-top:16px"><h2 class="card-title">${esc(tourL(req, 'القوانين', 'Rules'))}</h2><p style="white-space:pre-wrap;margin:0">${esc(x.rules)}</p></div>` : ''}
        <p class="muted-inline" style="margin-top:18px">${esc(guild.name)}</p>
    </div></section>`;
    res.send(layout(req, { title: x.title, content, user: req.user, isAdminUser: isAdmin(req.user), flush: true, active: 'tournaments' }));
}

// ---------- web registration: entry screenshots ----------
const tourEntryKey = (gid, tid, idx) => `guild:${gid}:entryshot:${tid}:${idx}`;
async function saveEntryShot(client, gid, tid, idx, dataUrl) {
    const v = String(dataUrl || '');
    if (!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(v) || v.length > 320000) return false;
    try { await client.db.set(tourEntryKey(gid, tid, idx), v); return true; } catch { return false; }
}
async function loadEntryShot(client, gid, tid, idx) {
    try {
        const raw = await client.db.get(tourEntryKey(gid, tid, idx), null);
        const v = raw && typeof raw === 'object' && 'value' in raw ? raw.value : raw;
        return typeof v === 'string' ? v : '';
    } catch { return ''; }
}

async function entryShotRoute(req, res) {
    const client = req.app.locals.botClient;
    const data = await loadEntryShot(client, String(req.params.gid), String(req.params.tid), String(req.params.idx));
    const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(data);
    if (!m) return res.status(404).end();
    res.set('Content-Type', `image/${m[1]}`);
    res.set('Cache-Control', 'public, max-age=86400');
    return res.send(Buffer.from(m[2], 'base64'));
}

async function tournamentBannerRoute(req, res) {
    const client = req.app.locals.botClient;
    const data = await loadTourBanner(client, String(req.params.gid), String(req.params.tid));
    const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(data);
    if (!m) return res.status(404).end();
    res.set('Content-Type', `image/${m[1]}`);
    res.set('Cache-Control', 'public, max-age=86400');
    return res.send(Buffer.from(m[2], 'base64'));
}

// ---------- admin: tournaments hub ----------
async function tournamentsPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const list = await loadTournaments(client, guild.id);
    const q = req.query || {};
    const ok = q.ok;
    const msg = ok === '1' ? notice(tourL(req, 'تم الحفظ.', 'Saved.'), 'good')
        : ok === 'del' ? notice(tourL(req, 'اتمسحت.', 'Deleted.'), 'good')
        : ok === 'dup' ? notice(tourL(req, 'اتعملت نسخة.', 'Duplicated.'), 'good')
        : ok === '0' ? notice(tourL(req, 'حصلت مشكلة، جرّب تاني.', 'Something failed, try again.'), 'bad') : '';
    const base = `/dashboard/${guild.id}/tournaments`;
    const cards = list.map((x) => `<article class="card tour-card">
        ${x.bannerVer ? `<img class="tour-banner" src="/tournaments/banner/${esc(guild.id)}/${esc(x.id)}?v=${esc(x.bannerVer)}" alt="">` : `<div class="tour-banner tour-banner-empty">${icon('cup', 32)}</div>`}
        <div class="tour-body">
            <div class="tour-top">${tourStatusBadge(x.status, req)}${x.published ? `<span class="badge badge-good">${esc(tourL(req, 'منشورة', 'Published'))}</span>` : `<span class="badge">${esc(tourL(req, 'مخفية', 'Hidden'))}</span>`}</div>
            <h3 class="tour-title">${esc(x.title)}</h3>
            <div class="tour-meta">
                ${tourRange(x, req.locale) ? `<span>${icon('chart', 15)}${esc(tourRange(x, req.locale))}</span>` : ''}
                <span>${icon('ticket', 15)}${esc(tourL(req, 'تسجيلات', 'Entries'))}: ${x.entries?.length || 0}${x.max ? ' / ' + x.max : ''}</span>
            </div>
            <div class="tour-actions">
                <a class="btn btn-sm btn-primary" href="${base}/${esc(x.id)}">${esc(tourL(req, 'تعديل', 'Edit'))}</a>
                <a class="btn btn-sm" href="/tournaments/${esc(guild.id)}/${esc(x.id)}" target="_blank" rel="noopener">${esc(tourL(req, 'الصفحة', 'Page'))}</a>
                <form method="post" action="${base}/${esc(x.id)}/publish"><button class="btn btn-sm" type="submit">${esc(x.published ? tourL(req, 'إخفاء', 'Unpublish') : tourL(req, 'نشر', 'Publish'))}</button></form>
                <form method="post" action="${base}/${esc(x.id)}/toggle"><button class="btn btn-sm" type="submit">${esc(x.open ? tourL(req, 'اقفل التسجيل', 'Close registration') : tourL(req, 'افتح التسجيل', 'Open registration'))}</button></form>
                <form method="post" action="${base}/${esc(x.id)}/duplicate"><button class="btn btn-sm btn-ghost" type="submit">${esc(tourL(req, 'نسخة', 'Duplicate'))}</button></form>
                <a class="btn btn-sm btn-ghost" href="${base}/${esc(x.id)}.csv">CSV</a>
                <form method="post" action="${base}/${esc(x.id)}/delete" onsubmit="return confirm('${esc(tourL(req, 'متأكد إنك عايز تحذف البطولة؟', 'Delete this tournament?'))}')"><button class="btn btn-sm btn-danger" type="submit">${esc(tourL(req, 'حذف', 'Delete'))}</button></form>
            </div>
            ${x.entries?.length ? `<details style="margin-top:10px"><summary class="muted-inline" style="cursor:pointer">${esc(tourL(req, 'التسجيلات', 'Registrations'))} (${x.entries.length})</summary><div class="table-wrap" style="margin-top:10px"><table class="tbl"><thead><tr><th>#</th><th>${esc(tourL(req, 'الفريق', 'Team'))}</th><th>${esc(tourL(req, 'الكابتن', 'Captain'))}</th><th>UID</th><th>${esc(tourL(req, 'الدولة', 'Country'))}</th>${(x.extras || []).map((e) => `<th>${esc(e)}</th>`).join('')}<th>Discord</th><th>${esc(tourL(req, 'المصدر', 'Source'))}</th><th>${esc(tourL(req, 'الصورة', 'Screenshot'))}</th></tr></thead><tbody>${x.entries.map((e, i) => {
                const href = `/dashboard/${guild.id}/tournaments/${x.id}/entries/${i + 1}`;
                return `<tr style="cursor:pointer" data-href="${esc(href)}" onclick="if(!event.target.closest('a,button')){location.href='${esc(href)}'}"><td>${i + 1}</td><td>${esc(e.team || '')}</td><td>${esc(e.captain || '')}</td><td dir="ltr">${esc(e.uid)}</td><td>${esc(countryLabel(e.country, req.locale))}</td>${(x.extras || []).map((_, k) => `<td>${esc(e.extras?.[k] || '')}</td>`).join('')}<td dir="ltr">${esc(e.tag)}</td><td>${e.source === 'web' ? badge(tourL(req, 'الموقع', 'web'), 'badge-vip') : esc(tourL(req, 'ديسكورد', 'discord'))}</td><td><a class="btn btn-sm" href="${esc(href)}">${esc(tourL(req, 'تفاصيل', 'Details'))}</a></td></tr>`;
            }).join('')}</tbody></table></div></details>` : ''}
        </div>
    </article>`).join('');
    const content = `
        ${eyebrow(tourL(req, 'بطولات RAZE', 'RAZE tournaments'))}
        <h1 class="page-title">${esc(tourL(req, 'البطولات', 'Tournaments'))}</h1>
        <p class="page-sub">${esc(tourL(req, 'اعمل بطولة، اظبط مراحلها وجوائزها، وانشرها على صفحة البطولات. التسجيل في ديسكورد شغال زي الأول.', 'Create a tournament, set its stages and prizes, and publish it to the tournaments page. Discord registration keeps working as before.'))}</p>
        ${msg}
        <div class="form-actions" style="margin:6px 0 18px">
            <a class="btn btn-primary" href="${base}/new">${icon('bolt', 18)}<span>${esc(tourL(req, 'بطولة جديدة', 'New tournament'))}</span></a>
            <a class="btn" href="/tournaments" target="_blank" rel="noopener">${esc(tourL(req, 'صفحة البطولات', 'Public page'))}</a>
        </div>
        ${cards ? `<div class="grid grid-2">${cards}</div>` : `<div class="card"><p class="page-sub" style="margin:0">${esc(tourL(req, 'لسه مفيش بطولات. اضغط "بطولة جديدة".', 'No tournaments yet. Press "New tournament".'))}</p></div>`}`;
    res.send(layout(req, { title: tourL(req, 'البطولات', 'Tournaments'), content, active: 'tournaments', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

// ---------- admin: tournament editor ----------
async function tournamentEditPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const list = await loadTournaments(client, guild.id);
    const isNew = req.params.tid === 'new';
    const x = isNew ? { id: '', title: '', game: '', status: 'upcoming', startAt: '', endAt: '', prizePool: '', description: '', rules: '', regUrl: '', webReg: false, stages: [], winners: [], prizeBreakdown: '', published: false, open: true, max: 0, extras: [] } : list.find((y) => y.id === req.params.tid);
    if (!x) return res.redirect(`/dashboard/${guild.id}/tournaments?ok=0`);
    const base = `/dashboard/${guild.id}/tournaments`;
    const statusOpts = TOUR_STATUSES.map((k) => `<option value="${k}" ${x.status === k ? 'selected' : ''}>${esc({ upcoming: tourL(req, 'قادمة', 'Upcoming'), open: tourL(req, 'التسجيل مفتوح', 'Registration open'), live: tourL(req, 'جارية الآن', 'Live now'), finished: tourL(req, 'انتهت', 'Finished') }[k])}</option>`).join('');
    const stageRow = (st = {}) => `<div class="row-item stg">
        <span class="badge stg-n"></span>
        <input class="input" name="stageName" value="${esc(st.name || '')}" placeholder="${esc(tourL(req, 'اسم المرحلة', 'Stage name'))}" maxlength="60">
        <input class="input" type="date" name="stageDate" value="${esc(st.date || '')}">
        <select class="input" name="stageStatus">
            <option value="upcoming" ${st.status === 'upcoming' || !st.status ? 'selected' : ''}>${esc(tourL(req, 'قادمة', 'Upcoming'))}</option>
            <option value="live" ${st.status === 'live' ? 'selected' : ''}>${esc(tourL(req, 'جارية', 'Live'))}</option>
            <option value="done" ${st.status === 'done' ? 'selected' : ''}>${esc(tourL(req, 'خلصت', 'Done'))}</option>
        </select>
        <button type="button" class="btn btn-sm btn-ghost" data-up title="↑">↑</button>
        <button type="button" class="btn btn-sm btn-ghost" data-down title="↓">↓</button>
        <button type="button" class="btn btn-sm btn-danger" data-del title="✕">✕</button>
    </div>`;
    const winRow = (w = {}) => `<div class="row-item win">
        <input class="input" name="winPlace" value="${esc(w.place || '')}" placeholder="${esc(tourL(req, 'المركز', 'Place'))}" maxlength="20">
        <input class="input" name="winName" value="${esc(w.name || '')}" placeholder="${esc(tourL(req, 'اسم الفريق أو اللاعب', 'Team or player'))}" maxlength="60">
        <input class="input" name="winNote" value="${esc(w.note || '')}" placeholder="${esc(tourL(req, 'ملاحظة', 'Note'))}" maxlength="80">
        <button type="button" class="btn btn-sm btn-danger" data-del title="✕">✕</button>
    </div>`;
    const bannerUrl = x.bannerVer ? `/tournaments/banner/${guild.id}/${x.id}?v=${x.bannerVer}` : '';
    const content = `
        <a class="link-arrow" href="${base}" style="margin:0 0 14px">${esc(tourL(req, 'رجوع للبطولات', 'Back to tournaments'))}</a>
        <h1 class="page-title">${esc(isNew ? tourL(req, 'بطولة جديدة', 'New tournament') : tourL(req, 'تعديل البطولة', 'Edit tournament'))}</h1>
        <p class="page-sub">${esc(tourL(req, 'اللي تكتبه هنا هو اللي هيظهر على صفحة البطولة.', 'What you write here is what appears on the tournament page.'))}</p>
        <form method="post" action="${base}/save" id="tourForm">
            <input type="hidden" name="id" value="${esc(x.id)}">
            <input type="hidden" name="banner" id="bnData" value="">
            <div class="grid grid-2">
                <div class="card">
                    <h2 class="card-title">${esc(tourL(req, 'بيانات البطولة', 'Tournament details'))}</h2>
                    ${formField({ label: tourL(req, 'اسم البطولة', 'Tournament name'), input: textInput('title', x.title || '', 'maxlength="100" required') })}
                    ${formField({ label: tourL(req, 'اللعبة', 'Game'), input: textInput('game', x.game || '', 'maxlength="40" placeholder="PUBG MOBILE"') })}
                    ${formField({ label: tourL(req, 'الحالة', 'Status'), input: `<select class="input" name="status">${statusOpts}</select>` })}
                    ${formField({ label: tourL(req, 'تاريخ البداية', 'Start date'), input: `<input class="input" type="date" name="startAt" value="${esc(x.startAt || '')}">` })}
                    ${formField({ label: tourL(req, 'تاريخ النهاية', 'End date'), input: `<input class="input" type="date" name="endAt" value="${esc(x.endAt || '')}">` })}
                    ${formField({ label: tourL(req, 'مجموع الجوائز', 'Prize pool'), input: textInput('prizePool', x.prizePool || '', 'maxlength="80" placeholder="10,000 EGP"') })}
                    ${formField({ label: tourL(req, 'لينك تسجيل خارجي (اختياري)', 'External registration link (optional)'), hint: tourL(req, 'لو فعّلت التسجيل من الموقع تحت، الرابط ده بيتجاهل.', 'If web registration below is on, this link is ignored.'), input: textInput('regUrl', x.regUrl || '', 'maxlength="300" placeholder="https://..."') })}
                </div>
                <div class="card">
                    <h2 class="card-title">${esc(tourL(req, 'البانر', 'Banner'))}</h2>
                    <img id="bnPrev" class="tour-banner" ${bannerUrl ? `src="${esc(bannerUrl)}"` : 'hidden'} alt="">
                    <input type="file" accept="image/png,image/jpeg,image/webp" data-pick="banner" class="input">
                    <button type="button" class="btn btn-sm btn-ghost" id="bnClear" ${bannerUrl ? '' : 'hidden'} style="margin-top:8px">${esc(tourL(req, 'شيل البانر', 'Remove banner'))}</button>
                    <p class="field-hint">${esc(tourL(req, 'بيتصغّر ويتضغط تلقائيًا (أقصى عرض 1600px) عشان السيرفر.', 'Resized and compressed automatically (max width 1600px) for the server.'))}</p>
                    <h2 class="card-title" style="margin-top:20px">${esc(tourL(req, 'الوصف', 'Description'))}</h2>
                    <textarea class="input" name="description" rows="5" maxlength="2000">${esc(x.description || '')}</textarea>
                    <h2 class="card-title" style="margin-top:20px">${esc(tourL(req, 'توزيع الجوائز', 'Prize breakdown'))}</h2>
                    <textarea class="input" name="prizeBreakdown" rows="3" maxlength="1000" placeholder="${esc(tourL(req, 'كل جائزة في سطر', 'One prize per line'))}">${esc(x.prizeBreakdown || '')}</textarea>
                </div>
            </div>
            <div class="card" style="margin-top:16px">
                <h2 class="card-title">${esc(tourL(req, 'المراحل', 'Stages'))}</h2>
                <div id="stageRows" class="stack">${(x.stages || []).map((st) => stageRow(st)).join('')}</div>
                <template id="stgTpl">${stageRow()}</template>
                <button type="button" class="btn btn-sm" id="addStage" style="margin-top:10px">+ ${esc(tourL(req, 'أضف مرحلة', 'Add stage'))}</button>
            </div>
            <div class="grid grid-2" style="margin-top:16px">
                <div class="card">
                    <h2 class="card-title">${esc(tourL(req, 'الفايزين', 'Winners'))}</h2>
                    <div id="winRows" class="stack">${(x.winners || []).map((w) => winRow(w)).join('')}</div>
                    <template id="winTpl">${winRow()}</template>
                    <button type="button" class="btn btn-sm" id="addWin" style="margin-top:10px">+ ${esc(tourL(req, 'أضف فايز', 'Add winner'))}</button>
                </div>
                <div class="card">
                    <h2 class="card-title">${esc(tourL(req, 'القوانين', 'Rules'))}</h2>
                    <textarea class="input" name="rules" rows="6" maxlength="3000">${esc(x.rules || '')}</textarea>
                </div>
            </div>
            <div class="card" style="margin-top:16px">
                <h2 class="card-title">${esc(tourL(req, 'تسجيل ديسكورد', 'Discord registration'))}</h2>
                <p class="field-hint" style="margin-top:0">${esc(tourL(req, 'لو اخترت قنوات، البوت ينشر رسالة فيها زرار التسجيل، وكل تسجيل يوصل لقناة الاستقبال.', 'Pick channels and the bot posts a message with a register button; every entry lands in the entries channel.'))}</p>
                ${formField({ label: tourL(req, 'قناة الإعلان', 'Announcement channel'), input: channelSelect('announceChannelId', x.announceChannelId || '', guild, req.t) })}
                ${formField({ label: tourL(req, 'قناة التسجيلات', 'Entries channel'), input: channelSelect('entriesChannelId', x.entriesChannelId || '', guild, req.t) })}
                ${formField({ label: tourL(req, 'أقصى عدد', 'Max entries'), input: textInput('max', String(x.max || 0), 'inputmode="numeric"') })}
                ${formField({ label: tourL(req, 'حقل إضافي 1', 'Extra field 1'), input: textInput('extra1', x.extras?.[0] || '', 'maxlength="45"') })}
                ${formField({ label: tourL(req, 'حقل إضافي 2', 'Extra field 2'), input: textInput('extra2', x.extras?.[1] || '', 'maxlength="45"') })}
                <label class="field" style="display:flex;align-items:center;gap:10px;min-height:44px">
                    <input type="checkbox" name="open" ${x.open !== false ? 'checked' : ''} style="width:22px;height:22px">
                    <span class="field-label" style="margin:0">${esc(tourL(req, 'التسجيل مفتوح', 'Registration open'))}</span>
                </label>
                <label class="field" style="display:flex;align-items:center;gap:10px;min-height:44px">
                    <input type="checkbox" name="published" ${x.published ? 'checked' : ''} style="width:22px;height:22px">
                    <span class="field-label" style="margin:0">${esc(tourL(req, 'منشورة على صفحة البطولات', 'Published on the tournaments page'))}</span>
                </label>
            </div>
            <div class="card" style="margin-top:16px">
                <h2 class="card-title">${esc(tourL(req, 'تسجيل من الموقع', 'Web registration'))}</h2>
                <p class="field-hint" style="margin-top:0">${esc(tourL(req, 'شغّل الخيار ده وابقى ادي اللاعبين الرابط: يفتحوا صفحة تسجيل من غير ديسكورد، والفريق يظهر في التسجيلات هنا.', 'Turn this on and share the link: players register from a page with no Discord login, and the team shows up in the entries here.'))}</p>
                <label class="field" style="display:flex;align-items:center;gap:10px;min-height:44px">
                    <input type="checkbox" name="webReg" ${x.webReg ? 'checked' : ''} style="width:22px;height:22px">
                    <span class="field-label" style="margin:0">${esc(tourL(req, 'فعّل التسجيل من الموقع', 'Enable web registration'))}</span>
                </label>
                <p class="field-hint" style="margin:0">${esc(tourL(req, 'رابط التسجيل', 'Registration link'))}: <span dir="ltr" style="word-break:break-all">${x.id ? esc(webRegPath(guild.id, x.id)) : esc(tourL(req, 'احفظ البطولة الأول', 'Save the tournament first'))}</span></p>
            </div>
            <div class="form-actions" style="margin-top:18px">
                <button class="btn btn-primary btn-lg" type="submit">${esc(tourL(req, 'حفظ', 'Save'))}</button>
                <a class="btn btn-lg" href="${base}">${esc(tourL(req, 'إلغاء', 'Cancel'))}</a>
            </div>
        </form>
        <script>
        (function(){
            var F=document.getElementById('tourForm');
            var hidden=F.elements.banner, img=document.getElementById('bnPrev'), clr=document.getElementById('bnClear');
            var pick=document.querySelector('[data-pick="banner"]');
            function paint(){var v=hidden.value;if(v){img.src=v;img.hidden=false;clr.hidden=false;}else if(!img.getAttribute('data-keep')){img.hidden=true;clr.hidden=true;}}
            if(img.src){img.setAttribute('data-keep','1');}
            if(pick){pick.addEventListener('change',function(){var f=pick.files[0];if(!f)return;
                var i=new Image(),u=URL.createObjectURL(f);
                i.onerror=function(){alert('الصورة غير مدعومة / Unsupported image');};
                i.onload=function(){var sc=Math.min(1,1600/Math.max(i.width,i.height)),q=0.82,out='',n=0;
                    do{var w=Math.max(1,Math.round(i.width*sc)),h=Math.max(1,Math.round(i.height*sc));
                        var cv=document.createElement('canvas');cv.width=w;cv.height=h;var c=cv.getContext('2d');
                        c.fillStyle='#0b0d12';c.fillRect(0,0,w,h);c.drawImage(i,0,0,w,h);out=cv.toDataURL('image/jpeg',q);n++;
                        if(out.length>300000){if(q>0.5){q-=0.12;}else{sc*=0.85;q=0.8;}}}
                    while(out.length>300000&&n<12);
                    hidden.value=out.length>300000?'':out;img.removeAttribute('data-keep');URL.revokeObjectURL(u);paint();};
                i.src=u;});}
            if(clr){clr.addEventListener('click',function(){hidden.value='';if(pick){pick.value='';}img.removeAttribute('data-keep');paint();});}
            function wire(box,tplId,addId){
                var box=document.getElementById(box),tpl=document.getElementById(tplId);
                function renum(){Array.prototype.forEach.call(box.querySelectorAll('.stg'),function(r,i){var n=r.querySelector('.stg-n');if(n){n.textContent=i+1;}});}
                box.addEventListener('click',function(e){
                    var b=e.target.closest('button');if(!b)return;
                    var row=b.closest('.row-item');if(!row)return;
                    if(b.hasAttribute('data-del')){row.remove();renum();return;}
                    if(b.hasAttribute('data-up')&&row.previousElementSibling){box.insertBefore(row,row.previousElementSibling);renum();return;}
                    if(b.hasAttribute('data-down')&&row.nextElementSibling){box.insertBefore(row.nextElementSibling,row);renum();}
                });
                var add=document.getElementById(addId);
                if(add){add.addEventListener('click',function(){box.appendChild(tpl.content.cloneNode(true));renum();});}
                renum();
            }
            wire('stageRows','stgTpl','addStage');
            wire('winRows','winTpl','addWin');
            F.addEventListener('submit',function(e){var tot=0;Array.prototype.forEach.call(F.elements,function(el){if(el.name&&el.type!=='file'&&el.value)tot+=el.value.length;});
                if(tot>900000){e.preventDefault();alert('حجم الصورة كبير على السيرفر. اختار صورة أصغر. / Image too large, pick a smaller one.');}});
        })();
        </script>`;
    res.send(layout(req, { title: tourL(req, 'البطولات', 'Tournaments'), content, active: 'tournaments', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

// ---------- admin: save / delete / duplicate / publish ----------
async function tournamentSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const base = `/dashboard/${guild.id}/tournaments`;
    try {
        const b = req.body || {};
        const list = await loadTournaments(client, guild.id);
        const id = String(b.id || '');
        const i = list.findIndex((y) => y.id === id);
        if (i < 0 && list.length >= 25) return res.redirect(`${base}?ok=0`);
        const title = String(b.title || '').trim().slice(0, 100);
        if (!title) return res.redirect(`${base}?ok=0`);
        const tid = i >= 0 ? id : newId();
        const arr = (name) => [].concat(b[name] || []).map((v) => String(v || '').trim());
        const stageNames = arr('stageName'), stageDates = arr('stageDate'), stageStatus = arr('stageStatus');
        const stages = stageNames.map((n, k) => ({ name: n.slice(0, 60), date: stageDates[k] || '', status: ['upcoming', 'live', 'done'].includes(stageStatus[k]) ? stageStatus[k] : 'upcoming' })).filter((st) => st.name || st.date).slice(0, 12);
        const wPlace = arr('winPlace'), wName = arr('winName'), wNote = arr('winNote');
        const winners = wName.map((n, k) => ({ place: (wPlace[k] || '').slice(0, 20), name: n.slice(0, 60), note: (wNote[k] || '').slice(0, 80) })).filter((w) => w.name).slice(0, 8);
        const ann = guild.channels?.cache?.get(String(b.announceChannelId || ''));
        const ent = guild.channels?.cache?.get(String(b.entriesChannelId || ''));
        const prev = i >= 0 ? list[i] : {};
        const rec = {
            ...prev,
            id: tid,
            title,
            game: String(b.game || '').trim().slice(0, 40),
            status: TOUR_STATUSES.includes(b.status) ? b.status : 'upcoming',
            startAt: /^\d{4}-\d{2}-\d{2}$/.test(String(b.startAt || '')) ? String(b.startAt) : '',
            endAt: /^\d{4}-\d{2}-\d{2}$/.test(String(b.endAt || '')) ? String(b.endAt) : '',
            prizePool: String(b.prizePool || '').trim().slice(0, 80),
            prizeBreakdown: String(b.prizeBreakdown || '').slice(0, 1000),
            description: String(b.description || '').slice(0, 2000),
            rules: String(b.rules || '').slice(0, 3000),
            regUrl: /^https?:\/\//i.test(String(b.regUrl || '').trim()) ? String(b.regUrl).trim().slice(0, 300) : '',
            stages,
            winners,
            open: b.open === 'on' || b.open === 'true',
            published: b.published === 'on' || b.published === 'true',
            webReg: b.webReg === 'on' || b.webReg === 'true',
            announceChannelId: ann && [0, 5].includes(ann.type) ? ann.id : '',
            entriesChannelId: ent && [0, 5].includes(ent.type) ? ent.id : '',
            max: Math.max(0, Math.min(100000, parseInt(b.max, 10) || 0)),
            extras: [b.extra1, b.extra2].map((v) => String(v || '').trim().slice(0, 45)).filter(Boolean),
            entries: prev.entries || [],
            createdAt: prev.createdAt || Date.now(),
            updatedAt: Date.now(),
        };
        if (b.banner) {
            if (await saveTourBanner(client, guild.id, tid, b.banner)) rec.bannerVer = Date.now();
        }
        if (i >= 0) list[i] = rec; else list.push(rec);
        // publish the Discord announcement once, when channels are set and there is no message yet
        if (!rec.messageId && rec.announceChannelId && rec.entriesChannelId) {
            try {
                const ch = guild.channels.cache.get(rec.announceChannelId);
                if (ch?.isTextBased()) {
                    const look = await getGuildLook(client, guild.id);
                    const msg = await ch.send(announcement(rec, look.lang));
                    rec.messageId = msg.id;
                }
            } catch { /* keep the record even if the post fails */ }
        }
        await saveTournaments(client, guild.id, list);
        res.redirect(`${base}/${tid}?ok=1`);
    } catch (e) {
        req.app.locals.logger?.warn?.('tournament save failed', { error: e?.message });
        res.redirect(`${base}?ok=0`);
    }
}

async function tournamentDelete(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const base = `/dashboard/${guild.id}/tournaments`;
    const list = await loadTournaments(client, guild.id);
    const i = list.findIndex((y) => y.id === req.params.tid);
    if (i < 0) return res.redirect(`${base}?ok=0`);
    try {
        const x = list[i];
        if (x.messageId && x.announceChannelId) {
            const ch = guild.channels.cache.get(x.announceChannelId);
            const m = await ch?.messages?.fetch(x.messageId).catch(() => null);
            await m?.delete().catch(() => {});
        }
    } catch { /* ignore */ }
    try { await client.db.set(tourImgKey(guild.id, list[i].id), null); } catch { /* ignore */ }
    list.splice(i, 1);
    await saveTournaments(client, guild.id, list);
    res.redirect(`${base}?ok=del`);
}

async function tournamentDuplicate(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const base = `/dashboard/${guild.id}/tournaments`;
    const list = await loadTournaments(client, guild.id);
    const x = list.find((y) => y.id === req.params.tid);
    if (!x || list.length >= 25) return res.redirect(`${base}?ok=0`);
    const copy = { ...x, id: newId(), title: `${x.title} (copy)`.slice(0, 100), published: false, messageId: null, entries: [], createdAt: Date.now(), updatedAt: Date.now() };
    list.push(copy);
    await saveTournaments(client, guild.id, list);
    res.redirect(`${base}?ok=dup`);
}

async function tournamentPublish(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const base = `/dashboard/${guild.id}/tournaments`;
    const list = await loadTournaments(client, guild.id);
    const i = list.findIndex((y) => y.id === req.params.tid);
    if (i < 0) return res.redirect(`${base}?ok=0`);
    list[i].published = !list[i].published;
    await saveTournaments(client, guild.id, list);
    res.redirect(`${base}?ok=1`);
}

async function tournamentAction(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const base = `/dashboard/${guild.id}/tournaments`;
    const list = await loadTournaments(client, guild.id);
    const i = list.findIndex((x) => x.id === req.params.tid);
    if (i < 0) return res.redirect(`${base}?ok=0`);
    if (req.params.action === 'toggle') list[i].open = !list[i].open;
    else if (req.params.action === 'delete') {
        const x = list[i];
        try { const ch = guild.channels.cache.get(x.announceChannelId); const m = await ch?.messages.fetch(x.messageId); await m?.delete(); } catch { /* ignore */ }
        list.splice(i, 1);
    } else return res.redirect(`${base}?ok=0`);
    await saveTournaments(client, guild.id, list);
    res.redirect(`${base}?ok=1`);
}

async function tournamentCsv(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const list = await loadTournaments(client, guild.id);
    const x = list.find((y) => y.id === req.params.tid);
    if (!x) return res.status(404).send('Not found');
    res.set('Content-Type', 'text/csv; charset=utf-8');
    res.set('Content-Disposition', `attachment; filename="entries-${x.id}.csv"`);
    res.set('Cache-Control', 'no-store');
    res.send(toCsv(x));
}

function checkField(name, label, checked) {
    return `<label class="field" style="display:flex;align-items:center;gap:10px;min-height:48px">
        <input type="checkbox" name="${esc(name)}" ${checked ? 'checked' : ''} style="width:22px;height:22px">
        <span class="field-label" style="margin:0">${esc(label)}</span>
    </label>`;
}

async function welcomePage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;
    const config = await getGuildConfig(client, guild.id);
    const wc = await getWelcomeConfig(client, guild.id);
    const embed = wc.welcomeEmbed || {};
    const saved = req.query.saved === '1';

    const iconUrl = guild.icon
        ? `https://cdn.discordapp.com/icons/${guild.id}/${guild.icon}.png?size=128`
        : '';

    const thumbMode = embed.thumbnail === 'server' || embed.thumbnail === 'none' ? embed.thumbnail : 'user';
    const thumbSelect = `<select class="input" name="thumbnail">
        <option value="user" ${thumbMode === 'user' ? 'selected' : ''}>${esc(t('welcome.thumbUser'))}</option>
        <option value="server" ${thumbMode === 'server' ? 'selected' : ''}>${esc(t('welcome.thumbServer'))}</option>
        <option value="none" ${thumbMode === 'none' ? 'selected' : ''}>${esc(t('welcome.thumbNone'))}</option>
    </select>`;

    const colorValue = typeof embed.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(embed.color) ? embed.color : '#3ddc97';

    const content = `
        <h1 class="page-title">${esc(t('welcome.title'))}</h1>
        ${saved ? notice(t('common.saved'), 'good') : ''}
        <div class="welcome-editor">
        <div class="card">
        <form id="welcome-form" method="post" action="/dashboard/${guild.id}/welcome">
            ${checkField('enabled', t('welcome.enable'), wc.enabled)}
            ${formField({ label: t('welcome.channel'), input: channelSelect('channelId', wc.channelId || config.welcomeChannel || '', guild, t) })}
            ${formField({ label: t('welcome.embedTitle'), input: textInput('embedTitle', embed.title || '', 'maxlength="256"') })}
            ${formField({ label: t('welcome.embedBody'), input: `<textarea class="input" name="embedBody" rows="5">${esc(embed.description || wc.welcomeMessage || '')}</textarea>` })}
            ${formField({ label: t('welcome.embedColor'), input: `<input class="input input-color" type="color" name="embedColor" value="${esc(colorValue)}">` })}
            ${formField({ label: t('welcome.embedThumb'), input: thumbSelect })}
            ${formField({ label: t('welcome.embedImage'), hint: t('common.optional'), input: textInput('embedImage', wc.welcomeImage || embed.image?.url || '', 'inputmode="url" dir="ltr"') })}
            ${formField({ label: t('welcome.embedFooter'), input: textInput('embedFooter', embed.footer || '', 'maxlength="2048"') })}
            ${formField({ label: t('welcome.outsideLabel'), hint: t('welcome.outsideHint'), input: textInput('contentOutside', wc.contentOutside || '', 'maxlength="500"') })}
            ${checkField('welcomePing', t('welcome.pingLabel'), wc.welcomePing)}
            ${checkField('showFields', t('welcome.showFields'), embed.showFields !== false)}
            ${formField({ label: t('welcome.autoRole'), input: roleSelect('autoRole', (wc.roleIds || [])[0] || config.autoRole || '', guild, t) })}
            ${checkField('dmOnClose', t('welcome.dmOnClose'), config.dmOnClose)}
            <p class="page-sub" style="font-size:13px">${esc(t('welcome.placeholders'))}</p>
            <div class="form-actions"><button class="btn btn-primary" type="submit">${esc(t('common.save'))}</button></div>
        </form>
        </div>
        <div class="card welcome-preview-card">
            <h2 class="card-title">${esc(t('welcome.preview'))}</h2>
            <div id="welcome-preview"
                 data-server-name="${esc(guild.name)}"
                 data-member-count="${esc(guild.memberCount ?? '1284')}"
                 data-icon-url="${esc(iconUrl)}"
                 data-today="${esc(t('welcome.previewToday'))}"></div>
        </div>
        </div>
        <script src="${assetUrl('welcome.js')}"></script>`;
    res.send(layout(req, { title: t('welcome.title'), content, active: 'welcome', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function welcomeSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const b = req.body || {};
    try {
        const current = await getWelcomeConfig(client, guild.id);
        const merged = {
            ...current,
            enabled: b.enabled === 'on',
            channelId: String(b.channelId || '').trim() || null,
            welcomeMessage: String(b.embedBody || '').slice(0, 2000),
            welcomePing: b.welcomePing === 'on',
            contentOutside: String(b.contentOutside || '').slice(0, 500),
            welcomeImage: String(b.embedImage || '').trim() || null,
            welcomeEmbed: {
                ...(current.welcomeEmbed || {}),
                title: String(b.embedTitle || '').slice(0, 256),
                description: String(b.embedBody || '').slice(0, 2000),
                color: String(b.embedColor || '#3ddc97'),
                thumbnail: ['user', 'server', 'none'].includes(b.thumbnail) ? b.thumbnail : 'user',
                footer: String(b.embedFooter || '').slice(0, 2048),
                showFields: b.showFields === 'on',
            },
        };
        await saveWelcomeConfig(client, guild.id, merged);
        await patchGuildConfig(client, guild.id, {
            welcomeChannel: merged.channelId,
            dmOnClose: b.dmOnClose === 'on',
        });
        res.redirect(`/dashboard/${guild.id}/welcome?saved=1`);
    } catch (error) {
        req.app.locals.logger?.warn?.('welcome save failed', { error: String(error) });
        res.redirect(`/dashboard/${guild.id}/welcome?saved=0`);
    }
}

async function moderationPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;
    const vipStatus = await getVipStatus(client, guild.id);
    const unlocked = hasVipAccess(req, vipStatus);

    let cases = [];
    try {
        cases = (await getModerationCases(guild.id, { limit: 50 })) || [];
    } catch {
        cases = [];
    }
    if (!cases.length) {
        cases = (await safeGet(client, `moderation_cases_list_${guild.id}`, [])) || [];
    }

    const rows = cases
        .slice(0, 50)
        .map((c) => {
            const type = c.type || c.action || '—';
            const user = c.userTag || c.targetTag || c.userId || c.targetId || '—';
            const reason = c.reason || '—';
            const date = formatDate(c.timestamp || c.createdAt || c.date, req.locale);
            return `<tr><td>#${esc(c.caseId ?? c.id ?? '—')}</td><td>${esc(type)}</td><td>${esc(user)}</td><td>${esc(reason)}</td><td>${esc(date)}</td></tr>`;
        })
        .join('');

    const config = await getGuildConfig(client, guild.id);
    const disabledCommands = Object.keys(config.disabledCommands || {}).join(', ');
    const disabledCategories = Object.keys(config.disabledCategories || {}).join(', ');

    const content = `
        <h1 class="page-title">${esc(t('moderation.title'))}</h1>
        ${unlocked ? '' : notice(t('moderation.lockedNote'), 'warn')}
        <div class="card">
            <h2 class="card-title">${esc(t('moderation.cases'))}</h2>
            ${
                cases.length
                    ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>${esc(t('moderation.thCase'))}</th><th>${esc(t('moderation.thType'))}</th><th>${esc(t('moderation.thUser'))}</th><th>${esc(t('moderation.thReason'))}</th><th>${esc(t('moderation.thDate'))}</th></tr></thead><tbody>${rows}</tbody></table></div>`
                    : notice(t('moderation.noCases'))
            }
        </div>
        <div class="card" style="margin-top:14px">
            <h2 class="card-title">${esc(t('moderation.disabledTitle'))}</h2>
            <p class="page-sub">${esc(t('moderation.disabledHint'))}</p>
            <p><strong>${esc(t('moderation.disabledCommands'))}:</strong> ${esc(disabledCommands || t('common.none'))}</p>
            <p><strong>${esc(t('moderation.disabledCategories'))}:</strong> ${esc(disabledCategories || t('common.none'))}</p>
        </div>`;
    res.send(layout(req, { title: t('moderation.title'), content, active: 'moderation', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function levelingPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;

    const keys = await safeList(client, `guild:${guild.id}:leveling:users:`);
    const entries = [];
    for (const key of keys.slice(0, 200)) {
        const data = await safeGet(client, key, null);
        if (data && typeof data === 'object') {
            entries.push({ id: key.split(':').pop(), xp: data.xp ?? 0, level: data.level ?? 1 });
        }
    }
    entries.sort((a, b) => b.level - a.level || b.xp - a.xp);

    const rows = entries
        .slice(0, 25)
        .map((e, i) => `<tr><td>${i + 1}</td><td>${esc(e.id)}</td><td>${esc(e.level)}</td><td>${esc(e.xp)}</td></tr>`)
        .join('');

    const content = `
        <h1 class="page-title">${esc(t('leveling.title'))}</h1>
        <div class="card">
            <h2 class="card-title">${esc(t('leveling.leaderboard'))}</h2>
            ${
                entries.length
                    ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>#</th><th>${esc(t('leveling.thUser'))}</th><th>${esc(t('leveling.thLevel'))}</th><th>${esc(t('leveling.thXp'))}</th></tr></thead><tbody>${rows}</tbody></table></div>`
                    : notice(t('leveling.noData'))
            }
        </div>
        ${notice(t('leveling.configNote'))}`;
    res.send(layout(req, { title: t('leveling.title'), content, active: 'leveling', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function economyPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;

    const shop = client.config?.bot?.shop;
    const items = Array.isArray(shop?.items) ? shop.items : [];
    const coinIcon = icon('coin', 16);

    const itemCards = items
        .slice(0, 24)
        .map(
            (item) => `<div class="card feat-card">
                <div class="feat-icon">${icon(hasIcon(item.icon) ? item.icon : 'cart', 28)}</div>
                <h3>${esc(item.name || item.id)}</h3>
                <p>${esc(item.description || '')}</p>
                <p style="margin-top:8px"><strong>${esc(t('economy.price'))}:</strong> ${esc(item.price ?? '—')} ${coinIcon}</p>
            </div>`,
        )
        .join('');

    const keys = await safeList(client, `guild:${guild.id}:economy:`);
    const balances = [];
    for (const key of keys.slice(0, 200)) {
        const data = await safeGet(client, key, null);
        if (data && typeof data === 'object') {
            balances.push({ id: key.split(':').pop(), total: (data.wallet ?? 0) + (data.bank ?? 0) });
        }
    }
    balances.sort((a, b) => b.total - a.total);
    const balanceRows = balances
        .slice(0, 10)
        .map((b, i) => `<tr><td>${i + 1}</td><td>${esc(b.id)}</td><td>${esc(b.total)} ${coinIcon}</td></tr>`)
        .join('');

    const content = `
        <h1 class="page-title">${esc(t('economy.title'))}</h1>
        <div class="card">
            <h2 class="card-title">${esc(t('economy.topBalances'))}</h2>
            ${
                balances.length
                    ? `<div class="table-wrap"><table class="tbl"><thead><tr><th>#</th><th>${esc(t('leveling.thUser'))}</th><th>${esc(t('economy.wallet'))} + ${esc(t('economy.bank'))}</th></tr></thead><tbody>${balanceRows}</tbody></table></div>`
                    : notice(t('economy.noData'))
            }
        </div>
        <h2 class="page-title" style="font-size:19px;margin-top:22px">${esc(t('economy.shop'))}</h2>
        <div class="grid grid-3">${itemCards || notice(t('common.none'))}</div>`;
    res.send(layout(req, { title: t('economy.title'), content, active: 'economy', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function giveawaysPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;

    // Giveaways live in the giveaways table / giveaway:* keys depending on storage path.
    const keys = [
        ...(await safeList(client, `guild:${guild.id}:giveaways`)),
        ...(await safeList(client, `guild:${guild.id}:giveaway:`)),
    ];
    const giveaways = [];
    for (const key of keys.slice(0, 50)) {
        const data = await safeGet(client, key, null);
        if (data && typeof data === 'object' && !data.ended) giveaways.push(data);
    }

    const cards = giveaways
        .map(
            (g) => `<div class="row-item">
                <div class="row-grow">
                    <div class="row-title">${icon('gift', 20)} ${esc(g.prize || '—')}</div>
                    <div class="row-sub">${esc(t('giveaways.winners'))}: ${esc(g.winnerCount ?? g.winners ?? 1)} · ${esc(t('giveaways.endsAt'))}: ${esc(formatDate(g.endsAt || g.endAt, req.locale))}</div>
                </div>
            </div>`,
        )
        .join('');

    const content = `
        <h1 class="page-title">${esc(t('giveaways.title'))}</h1>
        <div class="card">
            <h2 class="card-title">${esc(t('giveaways.active'))}</h2>
            ${cards || notice(t('giveaways.none'))}
        </div>
        ${notice(t('giveaways.manageNote'))}`;
    res.send(layout(req, { title: t('giveaways.title'), content, active: 'giveaways', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function ticketsPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;
    const config = await getGuildConfig(client, guild.id);
    const vipStatus = await getVipStatus(client, guild.id);
    const unlocked = hasVipAccess(req, vipStatus);
    const panel = await loadPanel(client, guild.id);
    const sv = req.query.saved;
    const msg = sv === '1' ? notice(t('common.saved'), 'good') : sv === '0' ? notice(t('send.fail'), 'bad') : sv === 'pub' ? notice(t('tickets.published'), 'good') : sv === 'nopub' ? notice(t('tickets.publishFail'), 'bad') : sv === 'nochan' ? notice(t('tickets.needChannel'), 'bad') : '';
    const types = panel.types || [];
    const rows = [];
    for (let i = 0; i < MAX_TYPES; i++) {
        const ty = types[i] || {};
        const filled = !!ty.label;
        if (!filled && i > types.length + 1) continue;
        rows.push(`<details class="tp-type" ${filled ? '' : (i === types.length ? 'open' : '')}>
            <summary class="tp-sum">${esc(filled ? `${ty.emoji || ''} ${ty.label}`.trim() : t('tickets.newType'))}</summary>
            <div class="tp-body">
                <div class="tp-two">
                    ${formField({ label: t('tickets.typeEmoji'), input: textInput(`t${i}_emoji`, ty.emoji || '', 'maxlength="64" dir="ltr"') })}
                    ${formField({ label: t('tickets.typeName'), input: textInput(`t${i}_label`, ty.label || '', 'maxlength="80"') })}
                </div>
                ${formField({ label: t('tickets.typeDesc'), input: textInput(`t${i}_desc`, ty.description || '', 'maxlength="100"') })}
                ${formField({ label: t('tickets.typeCategory'), hint: t('tickets.typeCategoryHint'), input: channelSelect(`t${i}_cat`, ty.categoryId || '', guild, t, { categories: true }) })}
                ${formField({ label: t('tickets.typeRole'), input: roleSelect(`t${i}_role`, ty.staffRoleId || '', guild, t) })}
                <p class="muted-inline">${esc(t('tickets.clearHint'))}</p>
            </div>
        </details>`);
    }
    const bannerNow = panel.bannerData || panel.bannerUrl || '';
    const content = `
        <h1 class="page-title">${esc(t('tickets.title'))}</h1>
        <p class="page-sub">${esc(t('tickets.panelSub'))}</p>
        ${msg}
        <form method="post" action="/dashboard/${guild.id}/tickets/panel" id="tpForm">
        <div class="card">
            <h2 class="card-title">${esc(t('tickets.panelCard'))}</h2>
            ${formField({ label: t('tickets.panelChannel'), input: channelSelect('channelId', panel.channelId || '', guild, t) })}
            ${formField({ label: t('welcome.embedTitle'), input: textInput('title', panel.title || '', 'maxlength="256"') })}
            ${formField({ label: t('welcome.embedBody'), input: `<textarea class="input" name="description" rows="5" maxlength="1500">${esc(panel.description || '')}</textarea>` })}
            ${formField({ label: t('tickets.placeholder'), input: textInput('placeholder', panel.placeholder || '', 'maxlength="100"') })}
            ${formField({ label: t('welcome.embedColor'), input: `<input class="input input-color" type="color" name="color" value="${esc(panel.color || '#3b82f6')}">` })}
            ${formField({ label: t('tickets.footer'), input: textInput('footer', panel.footer || '', 'maxlength="100"') })}
            <div class="field"><span class="field-label">${esc(t('tickets.banner'))}</span>
                ${bannerNow ? `<img class="tp-banner" id="tpPrev" src="${esc(bannerNow)}" alt="">` : `<img class="tp-banner" id="tpPrev" alt="" hidden>`}
                <input type="file" id="tpFile" accept="image/png,image/jpeg,image/webp" class="input">
                <input type="hidden" name="bannerData" id="tpData" value="">
                <input class="input" style="margin-top:8px" name="bannerUrl" dir="ltr" inputmode="url" placeholder="https://" value="${esc(panel.bannerUrl || '')}">
                <label class="tp-chk"><input type="checkbox" name="bannerClear" value="1"> <span>${esc(t('tickets.bannerClear'))}</span></label>
                <span class="muted-inline">${esc(t('tickets.bannerHint'))}</span>
            </div>
        </div>
        <div class="card">
            <h2 class="card-title">${esc(t('tickets.types'))}</h2>
            ${rows.join('')}
        </div>
        <div class="form-actions tp-actions">
            <button class="btn btn-primary" type="submit" name="act" value="save">${esc(t('common.save'))}</button>
            <button class="btn" type="submit" name="act" value="publish">${esc(t('tickets.publish'))}</button>
        </div>
        </form>
        <div class="card">
            <h2 class="card-title">${esc(t('tickets.settings'))}</h2>
            <form method="post" action="/dashboard/${guild.id}/tickets">
                ${formField({ label: t('tickets.lifecycleChannel'), input: channelSelect('lifecycleChannelId', config.ticketLogging?.lifecycleChannelId || '', guild, t) })}
                ${
                    unlocked
                        ? formField({ label: t('tickets.transcriptChannel'), input: channelSelect('transcriptChannelId', config.ticketLogging?.transcriptChannelId || '', guild, t) })
                        : `<div class="locked">${formField({ label: `${t('tickets.transcriptChannel')} (VIP)`, input: textInput('_locked', '', 'disabled') })}</div>`
                }
                <div class="form-actions"><button class="btn btn-primary" type="submit">${esc(t('common.save'))}</button></div>
            </form>
        </div>
        ${unlocked ? '' : notice(t('tickets.vipNote'), 'warn')}
        <script>
        (function(){var f=document.getElementById('tpFile');if(!f)return;f.addEventListener('change',function(){var file=f.files[0];if(!file)return;
        var img=new Image(),u=URL.createObjectURL(file);img.onload=function(){var sc=Math.min(1,1100/img.width),q=0.82,d='',n=0;
        do{var w=Math.round(img.width*sc),h=Math.round(img.height*sc);var c=document.createElement('canvas');c.width=w;c.height=h;var cx=c.getContext('2d');cx.fillStyle='#fff';cx.fillRect(0,0,w,h);cx.drawImage(img,0,0,w,h);d=c.toDataURL('image/jpeg',q);n++;if(d.length>420000){if(q>0.55)q-=0.15;else{sc*=0.8;q=0.8;}}}while(d.length>420000&&n<14);
        document.getElementById('tpData').value=d;var p=document.getElementById('tpPrev');p.src=d;p.hidden=false;};img.src=u;});})();
        </script>`;
    res.send(layout(req, { title: t('tickets.title'), content, active: 'tickets', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function ticketsPanelSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const b = req.body || {};
    const base = `/dashboard/${guild.id}/tickets`;
    try {
        const old = await loadPanel(client, guild.id);
        const types = [];
        for (let i = 0; i < MAX_TYPES; i++) {
            const label = String(b[`t${i}_label`] || '').trim().slice(0, 80);
            if (!label) continue;
            types.push({
                label,
                emoji: validEmoji(b[`t${i}_emoji`]),
                description: String(b[`t${i}_desc`] || '').trim().slice(0, 100),
                categoryId: /^\d{5,25}$/.test(String(b[`t${i}_cat`] || '')) ? String(b[`t${i}_cat`]) : '',
                staffRoleId: /^\d{5,25}$/.test(String(b[`t${i}_role`] || '')) ? String(b[`t${i}_role`]) : '',
            });
        }
        const panel = {
            ...old,
            types,
            channelId: /^\d{5,25}$/.test(String(b.channelId || '')) ? String(b.channelId) : '',
            title: String(b.title || '').slice(0, 256),
            description: String(b.description || '').slice(0, 1500),
            placeholder: String(b.placeholder || '').slice(0, 100),
            footer: String(b.footer || '').slice(0, 100),
            color: /^#[0-9a-fA-F]{6}$/.test(String(b.color || '')) ? String(b.color) : '#3b82f6',
        };
        const url = String(b.bannerUrl || '').trim();
        if (b.bannerClear) { panel.bannerData = ''; panel.bannerUrl = ''; }
        else if (/^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(String(b.bannerData || '')) && b.bannerData.length < 1500000) { panel.bannerData = b.bannerData; panel.bannerUrl = ''; }
        else panel.bannerUrl = /^https:\/\//i.test(url) ? url.slice(0, 500) : '';
        await savePanel(client, guild.id, panel);
        if (b.act === 'publish') {
            if (!panel.channelId) return res.redirect(`${base}?saved=nochan`);
            if (!types.length) return res.redirect(`${base}?saved=nopub`);
            const ch = guild.channels?.cache?.get(panel.channelId);
            const me = guild.members?.me;
            if (!ch || (me && !ch.permissionsFor(me)?.has(['ViewChannel', 'SendMessages', 'EmbedLinks']))) return res.redirect(`${base}?saved=nopub`);
            panel.messageId = await publishPanel(guild, panel);
            await savePanel(client, guild.id, panel);
            return res.redirect(`${base}?saved=pub`);
        }
        res.redirect(`${base}?saved=1`);
    } catch (err) {
        req.app.locals.logger?.warn?.('ticket panel save failed', { error: err?.message });
        res.redirect(`${base}?saved=${b.act === 'publish' ? 'nopub' : '0'}`);
    }
}

async function ticketsSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const vipStatus = await getVipStatus(client, guild.id);
    const patch = {
        ticketLogging: {
            lifecycleChannelId: req.body?.lifecycleChannelId || null,
        },
    };
    // Transcript channel is VIP-gated.
    if (hasVipAccess(req, vipStatus) && req.body?.transcriptChannelId !== undefined) {
        patch.ticketLogging.transcriptChannelId = req.body.transcriptChannelId || null;
    }
    try {
        await patchGuildConfig(client, guild.id, patch);
        res.redirect(`/dashboard/${guild.id}/tickets?saved=1`);
    } catch {
        res.redirect(`/dashboard/${guild.id}/tickets?saved=0`);
    }
}

async function templatesPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { guild } = ctx;
    const t = req.t;
    const lang = req.locale === 'en' ? 'en' : 'ar';
    const cards = SERVER_TEMPLATES.map((tp) => {
        const c = countTemplate(tp);
        return `<a class="card tpl-card" href="/dashboard/${guild.id}/templates/${esc(tp.id)}" style="border-top:4px solid ${esc(tp.color)}">
            <h2 class="card-title">${esc(tp[lang].name)}</h2>
            <p class="page-sub">${esc(tp[lang].desc)}</p>
            <div class="tpl-stats"><span>${c.roles} ${esc(t('templates.roles'))}</span><span>${c.categories} ${esc(t('templates.categories'))}</span><span>${c.channels} ${esc(t('templates.channels'))}</span></div>
        </a>`;
    }).join('');
    const content = `
        <h1 class="page-title">${esc(t('templates.title'))}</h1>
        <p class="page-sub">${esc(t('templates.sub'))}</p>
        <div class="grid grid-2">${cards}</div>
        ${notice(t('templates.msgNote'))}`;
    res.send(layout(req, { title: t('templates.title'), content, active: 'templates', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

function templateTree(tp, lang) {
    const rn = (n) => (lang === 'ar' ? n.ar : n.en);
    const roles = tp.roles.map((r) => `<span class="tpl-role" style="border-color:${esc(r.color)};color:${esc(r.color)}">${esc(r[lang])}</span>`).join('');
    const cats = tp.categories.map((c) => `<div class="tpl-cat"><div class="tpl-cat-name">\u2501\u2501 ${esc(c[lang])} \u2501\u2501${c.staff ? ' <small>(staff)</small>' : ''}</div>
        ${c.channels.map((ch) => `<div class="tpl-ch">${ch.type === 'v' ? 'V' : '#'} \u30FB${esc(ch[lang])}</div>`).join('')}</div>`).join('');
    return `<div class="tpl-roles">${roles}</div>${cats}`;
}

async function templatePreview(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { guild } = ctx;
    const t = req.t;
    const tp = getServerTemplate(req.params.tid);
    if (!tp) return res.redirect(`/dashboard/${guild.id}/templates`);
    const lang = req.query.names === 'en' ? 'en' : req.query.names === 'ar' ? 'ar' : (req.locale === 'en' ? 'en' : 'ar');
    const r = req.query.done;
    const result = r === '1' ? notice(`${t('templates.done')} (${esc(req.query.c || '0')} ${t('templates.channels')}, ${esc(req.query.r || '0')} ${t('templates.roles')})`, 'good') : r === 'perm' ? notice(t('templates.perm'), 'bad') : r === '0' ? notice(t('send.fail'), 'bad') : '';
    const content = `
        <h1 class="page-title">${esc(tp[req.locale === 'en' ? 'en' : 'ar'].name)}</h1>
        <p class="page-sub">${esc(tp[req.locale === 'en' ? 'en' : 'ar'].desc)}</p>
        ${result}
        <div class="card">
            <h2 class="card-title">${esc(t('templates.preview'))}</h2>
            <div class="tpl-langs"><a class="btn btn-sm ${lang === 'ar' ? 'btn-primary' : 'btn-ghost'}" href="?names=ar">${esc(t('templates.namesAr'))}</a><a class="btn btn-sm ${lang === 'en' ? 'btn-primary' : 'btn-ghost'}" href="?names=en">${esc(t('templates.namesEn'))}</a></div>
            ${templateTree(tp, lang)}
        </div>
        <div class="card">
            <form method="post" action="/dashboard/${guild.id}/templates/${esc(tp.id)}">
                <input type="hidden" name="lang" value="${lang}">
                ${notice(t('templates.warn'), 'warn')}
                ${checkField('post', t('templates.post'), true)}
                ${checkField('confirm', t('templates.confirm'), false)}
                <div class="form-actions"><button class="btn btn-primary" type="submit">${esc(t('templates.apply'))}</button>
                <a class="btn btn-ghost" href="/dashboard/${guild.id}/templates">${esc(t('common.back'))}</a></div>
            </form>
        </div>`;
    res.send(layout(req, { title: t('templates.title'), content, active: 'templates', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function templateApply(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { guild } = ctx;
    const tp = getServerTemplate(req.params.tid);
    const base = `/dashboard/${guild.id}/templates/${req.params.tid}`;
    if (!tp) return res.redirect(`/dashboard/${guild.id}/templates`);
    const lang = req.body?.lang === 'en' ? 'en' : 'ar';
    if (!req.body?.confirm) return res.redirect(`${base}?names=${lang}`);
    try {
        const r = await applyServerTemplate(guild, tp, lang, { post: !!req.body?.post });
        res.redirect(`${base}?names=${lang}&done=1&c=${r.created.channels}&r=${r.created.roles}`);
    } catch (err) {
        req.app.locals.logger?.warn?.('template apply failed', { error: err?.message });
        res.redirect(`${base}?names=${lang}&done=${err?.code === 'PERM' ? 'perm' : '0'}`);
    }
}

async function vipPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;
    const vip = await getVipStatus(client, guild.id);
    const adminUser = isAdmin(req.user);
    const saved = req.query.saved === '1';

    const statusCard = vip.active
        ? `<div class="card">
            <h2 class="card-title">${esc(t('vip.status'))}</h2>
            <p>${badge(t('vip.active'), 'badge-vip')}</p>
            <p><strong>${esc(t('vip.plan'))}:</strong> ${esc(vip.plan)}</p>
            <p><strong>${esc(t('vip.grantedAt'))}:</strong> ${esc(formatDate(vip.grantedAt, req.locale))}</p>
            ${vip.note ? `<p><strong>${esc(t('vip.noteLabel'))}:</strong> ${esc(vip.note)}</p>` : ''}
        </div>`
        : `<div class="card">
            <h2 class="card-title">${esc(t('vip.status'))}</h2>
            <p>${badge(t('vip.inactive'), 'badge-free')}</p>
        </div>`;

    const matrix = FEATURE_MATRIX.map(
        ({ key, tier }) => `<div class="matrix-row ${tier === 'vip' && !hasVipAccess(req, vip) ? 'locked' : ''}">
            <span class="matrix-name">${esc(t(key))}</span>
            ${tier === 'vip' ? badge(t('common.vip'), 'badge-vip') : badge(t('common.free'), 'badge-free')}
        </div>`,
    ).join('');

    const adminControls = adminUser
        ? `<div class="card" style="margin-top:14px">
            <h2 class="card-title">${esc(t('admin.title'))}</h2>
            <form method="post" action="/dashboard/${guild.id}/vip">
                ${formField({ label: t('vip.noteLabel'), hint: t('common.optional'), input: textInput('note', '') })}
                <div class="form-actions">
                    ${vip.active ? `<button class="btn btn-danger" name="action" value="revoke" type="submit">${esc(t('vip.revoke'))}</button>` : `<button class="btn btn-vip" name="action" value="grant" type="submit">${esc(t('vip.grant'))}</button>`}
                </div>
            </form>
        </div>`
        : notice(t('vip.adminOnly'));

    const content = `
        <h1 class="page-title">${esc(t('vip.title'))}</h1>
        ${saved ? notice(t('common.saved'), 'good') : ''}
        ${statusCard}
        <div class="card" style="margin-top:14px">
            <h2 class="card-title">${esc(t('vip.matrixTitle'))}</h2>
            ${matrix}
        </div>
        ${notice(t('vip.upgradeNote'), 'warn')}
        ${adminControls}`;
    res.send(layout(req, { title: t('vip.title'), content, active: 'vip', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function vipSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    if (!isAdmin(req.user)) return res.status(403).send(req.t('vip.adminOnly'));
    const action = req.body?.action;
    try {
        if (action === 'grant') {
            await grantVip(client, guild.id, { by: req.user.id, note: req.body?.note });
        } else if (action === 'revoke') {
            await revokeVip(client, guild.id);
        }
        res.redirect(`/dashboard/${guild.id}/vip?saved=1`);
    } catch {
        res.redirect(`/dashboard/${guild.id}/vip?saved=0`);
    }
}

// Fetches an image URL and returns a Discord-ready data URI, or null.
async function fetchImageAsDataUri(url) {
    try {
        const parsed = new URL(String(url));
        if (!['http:', 'https:'].includes(parsed.protocol)) return null;
        const res = await fetch(parsed, { redirect: 'follow' });
        if (!res.ok) return null;
        const type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (!['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(type)) return null;
        const buf = Buffer.from(await res.arrayBuffer());
        if (!buf.length || buf.length > 10 * 1024 * 1024) return null;
        return `data:${type};base64,${buf.toString('base64')}`;
    } catch {
        return null;
    }
}

async function customizePage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const t = req.t;
    const vipStatus = await getVipStatus(client, guild.id);
    const unlocked = hasVipAccess(req, vipStatus);
    const saved = req.query.saved === '1';
    const failed = req.query.saved === '0';

    if (!unlocked) {
        const lockedContent = `
            <h1 class="page-title">${esc(t('customize.title'))}</h1>
            <div class="card locked">
                <h2 class="card-title">${esc(t('customize.guildSection'))}</h2>
                <p class="page-sub">${esc(t('customize.nickname'))} · ${esc(t('customize.avatarUrl'))}</p>
            </div>
            ${notice(t('customize.vipLocked'), 'warn')}
            <a class="btn btn-vip" href="/dashboard/${guild.id}/vip">${esc(t('nav.vip'))}</a>`;
        return res.send(layout(req, { title: t('customize.title'), content: lockedContent, active: 'customize', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
    }

    const guildCount = client.guilds?.cache?.size ?? 0;
    const perGuildAvatarOk = guildCount < 100;
    const me = guild.members?.me ?? null;
    const currentNick = me?.nickname ?? '';

    const adminSection = isAdmin(req.user)
        ? `<div class="card" style="margin-top:14px">
            <h2 class="card-title">${esc(t('customize.globalSection'))}</h2>
            ${notice(t('customize.globalHint'), 'warn')}
            <form method="post" action="/dashboard/${guild.id}/customize">
                <input type="hidden" name="scope" value="global">
                ${formField({ label: t('customize.globalName'), input: textInput('globalName', client.user?.username || '', 'maxlength="32"') })}
                ${formField({ label: t('customize.globalAvatar'), hint: t('customize.avatarHint'), input: textInput('globalAvatar', '', 'inputmode="url" dir="ltr"') })}
                <div class="form-actions"><button class="btn btn-primary" type="submit">${esc(t('common.save'))}</button></div>
            </form>
        </div>`
        : '';

    const content = `
        <h1 class="page-title">${esc(t('customize.title'))}</h1>
        ${saved ? notice(t('customize.applied'), 'good') : ''}
        ${failed ? notice(t('customize.applyError'), 'bad') : ''}
        <div class="card">
            <h2 class="card-title">${esc(t('customize.guildSection'))}</h2>
            ${notice(perGuildAvatarOk ? t('customize.guildLimitOk') : t('customize.guildLimitHit'), perGuildAvatarOk ? 'info' : 'warn')}
            <form method="post" action="/dashboard/${guild.id}/customize">
                <input type="hidden" name="scope" value="guild">
                ${formField({ label: t('customize.nickname'), hint: t('customize.nicknameHint'), input: textInput('nickname', currentNick, 'maxlength="32"') })}
                ${perGuildAvatarOk ? formField({ label: t('customize.avatarUrl'), hint: t('customize.avatarHint'), input: textInput('avatarUrl', '', 'inputmode="url" dir="ltr"') }) : ''}
                <div class="form-actions"><button class="btn btn-primary" type="submit">${esc(t('common.save'))}</button></div>
            </form>
        </div>
        ${adminSection}`;
    res.send(layout(req, { title: t('customize.title'), content, active: 'customize', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function customizeSave(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const vipStatus = await getVipStatus(client, guild.id);
    if (!hasVipAccess(req, vipStatus)) return res.status(403).send(req.t('customize.vipLocked'));

    const scope = req.body?.scope === 'global' ? 'global' : 'guild';
    let ok = true;

    if (scope === 'guild') {
        const nickname = String(req.body?.nickname ?? '').slice(0, 32);
        const avatarUrl = String(req.body?.avatarUrl ?? '').trim();
        if (!isDevBypass()) {
            try {
                const me = guild.members?.me ?? (typeof guild.members?.fetchMe === 'function' ? await guild.members.fetchMe() : null);
                if (!me) throw new Error('bot member unavailable');
                await me.setNickname(nickname || null);
                if (avatarUrl) {
                    if ((client.guilds?.cache?.size ?? 0) >= 100) throw new Error('per-guild avatar limit');
                    const dataUri = await fetchImageAsDataUri(avatarUrl);
                    if (!dataUri) throw new Error('invalid image');
                    // Modify Current Member: per-guild avatar (bots in <100 guilds only).
                    await client.rest.put(Routes.guildMember(guild.id, '@me'), { body: { avatar: dataUri } });
                }
            } catch (error) {
                req.app.locals.logger?.warn?.('customize guild identity failed', { error: String(error) });
                ok = false;
            }
        }
    } else {
        if (!isAdmin(req.user)) return res.status(403).send(req.t('vip.adminOnly'));
        const globalName = String(req.body?.globalName ?? '').trim().slice(0, 32);
        const globalAvatar = String(req.body?.globalAvatar ?? '').trim();
        if (!isDevBypass()) {
            try {
                if (globalName && globalName !== client.user?.username) await client.user.setUsername(globalName);
                if (globalAvatar) {
                    const dataUri = await fetchImageAsDataUri(globalAvatar);
                    if (!dataUri) throw new Error('invalid image');
                    await client.user.setAvatar(dataUri);
                }
            } catch (error) {
                req.app.locals.logger?.warn?.('customize global identity failed', { error: String(error) });
                ok = false;
            }
        }
    }

    res.redirect(`/dashboard/${guild.id}/customize?saved=${ok ? '1' : '0'}`);
}

async function adminPage(req, res) {
    const t = req.t;
    const client = req.app.locals.botClient;
    const guilds = [...client.guilds.cache.values()];
    const rows = [];
    for (const g of guilds) {
        const vip = await getVipStatus(client, g.id);
        rows.push(`<div class="guild-row">
            ${guildIcon(g)}
            <div class="row-grow">
                <div class="row-title">${esc(g.name)}</div>
                <div class="row-sub">${esc(g.id)} · ${g.memberCount ?? '—'} ${esc(t('common.members'))}</div>
            </div>
            ${vip.active ? badge(`${t('common.vip')} · ${formatDate(vip.grantedAt, req.locale)}`, 'badge-vip') : badge(t('admin.notVip'), 'badge-free')}
            <a class="btn btn-sm" href="/dashboard/${g.id}/vip">${esc(t('nav.vip'))}</a>
        </div>`);
    }
    const content = `
        <h1 class="page-title">${esc(t('admin.title'))}</h1>
        <p class="page-sub">${esc(t('admin.subtitle'))}</p>
        ${rows.join('') || notice(t('admin.noGuilds'))}`;
    res.send(layout(req, { title: t('admin.title'), content, active: 'admin', user: req.user, isAdminUser: true }));
}

// ---------- registration ----------

// ---------- public web registration ----------
const REG_MSG = {
    closed: ['التسجيل مقفول للبطولة دي.', 'Registration is closed for this tournament.'],
    full: ['العدد اكتمل، مفيش مكان تاني.', 'Registration is full.'],
    dup: ['في فريق مسجل بنفس الاسم أو نفس تاج الكابتن.', 'A team with this name or captain tag is already registered.'],
    fields: ['راجع البيانات: اسم الفريق، اسم الكابتن، تاج ديسكورد، الدولة، ومعرف لاعب واحد على الأقل.', 'Check the fields: team name, captain, Discord tag, country and at least one player ID are required.'],
    rate: ['محاولات كتير في وقت قصير. استنى شوية وجرب تاني.', 'Too many attempts in a short time. Wait a bit and try again.'],
    upload: ['الصورة كبيرة أو مش صورة. جرّب صورة أصغر (JPG أو PNG).', 'That image is too large or not an image. Try a smaller JPG or PNG.'],
    gone: ['البطولة دي مش متاحة للتسجيل من الموقع.', 'This tournament is not open for web registration.'],
};
const regMsg = (req, key) => (req.locale === 'en' ? REG_MSG[key][1] : REG_MSG[key][0]);
const regL = (req, ar, en) => (req.locale === 'en' ? en : ar);

const REG_HITS = new Map();
function regThrottled(ip) {
    const now = Date.now();
    const arr = (REG_HITS.get(ip) || []).filter((t) => now - t < 15 * 60 * 1000);
    if (arr.length >= 6) { REG_HITS.set(ip, arr); return true; }
    arr.push(now);
    REG_HITS.set(ip, arr);
    if (REG_HITS.size > 5000) REG_HITS.clear();
    return false;
}

const regClean = (v, max) => String(v ?? '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, max);
const regNorm = (v) => String(v || '').toLowerCase().replace(/\s+/g, ' ').trim();

function registerShell(req, title, body) {
    return layout(req, { title, content: body, user: req.user, isAdminUser: isAdmin(req.user), flush: true, active: 'tournaments' });
}

function registerForm(req, gid, x, values = {}, error = '') {
    const t = (ar, en) => (req.locale === 'en' ? en : ar);
    const v = values || {};
    const countryOpts = COUNTRIES.map(([code, ar, en]) => `<option value="${esc(code)}"${v.country === code ? ' selected' : ''}>${esc(t(ar, en))}</option>`).join('');
    const uidList = Array.isArray(v.uids) && v.uids.length ? v.uids : [''];
    const uidRows = uidList.map((u, i) => `<input class="input uid-input" name="uid" value="${esc(u || '')}" maxlength="40" placeholder="${esc(t('معرف اللاعب / UID', 'Player ID / UID'))} ${i + 1}" ${i === 0 ? 'required' : ''}>`).join('');
    const extras = (x.extras || []).slice(0, 2);
    const extraFields = extras.map((label, i) => formField({ label: String(label), input: textInput(`extra${i + 1}`, v[`extra${i + 1}`] || '', 'maxlength="45"') })).join('');
    const errBox = error ? `<div class="card" style="border-color:rgba(248,113,113,.45);margin-bottom:14px"><p style="margin:0;color:#fca5a5;font-weight:700">${esc(error)}</p></div>` : '';
    const closed = !x.open || (x.max && (x.entries?.length || 0) >= x.max);
    const body = `
    <section class="hero"><div class="hero-inner">
        ${eyebrow(x.game || t('بطولة', 'Tournament'))}
        <h1 class="hero-title">${esc(t('سجّل فريقك', 'Register your team'))}</h1>
        <p class="hero-sub">${esc(x.title)}${x.startAt ? ` — ${esc(tourRange(x, req.locale))}` : ''}</p>
    </div></section>
    <section class="section" style="border-top:none;padding-top:26px"><div class="section-inner" style="max-width:720px">
        ${errBox}
        ${closed ? `<div class="card"><p class="page-sub" style="margin:0">${esc(x.open ? regMsg(req, 'full') : regMsg(req, 'closed'))}</p><p style="margin:14px 0 0"><a class="btn" href="/tournaments/${esc(gid)}/${esc(x.id)}">${esc(t('كل تفاصيل البطولة', 'Tournament details'))}</a></p></div>` : `
        <form method="post" action="${webRegPath(gid, x.id)}" class="card">
            <input type="hidden" name="shot" id="shotData" value="${esc(v.shot || '')}">
            <div style="position:absolute;left:-9999px" aria-hidden="true"><label>website<input type="text" name="website" tabindex="-1" autocomplete="off"></label></div>
            ${formField({ label: t('اسم الفريق', 'Team name'), input: textInput('team', v.team || '', 'required maxlength="40" autocomplete="off"') })}
            ${formField({ label: t('اسم الكابتن', 'Captain name'), input: textInput('captain', v.captain || '', 'required maxlength="40" autocomplete="off"') })}
            ${formField({ label: t('تاج ديسكورد للكابتن', 'Captain Discord tag'), hint: t('مثال: name#1234 أو @name', 'For example: name#1234 or @name'), input: textInput('tag', v.tag || '', 'required maxlength="40" dir="ltr" autocomplete="off"') })}
            ${formField({ label: t('الدولة', 'Country'), input: `<select class="input" name="country" required><option value="">${esc(t('اختار الدولة', 'Pick a country'))}</option>${countryOpts}</select>` })}
            <div class="field">
                <span class="field-label">${esc(t('معرفات اللاعبين', 'Player IDs'))}</span>
                <div id="uidRows">${uidRows}</div>
                <div style="display:flex;gap:8px;margin-top:6px">
                    <button type="button" class="btn btn-sm" id="addUid">+ ${esc(t('أضف لاعب', 'Add player'))}</button>
                    <button type="button" class="btn btn-sm" id="delUid">− ${esc(t('شيل آخر لاعب', 'Remove last'))}</button>
                </div>
                <span class="field-hint">${esc(t('اكتب معرف اللعبة لكل لاعب في الفريق.', 'One game ID per player.'))}</span>
            </div>
            <div class="field">
                <span class="field-label">${esc(t('صورة حساب اللعبة (اختياري)', 'Game account screenshot (optional)'))}</span>
                <input class="input" type="file" id="shotFile" accept="image/*">
                <span class="field-hint" id="shotErr">${esc(t('JPG أو PNG. الصورة بتتصغّر تلقائياً قبل الإرسال.', 'JPG or PNG. The image is compressed before sending.'))}</span>
                <img id="shotPrev" alt="" hidden style="max-width:220px;border-radius:12px;margin-top:10px">
            </div>
            ${extraFields}
            <button class="btn btn-primary btn-lg" type="submit" style="width:100%;margin-top:6px">${esc(t('أرسل التسجيل', 'Submit registration'))}</button>
        </form>`}
        <p style="margin:16px 0 0"><a class="btn" href="/tournaments/${esc(gid)}/${esc(x.id)}">← ${esc(t('رجوع للبطولة', 'Back to tournament'))}</a></p>
    </div></section>
    <script>
    (function () {
        var rows = document.getElementById('uidRows');
        var add = document.getElementById('addUid');
        var del = document.getElementById('delUid');
        if (add) add.addEventListener('click', function () {
            if (rows.querySelectorAll('input').length >= 10) return;
            var i = rows.querySelectorAll('input').length + 1;
            var el = document.createElement('input');
            el.className = 'input uid-input';
            el.name = 'uid';
            el.maxLength = 40;
            el.placeholder = 'PLAYER_ID ' + i;
            rows.appendChild(el);
            el.focus();
        });
        if (del) del.addEventListener('click', function () {
            var all = rows.querySelectorAll('input');
            if (all.length > 1) all[all.length - 1].remove();
        });
        var f = document.getElementById('shotFile');
        var hidden = document.getElementById('shotData');
        var prev = document.getElementById('shotPrev');
        var msg = document.getElementById('shotErr');
        if (!f) return;
        f.addEventListener('change', function () {
            var file = f.files && f.files[0];
            if (!file) { hidden.value = ''; return; }
            if (!/^image\//.test(file.type)) { f.value = ''; return; }
            var fr = new FileReader();
            fr.onload = function () {
                var im = new Image();
                im.onload = function () {
                    var max = 1200, sc = Math.min(1, max / Math.max(im.width, im.height));
                    var cv = document.createElement('canvas');
                    cv.width = Math.round(im.width * sc);
                    cv.height = Math.round(im.height * sc);
                    cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
                    var q = 0.82, out = cv.toDataURL('image/jpeg', q);
                    while (out.length > 300000 && q > 0.4) { q -= 0.15; out = cv.toDataURL('image/jpeg', q); }
                    if (out.length > 320000) { hidden.value = ''; return; }
                    hidden.value = out;
                    if (prev) { prev.src = out; prev.hidden = false; }
                };
                im.src = fr.result;
            };
            fr.readAsDataURL(file);
        });
    })();
    </script>`;
    return registerShell(req, regL(req, 'تسجيل في البطولة', 'Tournament registration'), body);
}

function registerDone(req, gid, x, entry) {
    const t = (ar, en) => (req.locale === 'en' ? en : ar);
    const body = `
    <section class="hero"><div class="hero-inner">
        ${eyebrow(t('تم التسجيل', 'Registered'))}
        <h1 class="hero-title">${esc(t('فريقك اتسجل', 'Your team is in'))}</h1>
        <p class="hero-sub">${esc(x.title)}</p>
    </div></section>
    <section class="section" style="border-top:none;padding-top:26px"><div class="section-inner" style="max-width:720px">
        <div class="card">
            <h2 class="card-title">${esc(t('تفاصيل التسجيل', 'Registration details'))}</h2>
            <p class="page-sub">${esc(t('الفريق', 'Team'))}: <strong>${esc(entry.team)}</strong></p>
            <p class="page-sub">${esc(t('الكابتن', 'Captain'))}: <strong>${esc(entry.captain)}</strong> (${esc(entry.tag)})</p>
            <p class="page-sub">${esc(t('الدولة', 'Country'))}: <strong>${esc(countryLabel(entry.country, req.locale))}</strong></p>
            <p class="page-sub">${esc(t('عدد اللاعبين', 'Players'))}: <strong>${entry.players.length}</strong></p>
            <p class="page-sub">${esc(t('رقم التسجيل', 'Entry number'))}: <strong>#${x.entries.length}</strong></p>
            <p style="margin:16px 0 0"><a class="btn btn-primary" href="/tournaments/${esc(gid)}/${esc(x.id)}">${esc(t('صفحة البطولة', 'Tournament page'))}</a></p>
        </div>
    </div></section>`;
    return registerShell(req, t('تم التسجيل', 'Registered'), body);
}

async function publicRegisterPage(req, res) {
    const client = req.app.locals.botClient;
    const gid = String(req.params.gid || '');
    const tid = String(req.params.tid || '');
    let list = [];
    try { list = await loadTournaments(client, gid); } catch { list = []; }
    const x = list.find((y) => y.id === tid);
    if (!x || !x.published || !x.webReg) return res.status(404).type('html').send(registerShell(req, regL(req, 'غير متاح', 'Not available'), `<section class="section"><div class="section-inner"><div class="card"><p class="page-sub" style="margin:0">${esc(regMsg(req, 'gone'))}</p><p style="margin:14px 0 0"><a class="btn" href="/tournaments">${esc(regL(req, 'كل البطولات', 'All tournaments'))}</a></p></div></div></section>`));
    return res.type('html').send(registerForm(req, gid, x, {}, ''));
}

async function publicRegisterSubmit(req, res) {
    const client = req.app.locals.botClient;
    const gid = String(req.params.gid || '');
    const tid = String(req.params.tid || '');
    const b = req.body || {};
    let list = [];
    try { list = await loadTournaments(client, gid); } catch { list = []; }
    const i = list.findIndex((y) => y.id === tid);
    const x = i >= 0 ? list[i] : null;
    if (!x || !x.published || !x.webReg) return res.status(404).type('html').send(registerShell(req, regL(req, 'غير متاح', 'Not available'), `<section class="section"><div class="section-inner"><div class="card"><p class="page-sub" style="margin:0">${esc(regMsg(req, 'gone'))}</p></div></div></section>`));
    if (String(b.website || '').trim()) return res.status(400).end();
    const ip = String(req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '').split(',')[0].trim();
    const values = {
        team: regClean(b.team, 40),
        captain: regClean(b.captain, 40),
        tag: regClean(b.tag, 40),
        country: regClean(b.country, 4),
        uids: [].concat(b.uid || []).map((u) => regClean(u, 40)).filter(Boolean).slice(0, 10),
        extra1: regClean(b.extra1, 45),
        extra2: regClean(b.extra2, 45),
        shot: String(b.shot || ''),
    };
    if (regThrottled(ip)) return res.status(429).type('html').send(registerForm(req, gid, x, values, regMsg(req, 'rate')));
    if (!x.open) return res.status(400).type('html').send(registerForm(req, gid, x, values, regMsg(req, 'closed')));
    if (x.max && (x.entries?.length || 0) >= x.max) return res.status(400).type('html').send(registerForm(req, gid, x, values, regMsg(req, 'full')));
    const okTag = /^[@#a-z0-9._ -]{2,40}$/i.test(values.tag);
    if (values.team.length < 2 || values.captain.length < 2 || !okTag || !values.uids.length || !COUNTRIES.some((c) => c[0] === values.country)) {
        return res.status(400).type('html').send(registerForm(req, gid, x, values, regMsg(req, 'fields')));
    }
    const entries = Array.isArray(x.entries) ? x.entries : [];
    const dup = entries.some((e) => regNorm(e.team) === regNorm(values.team) || regNorm(e.tag) === regNorm(values.tag));
    if (dup) return res.status(400).type('html').send(registerForm(req, gid, x, values, regMsg(req, 'dup')));
    const shotToken = Math.random().toString(36).slice(2, 10);
    const entry = {
        userId: '',
        tag: values.tag,
        uid: values.uids.join(' / '),
        country: values.country,
        image: null,
        extras: [values.extra1, values.extra2],
        at: Date.now(),
        team: values.team,
        captain: values.captain,
        players: values.uids,
        source: 'web',
    };
    if (values.shot) {
        if (!/^data:image\/(jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(values.shot) || values.shot.length > 320000) {
            return res.status(400).type('html').send(registerForm(req, gid, x, values, regMsg(req, 'upload')));
        }
        if (await saveEntryShot(client, gid, tid, shotToken, values.shot)) entry.image = `/tournaments/${gid}/${tid}/entry/${shotToken}/shot`;
    }
    x.entries = [...entries, entry];
    list[i] = x;
    await saveTournaments(client, gid, list);
    return res.type('html').send(registerDone(req, gid, x, entry));
}

async function publicRegisterShort(req, res) {
    const client = req.app.locals.botClient;
    const tid = String(req.params.tid || '');
    const guilds = client?.guilds?.cache ? [...client.guilds.cache.values()] : [];
    for (const g of guilds.slice(0, 25)) {
        let list = [];
        try { list = await loadTournaments(client, g.id); } catch { list = []; }
        const x = list.find((y) => y.id === tid);
        if (x && x.published && x.webReg) return res.redirect(webRegPath(g.id, tid));
    }
    return res.status(404).type('html').send(registerShell(req, regL(req, 'غير متاح', 'Not available'), `<section class="section"><div class="section-inner"><div class="card"><p class="page-sub" style="margin:0">${esc(regMsg(req, 'gone'))}</p></div></div></section>`));
}

// ---------- admin: one tournament entry ----------
function entryTime(at, locale) {
    const d = new Date(Number(at) || Date.now());
    try {
        return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ar-EG', {
            dateStyle: 'medium', timeStyle: 'short',
        }).format(d);
    } catch { return d.toISOString(); }
}

async function entryDetailPage(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const tid = String(req.params.tid || '');
    const n = parseInt(req.params.idx, 10);
    let list = [];
    try { list = await loadTournaments(client, guild.id); } catch { list = []; }
    const x = list.find((y) => y.id === tid);
    const entries = Array.isArray(x?.entries) ? x.entries : [];
    const e = entries[n - 1];
    const base = `/dashboard/${guild.id}/tournaments`;
    if (!e) return res.redirect(base);
    const players = Array.isArray(e.players) && e.players.length ? e.players : String(e.uid || '').split(' / ').filter(Boolean);
    const extras = (x.extras || []).slice(0, 2).map((label, k) => ({ label, value: e.extras?.[k] || '' }));
    const rows = [
        [tourL(req, 'اسم الفريق', 'Team'), e.team || '—'],
        [tourL(req, 'اسم الكابتن', 'Captain'), e.captain || '—'],
        [tourL(req, 'تاج ديسكورد', 'Discord tag'), e.tag || '—'],
        [tourL(req, 'الدولة', 'Country'), countryLabel(e.country, req.locale)],
        ...extras.map((it) => [it.label, it.value || '—']),
        [tourL(req, 'وقت التسجيل', 'Submitted'), entryTime(e.at, req.locale)],
    ]
        .map(([k, v]) => `<div class="entry-row"><span class="entry-k">${esc(k)}</span><span class="entry-v">${esc(v)}</span></div>`)
        .join('');
    const uids = players.map((u, i) => `<div class="entry-row"><span class="entry-k">${esc(tourL(req, 'لاعب', 'Player'))} ${i + 1}</span><span class="entry-v" dir="ltr">${esc(u)}</span></div>`).join('');
    const srcBadge = e.source === 'web' ? badge(tourL(req, 'الموقع', 'web'), 'badge-vip') : badge(tourL(req, 'ديسكورد', 'discord'), '');
    const shot = e.image
        ? `<img class="entry-shot-img" src="${esc(e.image)}" alt="">
           <p style="margin:12px 0 0"><a class="btn" href="${esc(e.image)}" target="_blank" rel="noopener">${esc(tourL(req, 'افتح الصورة بالحجم الكامل', 'Open full size'))}</a></p>`
        : `<p class="page-sub" style="margin:0">${esc(tourL(req, 'التسجيل ده اتبعت من غير صورة.', 'This entry was submitted without a screenshot.'))}</p>`;
    const content = `
        ${pageHead({
            eyebrowText: x.title,
            title: `${e.team || tourL(req, 'تسجيل', 'Entry')} — #${n}`,
            sub: `${tourL(req, 'تسجيل رقم', 'Entry')} ${n} ${tourL(req, 'من', 'of')} ${entries.length}`,
            actions: srcBadge,
        })}
        <div class="grid grid-2">
            <div class="card">
                <h2 class="card-title">${esc(tourL(req, 'بيانات التسجيل', 'Submission'))}</h2>
                ${rows}
            </div>
            <div class="card">
                <h2 class="card-title">${esc(tourL(req, 'اللاعبين', 'Players'))} (${players.length})</h2>
                ${uids || `<p class="page-sub" style="margin:0">—</p>`}
            </div>
        </div>
        <div class="card" style="margin-top:16px">
            <h2 class="card-title">${esc(tourL(req, 'صورة الحساب', 'Account screenshot'))}</h2>
            ${shot}
        </div>
        <div class="card" style="margin-top:16px;border-color:rgba(248,113,113,.35)">
            <h2 class="card-title">${esc(tourL(req, 'حذف التسجيل', 'Delete entry'))}</h2>
            <p class="field-hint" style="margin-top:0">${esc(tourL(req, 'الحذف نهائي ومش بيرجع.', 'Deleting is permanent.'))}</p>
            <form method="post" action="${base}/${esc(x.id)}/entries/${n}/delete" onsubmit="return confirm('${tourL(req, 'متأكد إنك عايز تحذف التسجيل ده؟', 'Delete this entry?')}')">
                <button class="btn btn-danger" type="submit">${esc(tourL(req, 'احذف التسجيل', 'Delete entry'))}</button>
            </form>
        </div>
        <p style="margin:18px 0 0"><a class="btn" href="${base}">← ${esc(tourL(req, 'رجوع للبطولات', 'Back to tournaments'))}</a></p>`;
    res.send(layout(req, { title: `${e.team || 'Entry'} — ${x.title}`, content, active: 'tournaments', guild, user: req.user, isAdminUser: isAdmin(req.user) }));
}

async function entryDelete(req, res) {
    const ctx = await loadGuildPage(req, res);
    if (!ctx) return;
    const { client, guild } = ctx;
    const tid = String(req.params.tid || '');
    const n = parseInt(req.params.idx, 10);
    const base = `/dashboard/${guild.id}/tournaments`;
    try {
        const list = await loadTournaments(client, guild.id);
        const i = list.findIndex((y) => y.id === tid);
        if (i >= 0 && Array.isArray(list[i].entries) && n >= 1 && n <= list[i].entries.length) {
            list[i].entries.splice(n - 1, 1);
            list[i].updatedAt = Date.now();
            await saveTournaments(client, guild.id, list);
        }
    } catch (err) {
        req.app.locals.logger?.warn?.('entry delete failed', { error: err?.message });
    }
    res.redirect(`${base}?ok=1`);
}

export function registerRoutes(app) {
    app.get('/', landingPage);
    app.get('/vip-compare', vipComparePage);

    app.get('/dashboard', requireAuth, serversPage);
    app.get('/dashboard/:guildId', requireAuth, overviewPage);
    app.get('/dashboard/:guildId/settings', requireAuth, settingsPage);
    app.post('/dashboard/:guildId/settings', requireAuth, express.urlencoded({ extended: false }), settingsSave);
    app.get('/dashboard/:guildId/logs', requireAuth, logsPage);
    app.post('/dashboard/:guildId/logs', requireAuth, express.urlencoded({ extended: false }), logsSave);
    app.get('/dashboard/:guildId/games', requireAuth, gamesPage);
    app.post('/dashboard/:guildId/games', requireAuth, express.urlencoded({ extended: false }), gamesSave);
    app.get('/dashboard/:guildId/rolepanels', requireAuth, rolePanelsPage);
    app.post('/dashboard/:guildId/rolepanels/new', requireAuth, rolePanelNew);
    app.get('/dashboard/:guildId/rolepanels/:pid', requireAuth, rolePanelEdit);
    app.post('/dashboard/:guildId/rolepanels/:pid', requireAuth, express.urlencoded({ extended: false, limit: '2mb' }), rolePanelSave);
    app.post('/dashboard/:guildId/rolepanels/:pid/delete', requireAuth, rolePanelDelete);
    app.get('/dashboard/:guildId/commands', requireAuth, commandsPage);
    app.post('/dashboard/:guildId/commands', requireAuth, express.urlencoded({ extended: false, limit: '1mb' }), commandsSave);
    app.post('/dashboard/:guildId/commands/remove', requireAuth, express.urlencoded({ extended: false }), commandsRemove);
    app.post('/dashboard/:guildId/commands/restore', requireAuth, express.urlencoded({ extended: false }), commandsRestore);
    app.get('/dashboard/:guildId/commands/custom', requireAuth, customCommandsPage);
    app.post('/dashboard/:guildId/commands/custom', requireAuth, express.urlencoded({ extended: false }), customCommandSave);
    app.post('/dashboard/:guildId/commands/custom/delete', requireAuth, express.urlencoded({ extended: false }), customCommandDelete);
    app.get('/dashboard/:guildId/welcome', requireAuth, welcomePage);
    app.post('/dashboard/:guildId/welcome', requireAuth, express.urlencoded({ extended: false }), welcomeSave);
    app.get('/dashboard/:guildId/moderation', requireAuth, moderationPage);
    app.get('/dashboard/:guildId/leveling', requireAuth, levelingPage);
    app.get('/dashboard/:guildId/economy', requireAuth, economyPage);
    app.get('/dashboard/:guildId/giveaways', requireAuth, giveawaysPage);
    app.get('/dashboard/:guildId/tickets', requireAuth, ticketsPage);
    app.post('/dashboard/:guildId/tickets/panel', requireAuth, express.urlencoded({ extended: false, limit: '2mb' }), ticketsPanelSave);
    app.post('/dashboard/:guildId/tickets', requireAuth, express.urlencoded({ extended: false }), ticketsSave);
    app.get('/dashboard/:guildId/templates', requireAuth, templatesPage);
    app.get('/dashboard/:guildId/templates/:tid', requireAuth, templatePreview);
    app.post('/dashboard/:guildId/templates/:tid', requireAuth, express.urlencoded({ extended: false }), templateApply);
    app.get('/dashboard/:guildId/send', requireAuth, sendPage);
    app.post('/dashboard/:guildId/send/save', requireAuth, express.urlencoded({ extended: false, limit: '12mb' }), embedSave);
    app.post('/dashboard/:guildId/send/saved/send', requireAuth, express.urlencoded({ extended: false }), embedSendSaved);
    app.post('/dashboard/:guildId/send/saved/dup', requireAuth, express.urlencoded({ extended: false }), embedDup);
    app.post('/dashboard/:guildId/send/saved/delete', requireAuth, express.urlencoded({ extended: false }), embedDelete);
    app.post('/dashboard/:guildId/send', requireAuth, express.urlencoded({ extended: false, limit: '12mb' }), sendPost);
    app.get('/dashboard/:guildId/rooms', requireAuth, roomsPage);
    app.post('/dashboard/:guildId/rooms', requireAuth, express.urlencoded({ extended: false }), roomsSave);
    app.get('/tournaments', publicTournamentsPage);
    app.get('/tournaments/banner/:gid/:tid', tournamentBannerRoute);
    app.get('/tournaments/:gid/:tid', publicTournamentDetail);
    app.get('/tournaments/:gid/:tid/register', publicRegisterPage);
    app.post('/tournaments/:gid/:tid/register', express.urlencoded({ extended: false, limit: '2mb' }), publicRegisterSubmit);
    app.get('/tournaments/:gid/:tid/entry/:idx/shot', entryShotRoute);
    app.get('/r/:tid', publicRegisterShort);

    app.get('/dashboard/:guildId/tournaments', requireAuth, tournamentsPage);
    app.get('/dashboard/:guildId/tournaments/new', requireAuth, tournamentEditPage);
    app.get('/dashboard/:guildId/tournaments/:tid', requireAuth, tournamentEditPage);
    app.post('/dashboard/:guildId/tournaments/save', requireAuth, express.urlencoded({ extended: false, limit: '12mb' }), tournamentSave);
    app.post('/dashboard/:guildId/tournaments/:tid/delete', requireAuth, express.urlencoded({ extended: false }), tournamentDelete);
    app.post('/dashboard/:guildId/tournaments/:tid/duplicate', requireAuth, express.urlencoded({ extended: false }), tournamentDuplicate);
    app.get('/dashboard/:guildId/tournaments/:tid/entries/:idx', requireAuth, entryDetailPage);
    app.post('/dashboard/:guildId/tournaments/:tid/entries/:idx/delete', requireAuth, express.urlencoded({ extended: false }), entryDelete);
    app.post('/dashboard/:guildId/tournaments/:tid/publish', requireAuth, express.urlencoded({ extended: false }), tournamentPublish);
    app.get('/dashboard/:guildId/tournaments/:tid.csv', requireAuth, tournamentCsv);
    app.post('/dashboard/:guildId/tournaments/:tid/:action', requireAuth, tournamentAction);
    app.get('/dashboard/:guildId/customize', requireAuth, customizePage);
    app.post('/dashboard/:guildId/customize', requireAuth, express.urlencoded({ extended: false }), customizeSave);
    app.get('/dashboard/:guildId/vip', requireAuth, vipPage);
    app.post('/dashboard/:guildId/vip', requireAuth, express.urlencoded({ extended: false }), vipSave);

    registerAdmin(app);
}

// Catch-all 404 — mount this AFTER the host app's own routes.
export function registerDashboardNotFound(app) {
    app.use((req, res) => {
        res.status(404).send(
            layout(req, {
                title: '404',
                content: `<div class="card"><h1 class="page-title">404</h1><p class="page-sub">${esc(req.t('auth.notFound'))}</p></div>`,
                user: req.user,
                isAdminUser: isAdmin(req.user),
            }),
        );
    });
}
