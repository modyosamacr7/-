// admin.js — owner-only admin panel: servers, VIP, global bot settings, announcements.
import express from 'express';
import { requireAdmin } from './auth.js';
import { getVipStatus, grantVip, revokeVip } from './vip.js';
import { layout, esc, statCard, badge, notice, guildIcon, formatDate } from './render.js';

const SETTINGS_KEY = 'global:botSettings';
const STATUSES = ['online', 'idle', 'dnd', 'invisible'];
const ACT_TYPES = { 0: 'Playing', 2: 'Listening', 3: 'Watching', 5: 'Competing', 4: 'Custom' };

export async function loadGlobalSettings(client) {
    try {
        const v = await client.db.get(SETTINGS_KEY, null);
        const raw = v && v.value !== undefined ? v.value : v;
        return raw && typeof raw === 'object' ? raw : {};
    } catch {
        return {};
    }
}

export async function applyGlobalSettings(client, s) {
    if (!s || !client?.user) return;
    const status = STATUSES.includes(s.status) ? s.status : 'online';
    const activities = [];
    if (s.activityText) {
        const type = Number(s.activityType);
        activities.push(
            type === 4 || !(type in ACT_TYPES)
                ? { name: 'Custom Status', type: 4, state: String(s.activityText).slice(0, 128) }
                : { name: String(s.activityText).slice(0, 128), type },
        );
    }
    client.user.setPresence({ status, activities });
}

function pickChannel(guild) {
    const me = guild.members?.me;
    const ok = (c) => c && [0, 5].includes(c.type) && me && c.permissionsFor(me)?.has(['ViewChannel', 'SendMessages']);
    if (ok(guild.systemChannel)) return guild.systemChannel;
    return guild.channels.cache.find(ok) || null;
}

const L = {
    ar: {
        title: 'لوحة المالك', sub: 'تحكم كامل في البوت وكل السيرفرات. متاحة لحسابك بس.',
        servers: 'السيرفرات', members: 'الأعضاء', vips: 'سيرفرات VIP', ping: 'البنج',
        settings: 'إعدادات البوت العامة', status: 'الحالة', actType: 'نوع النشاط', actText: 'نص النشاط',
        botName: 'اسم البوت', about: 'الوصف (About Me)', save: 'حفظ وتطبيق',
        announce: 'إعلان لكل السيرفرات', annText: 'نص الرسالة', annTitle: 'عنوان الإيمبد', annBody: 'محتوى الإيمبد',
        vipOnly: 'سيرفرات VIP بس', send: 'إرسال الإعلان', list: 'كل السيرفرات',
        grant: 'تفعيل VIP', revoke: 'إلغاء VIP', leave: 'خروج البوت', confirmLeave: 'تخرج البوت من السيرفر ده؟',
        open: 'فتح', saved: 'اتحفظ واتطبق.', failed: 'حصلت مشكلة. جرب تاني.', sentN: 'اتبعت لـ', of: 'من',
        unnamed: 'ملاحظة: تغيير اسم البوت محدود من ديسكورد (مرتين في الساعة).',
        nameLabel: 'اسم البوت (اتركه فاضي لو مش عايز تغيره)',
    },
    en: {
        title: 'Owner panel', sub: 'Full control of the bot and every server. Only your account can open it.',
        servers: 'Servers', members: 'Members', vips: 'VIP servers', ping: 'Ping',
        settings: 'Global bot settings', status: 'Status', actType: 'Activity type', actText: 'Activity text',
        botName: 'Bot name', about: 'About Me', save: 'Save and apply',
        announce: 'Announce to all servers', annText: 'Message text', annTitle: 'Embed title', annBody: 'Embed body',
        vipOnly: 'VIP servers only', send: 'Send announcement', list: 'All servers',
        grant: 'Enable VIP', revoke: 'Revoke VIP', leave: 'Leave server', confirmLeave: 'Make the bot leave this server?',
        open: 'Open', saved: 'Saved and applied.', failed: 'Something went wrong. Try again.', sentN: 'Sent to', of: 'of',
        unnamed: 'Note: Discord limits bot renames (2 per hour).',
        nameLabel: 'Bot name (leave empty to keep it)',
    },
};

