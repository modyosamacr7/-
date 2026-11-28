// templates.js — ready-made message templates and server setup templates (Arabic + English).
import { ChannelType, PermissionFlagsBits, EmbedBuilder } from 'discord.js';
import { EXTRA_TEMPLATES } from './templatesExtra.js';

const LINE = '\u2501'.repeat(12);

// ---------- Message templates (used by the Send tool) ----------
export const MESSAGE_TEMPLATES = [
    {
        id: 'welcome', color: '#3b82f6',
        ar: { name: 'ترحيب', title: '\u2726 أهلاً بك في السيرفر', body: `${LINE}\nنورتنا يا بطل! إحنا مجتمع بيجمع أحلى اللاعبين.\n\n\u25C6 اقرأ القوانين الأول\n\u25C6 اختار رتبتك\n\u25C6 ابدأ دردشة وتعرّف على الشباب\n${LINE}\nاستمتع بوقتك معانا.` },
        en: { name: 'Welcome', title: '\u2726 Welcome to the server', body: `${LINE}\nGlad to have you here! We are a community of great players.\n\n\u25C6 Read the rules first\n\u25C6 Pick your roles\n\u25C6 Say hi and meet everyone\n${LINE}\nEnjoy your stay.` },
    },
    {
        id: 'rules', color: '#ef4444',
        ar: { name: 'القوانين', title: '\u2726 قوانين السيرفر', body: `${LINE}\n**١\u2022** الاحترام المتبادل بين الجميع.\n**٢\u2022** ممنوع السب والشتم والإساءة.\n**٣\u2022** ممنوع الإعلانات والروابط بدون إذن.\n**٤\u2022** ممنوع السبام والتكرار.\n**٥\u2022** استخدم كل روم في مكانه.\n**٦\u2022** قرارات الإدارة نهائية.\n${LINE}\nمخالفة القوانين تعرضك للتحذير أو الحظر.` },
        en: { name: 'Rules', title: '\u2726 Server rules', body: `${LINE}\n**1\u2022** Respect everyone.\n**2\u2022** No insults or harassment.\n**3\u2022** No ads or links without permission.\n**4\u2022** No spam.\n**5\u2022** Use each channel for its topic.\n**6\u2022** Staff decisions are final.\n${LINE}\nBreaking the rules can lead to a warning or a ban.` },
    },
    {
        id: 'announce', color: '#f59e0b',
        ar: { name: 'إعلان', title: '\u2726 إعلان مهم', body: `${LINE}\nاكتب هنا تفاصيل الإعلان.\n\n\u25C6 التاريخ: \n\u25C6 الوقت: \n\u25C6 التفاصيل: \n${LINE}` },
        en: { name: 'Announcement', title: '\u2726 Important announcement', body: `${LINE}\nWrite the announcement details here.\n\n\u25C6 Date: \n\u25C6 Time: \n\u25C6 Details: \n${LINE}` },
    },
    {
        id: 'tournament', color: '#8b5cf6',
        ar: { name: 'بطولة', title: '\u2726 بطولة جديدة', body: `${LINE}\n\u25C6 اللعبة: \n\u25C6 النظام: \n\u25C6 الجوائز: \n\u25C6 آخر موعد للتسجيل: \n${LINE}\nسجّل فريقك الآن من روم التسجيل. بالتوفيق للجميع.` },
        en: { name: 'Tournament', title: '\u2726 New tournament', body: `${LINE}\n\u25C6 Game: \n\u25C6 Format: \n\u25C6 Prizes: \n\u25C6 Registration deadline: \n${LINE}\nRegister your team now in the registration channel. Good luck everyone.` },
    },
    {
        id: 'giveaway', color: '#ec4899',
        ar: { name: 'جيف أواي', title: '\u2726 جيف أواي', body: `${LINE}\n\u25C6 الجائزة: \n\u25C6 المدة: \n\u25C6 الشروط: \n${LINE}\nللمشاركة اتبع الشروط وانتظر النتيجة.` },
        en: { name: 'Giveaway', title: '\u2726 Giveaway', body: `${LINE}\n\u25C6 Prize: \n\u25C6 Duration: \n\u25C6 Requirements: \n${LINE}\nFollow the requirements to enter and wait for the result.` },
    },
    {
        id: 'recruit', color: '#10b981',
        ar: { name: 'تقديم إدارة', title: '\u2726 فتح باب التقديم', body: `${LINE}\n\u25C6 المطلوب: \n\u25C6 الشروط: \n\u25C6 طريقة التقديم: افتح تذكرة من روم الدعم.\n${LINE}` },
        en: { name: 'Staff applications', title: '\u2726 Applications are open', body: `${LINE}\n\u25C6 Position: \n\u25C6 Requirements: \n\u25C6 How to apply: open a ticket in the support channel.\n${LINE}` },
    },
];