async function page(req, res) {
    const client = req.app.locals.botClient;
    const s = L[req.locale === 'en' ? 'en' : 'ar'];
    const cfg = await loadGlobalSettings(client);
    const guilds = [...client.guilds.cache.values()].sort((a, b) => (b.memberCount || 0) - (a.memberCount || 0));
    const rows = [];
    let vipCount = 0;
    let members = 0;
    for (const g of guilds) {
        members += g.memberCount || 0;
        const vip = await getVipStatus(client, g.id);
        if (vip.active) vipCount++;
        rows.push(`<div class="guild-row">
            ${guildIcon(g)}
            <div class="row-grow"><div class="row-title">${esc(g.name)}</div>
            <div class="row-sub">${esc(g.id)} · ${g.memberCount ?? '-'} ${esc(s.members)}</div></div>
            ${vip.active ? badge(`VIP · ${formatDate(vip.grantedAt, req.locale)}`, 'badge-vip') : badge('Free', 'badge-free')}
            <form method="post" action="/admin/vip" style="display:inline"><input type="hidden" name="guildId" value="${esc(g.id)}"><input type="hidden" name="on" value="${vip.active ? '0' : '1'}"><button class="btn btn-sm" type="submit">${esc(vip.active ? s.revoke : s.grant)}</button></form>
            <a class="btn btn-sm" href="/dashboard/${esc(g.id)}">${esc(s.open)}</a>
            <form method="post" action="/admin/leave" style="display:inline" onsubmit="return confirm('${esc(s.confirmLeave)}')"><input type="hidden" name="guildId" value="${esc(g.id)}"><button class="btn btn-sm" type="submit">${esc(s.leave)}</button></form>
        </div>`);
    }
    const q = req.query || {};
    let msg = '';
    if (q.ok === '1') msg = notice(s.saved, 'success');
    else if (q.ok === '0') msg = notice(s.failed, 'warn');
    else if (q.sent !== undefined) msg = notice(`${s.sentN} ${esc(q.sent)} ${s.of} ${esc(q.of || '')}`, 'success');
    const opt = (v, label, cur) => `<option value="${esc(v)}" ${String(cur) === String(v) ? 'selected' : ''}>${esc(label)}</option>`;
    const field = (label, inner) => `<label class="field"><span class="field-label">${esc(label)}</span>${inner}</label>`;
    const content = `
        <h1 class="page-title">${esc(s.title)}</h1>
        <p class="page-sub">${esc(s.sub)}</p>
        ${msg}
        <div class="grid grid-3">
            ${statCard(s.servers, String(guilds.length))}
            ${statCard(s.members, String(members))}
            ${statCard(s.vips, String(vipCount))}
        </div>
        <section class="card"><h2 class="card-title">${esc(s.settings)}</h2>
        <form method="post" action="/admin/settings">
            ${field(s.status, `<select name="status">${STATUSES.map((v) => opt(v, v, cfg.status || 'online')).join('')}</select>`)}
            ${field(s.actType, `<select name="activityType">${Object.entries(ACT_TYPES).map(([k, v]) => opt(k, v, cfg.activityType ?? 4)).join('')}</select>`)}
            ${field(s.actText, `<input type="text" name="activityText" maxlength="128" value="${esc(cfg.activityText || '')}">`)}
            ${field(s.nameLabel, `<input type="text" name="botName" maxlength="32" value="">`)}
            ${field(s.about, `<textarea name="about" rows="3" maxlength="400">${esc(cfg.about || '')}</textarea>`)}
            <p class="page-sub">${esc(s.unnamed)}</p>
            <button class="btn btn-primary" type="submit">${esc(s.save)}</button>
        </form></section>
        <section class="card"><h2 class="card-title">${esc(s.announce)}</h2>
        <form method="post" action="/admin/announce">
            ${field(s.annText, `<textarea name="text" rows="3" maxlength="2000"></textarea>`)}
            ${field(s.annTitle, `<input type="text" name="title" maxlength="256">`)}
            ${field(s.annBody, `<textarea name="body" rows="4" maxlength="4000"></textarea>`)}
            <label class="field" style="display:flex;align-items:center;gap:10px"><input type="checkbox" name="vipOnly" value="1" style="width:22px;height:22px"><span class="field-label" style="margin:0">${esc(s.vipOnly)}</span></label>
            <button class="btn btn-primary" type="submit">${esc(s.send)}</button>
        </form></section>
        <section class="card"><h2 class="card-title">${esc(s.list)}</h2>${rows.join('')}</section>`;
    res.send(layout(req, { title: s.title, content, active: 'admin', user: req.user, isAdminUser: true }));
}