// ---------- Server templates ----------
// channel: [type, name, opts]  type: t=text, v=voice, a=announcement
// opts: ro (read only for members), staff (staff only), post (message template id)
const S = (type, ar, en, o = {}) => ({ type, ar, en, ...o });
export const SERVER_TEMPLATES = [
    {
        id: 'esports', color: '#3b82f6',
        ar: { name: 'مجتمع إيسبورت', desc: 'سيرفر ألعاب كامل: معلومات، مجتمع، بطولات، دعم وصوتيات.' },
        en: { name: 'Esports community', desc: 'A full gaming server: info, community, tournaments, support and voice.' },
        roles: [
            { ar: 'المالك', en: 'Owner', color: '#ef4444', admin: true },
            { ar: 'الإدارة', en: 'Admin', color: '#f59e0b', staff: true },
            { ar: 'مشرف', en: 'Moderator', color: '#3b82f6', staff: true },
            { ar: 'لاعب محترف', en: 'Pro player', color: '#8b5cf6' },
            { ar: 'عضو', en: 'Member', color: '#94a3b8' },
        ],
        categories: [
            { ar: 'معلومات', en: 'Info', channels: [
                S('t', 'الترحيب', 'welcome', { ro: 1, post: 'welcome' }),
                S('t', 'القوانين', 'rules', { ro: 1, post: 'rules' }),
                S('a', 'الإعلانات', 'announcements', { ro: 1 }),
            ] },
            { ar: 'المجتمع', en: 'Community', channels: [
                S('t', 'الدردشة', 'chat'), S('t', 'الصور-والكليبات', 'media'), S('t', 'الاقتراحات', 'suggestions'),
            ] },
            { ar: 'البطولات', en: 'Tournaments', channels: [
                S('t', 'البطولات', 'tournaments', { ro: 1, post: 'tournament' }),
                S('t', 'تسجيل-البطولات', 'registration', { ro: 1 }),
                S('t', 'النتائج', 'results', { ro: 1 }),
            ] },
            { ar: 'الدعم', en: 'Support', channels: [
                S('t', 'فتح-تذكرة', 'open-ticket', { ro: 1 }),
                S('t', 'تقديم-إدارة', 'staff-apply', { ro: 1, post: 'recruit' }),
            ] },
            { ar: 'الصوتيات', en: 'Voice', channels: [
                S('v', 'لوبي ١', 'Lobby 1'), S('v', 'لوبي ٢', 'Lobby 2'), S('v', 'غرفة الفريق', 'Team room'),
            ] },
            { ar: 'الإدارة', en: 'Staff', staff: 1, channels: [
                S('t', 'دردشة-الإدارة', 'staff-chat', { staff: 1 }), S('t', 'السجلات', 'logs', { staff: 1 }),
            ] },
        ],
    },
    {
        id: 'clan', color: '#ef4444',
        ar: { name: 'كلان', desc: 'سيرفر كلان: قائد، ضباط، أعضاء، تدريب وحروب.' },
        en: { name: 'Clan', desc: 'A clan server: leader, officers, members, training and wars.' },
        roles: [
            { ar: 'قائد الكلان', en: 'Clan leader', color: '#ef4444', admin: true },
            { ar: 'ضابط', en: 'Officer', color: '#f59e0b', staff: true },
            { ar: 'عضو الكلان', en: 'Clan member', color: '#3b82f6' },
            { ar: 'ضيف', en: 'Guest', color: '#94a3b8' },
        ],
        categories: [
            { ar: 'الكلان', en: 'Clan', channels: [
                S('t', 'الترحيب', 'welcome', { ro: 1, post: 'welcome' }),
                S('t', 'القوانين', 'rules', { ro: 1, post: 'rules' }),
                S('a', 'الإعلانات', 'announcements', { ro: 1 }),
            ] },
            { ar: 'النشاط', en: 'Activity', channels: [
                S('t', 'الدردشة', 'chat'), S('t', 'التدريب', 'training'), S('t', 'الحروب', 'wars'), S('t', 'الانضمام', 'join-us', { ro: 1, post: 'recruit' }),
            ] },
            { ar: 'الصوتيات', en: 'Voice', channels: [
                S('v', 'غرفة الكلان', 'Clan room'), S('v', 'تدريب', 'Training'), S('v', 'حرب', 'War room'),
            ] },
            { ar: 'الضباط', en: 'Officers', staff: 1, channels: [
                S('t', 'الضباط', 'officers', { staff: 1 }), S('t', 'السجلات', 'logs', { staff: 1 }),
            ] },
        ],
    },
    {
        id: 'community', color: '#10b981',
        ar: { name: 'مجتمع عام', desc: 'سيرفر مجتمع بسيط: ترحيب، دردشة، ميديا وصوتيات.' },
        en: { name: 'General community', desc: 'A simple community server: welcome, chat, media and voice.' },
        roles: [
            { ar: 'المالك', en: 'Owner', color: '#ef4444', admin: true },
            { ar: 'مشرف', en: 'Moderator', color: '#3b82f6', staff: true },
            { ar: 'عضو', en: 'Member', color: '#94a3b8' },
        ],
        categories: [
            { ar: 'ابدأ هنا', en: 'Start here', channels: [
                S('t', 'الترحيب', 'welcome', { ro: 1, post: 'welcome' }),
                S('t', 'القوانين', 'rules', { ro: 1, post: 'rules' }),
                S('a', 'الإعلانات', 'announcements', { ro: 1 }),
            ] },
            { ar: 'الدردشة', en: 'Chat', channels: [
                S('t', 'الدردشة-العامة', 'general'), S('t', 'الميديا', 'media'), S('t', 'الاقتراحات', 'suggestions'), S('t', 'فتح-تذكرة', 'open-ticket', { ro: 1 }),
            ] },
            { ar: 'الصوتيات', en: 'Voice', channels: [S('v', 'غرفة عامة', 'General'), S('v', 'غرفة هادئة', 'Quiet room')] },
            { ar: 'الإدارة', en: 'Staff', staff: 1, channels: [S('t', 'دردشة-الإدارة', 'staff-chat', { staff: 1 })] },
        ],
    },
];

SERVER_TEMPLATES.push(...EXTRA_TEMPLATES);

export const getServerTemplate = (id) => SERVER_TEMPLATES.find((t) => t.id === id);

const catName = (n, lang) => `\u2501\u2501 ${n[lang]} \u2501\u2501`;
const chName = (n, lang) => (lang === 'ar' ? `\u30FB${n.ar}` : `\u30FB${n.en}`);

export function countTemplate(tpl) {
    const ch = tpl.categories.reduce((a, c) => a + c.channels.length, 0);
    return { roles: tpl.roles.length, categories: tpl.categories.length, channels: ch };
}

export async function applyServerTemplate(guild, tpl, lang, { post = true } = {}) {
    const me = guild.members.me;
    const res = { created: { roles: 0, categories: 0, channels: 0 }, skipped: 0, posted: 0, errors: 0 };
    if (!me?.permissions.has(PermissionFlagsBits.ManageChannels) || !me.permissions.has(PermissionFlagsBits.ManageRoles)) {
        const e = new Error('perm'); e.code = 'PERM'; throw e;
    }
    await guild.roles.fetch().catch(() => {});
    await guild.channels.fetch().catch(() => {});
    const roleIds = {};
    const staffIds = [];
    for (const r of tpl.roles) {
        const name = r[lang];
        let role = guild.roles.cache.find((x) => x.name === name);
        if (!role) {
            try {
                role = await guild.roles.create({
                    name, color: r.color, hoist: !!(r.admin || r.staff), mentionable: false, reason: 'RAZE SYSTEM template',
                    permissions: r.staff ? [PermissionFlagsBits.ManageMessages, PermissionFlagsBits.KickMembers, PermissionFlagsBits.MuteMembers, PermissionFlagsBits.ModerateMembers] : [],
                });
                res.created.roles++;
            } catch { res.errors++; continue; }
        } else res.skipped++;
        roleIds[name] = role.id;
        if (r.staff || r.admin) staffIds.push(role.id);
    }
    const { MESSAGE_TEMPLATES: MT } = { MESSAGE_TEMPLATES };
    for (const cat of tpl.categories) {
        const cname = catName(cat, lang);
        const overwrites = [];
        if (cat.staff) {
            overwrites.push({ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] });
            for (const id of staffIds) overwrites.push({ id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages] });
        }
        let parent = guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === cname);
        if (!parent) {
            try { parent = await guild.channels.create({ name: cname, type: ChannelType.GuildCategory, permissionOverwrites: overwrites, reason: 'RAZE SYSTEM template' }); res.created.categories++; }
            catch { res.errors++; continue; }
        } else res.skipped++;
        for (const ch of cat.channels) {
            const name = ch.type === 'v' ? `\u30FB${ch[lang]}` : chName(ch, lang);
            const type = ch.type === 'v' ? ChannelType.GuildVoice : ch.type === 'a' ? ChannelType.GuildAnnouncement : ChannelType.GuildText;
            const norm = (s) => s.toLowerCase().replace(/\s+/g, '-');
            const exists = guild.channels.cache.find((c) => c.parentId === parent.id && norm(c.name) === norm(name));
            if (exists) { res.skipped++; continue; }
            const po = [];
            if (ch.ro) po.push({ id: guild.roles.everyone.id, deny: [PermissionFlagsBits.SendMessages], allow: [PermissionFlagsBits.ViewChannel] });
            try {
                const created = await guild.channels.create({ name, type, parent: parent.id, permissionOverwrites: po.length ? po : undefined, reason: 'RAZE SYSTEM template' });
                res.created.channels++;
                if (post && ch.post && created.isTextBased()) {
                    const m = MT.find((x) => x.id === ch.post);
                    if (m) {
                        const embed = new EmbedBuilder().setTitle(m[lang].title).setDescription(m[lang].body).setColor(parseInt(m.color.slice(1), 16));
                        await created.send({ embeds: [embed] }).then(() => { res.posted++; }).catch(() => {});
                    }
                }
            } catch { res.errors++; }
        }
    }
    return res;
}