export function registerAdmin(app) {
    const body = express.urlencoded({ extended: false });
    app.get('/admin', requireAdmin, page);
    app.post('/admin/vip', requireAdmin, body, async (req, res) => {
        const client = req.app.locals.botClient;
        try {
            const id = String(req.body.guildId || '');
            if (!client.guilds.cache.has(id)) return res.redirect('/admin?ok=0');
            if (req.body.on === '1') await grantVip(client, id, { by: String(req.user.id), note: null });
            else await revokeVip(client, id);
            res.redirect('/admin?ok=1');
        } catch { res.redirect('/admin?ok=0'); }
    });
    app.post('/admin/leave', requireAdmin, body, async (req, res) => {
        try {
            const g = req.app.locals.botClient.guilds.cache.get(String(req.body.guildId || ''));
            if (g) await g.leave();
            res.redirect('/admin?ok=1');
        } catch { res.redirect('/admin?ok=0'); }
    });
    app.post('/admin/settings', requireAdmin, body, async (req, res) => {
        const client = req.app.locals.botClient;
        try {
            const b = req.body || {};
            const cfg = {
                status: STATUSES.includes(b.status) ? b.status : 'online',
                activityType: Number(b.activityType),
                activityText: String(b.activityText || '').slice(0, 128),
                about: String(b.about || '').slice(0, 400),
            };
            await client.db.set(SETTINGS_KEY, cfg);
            await applyGlobalSettings(client, cfg);
            const name = String(b.botName || '').trim();
            if (name && name !== client.user.username) await client.user.setUsername(name.slice(0, 32));
            if (cfg.about) await client.application?.edit({ description: cfg.about });
            res.redirect('/admin?ok=1');
        } catch (e) {
            req.app.locals.logger?.warn?.('admin settings failed', { error: e?.message });
            res.redirect('/admin?ok=0');
        }
    });
    app.post('/admin/announce', requireAdmin, body, async (req, res) => {
        const client = req.app.locals.botClient;
        const b = req.body || {};
        const payload = { allowedMentions: { parse: [] } };
        const text = String(b.text || '').slice(0, 2000);
        const title = String(b.title || '').slice(0, 256);
        const desc = String(b.body || '').slice(0, 4000);
        if (text) payload.content = text;
        if (title || desc) payload.embeds = [{ ...(title && { title }), ...(desc && { description: desc }), color: 0x3b82f6 }];
        if (!payload.content && !payload.embeds) return res.redirect('/admin?ok=0');
        let sent = 0;
        let total = 0;
        for (const g of client.guilds.cache.values()) {
            if (b.vipOnly === '1' && !(await getVipStatus(client, g.id)).active) continue;
            total++;
            try {
                const ch = pickChannel(g);
                if (ch) { await ch.send(payload); sent++; }
            } catch { /* skip */ }
            await new Promise((r) => setTimeout(r, 400));
        }
        res.redirect(`/admin?sent=${sent}&of=${total}`);
    });
}
