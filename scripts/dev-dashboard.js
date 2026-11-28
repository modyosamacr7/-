// dev-dashboard.js — runs the dashboard standalone with a mock bot client,
// so the UI can be developed and reviewed without Discord credentials or Postgres.
//
// Usage: DASHBOARD_DEV_BYPASS=1 node scripts/dev-dashboard.js

import express from 'express';
import { mountDashboard } from '../src/web/index.js';

process.env.DASHBOARD_DEV_BYPASS = '1';
process.env.DASHBOARD_SESSION_SECRET ||= 'dev-secret';
process.env.CLIENT_ID ||= 'demo-client-id';

function createMemoryDb() {
    const store = new Map();
    return {
        async get(key, fallback = null) {
            return store.has(key) ? store.get(key) : fallback;
        },
        async set(key, value) {
            store.set(key, value);
            return true;
        },
        async delete(key) {
            return store.delete(key);
        },
        async exists(key) {
            return store.has(key);
        },
        async list(prefix) {
            return [...store.keys()].filter((k) => k.startsWith(prefix));
        },
        isAvailable() {
            return true;
        },
        getStatus() {
            return { isDegraded: false, connectionType: 'in-memory (dev)', isAvailable: true };
        },
    };
}

function fakeGuild(id, name, memberCount) {
    return {
        id,
        name,
        icon: null,
        memberCount,
        channels: { cache: new Map([
            ['c0', { id: 'c0', name: 'Text', type: 4, rawPosition: 0 }],
            ['c1', { id: 'c1', name: 'welcome', type: 0, parentId: 'c0', rawPosition: 1 }],
            ['c2', { id: 'c2', name: 'general', type: 0, parentId: 'c0', rawPosition: 2 }],
            ['c3', { id: 'c3', name: 'Join to Create', type: 2, rawPosition: 3 }],
        ]) },
        roles: { cache: new Map([
            ['r1', { id: 'r1', name: 'Owner', color: 0xed4245, hexColor: '#ed4245', position: 5, managed: false }],
            ['r2', { id: 'r2', name: 'Co founder', color: 0xfaa61a, hexColor: '#faa61a', position: 4, managed: false }],
            ['r3', { id: 'r3', name: 'Bots', color: 0x3498db, hexColor: '#3498db', position: 3, managed: false }],
            ['r4', { id: 'r4', name: 'Member', color: 0, hexColor: '#000000', position: 1, managed: false }],
        ]) },
    };
}

const db = createMemoryDb();

const guildA = fakeGuild('111111111111111111', '𝐑𝐀𝐙𝐄・𝐄𝐒𝐏', 1284);
const guildB = fakeGuild('222222222222222222', 'Raze Gaming', 356);

const client = {
    guilds: { cache: new Map([[guildA.id, guildA], [guildB.id, guildB]]) },
    ws: { ping: 42 },
    isReady: () => true,
    commands: new Map(Array.from({ length: 87 }, (_, i) => [`cmd${i}`, {}])),
    user: { id: 'bot', tag: 'raze • system#0001' },
    config: { bot: { clientId: 'demo-client-id', shop: { currencySymbol: 'coin', items: [
        { id: 'coffee', name: 'قهوة', description: 'مشروب دافئ يعطيك دفعة صغيرة', price: 50, icon: 'cup' },
        { id: 'pickaxe', name: 'معول حديدي', description: 'أداة تعدين أسرع', price: 800, icon: 'tool' },
        { id: 'vip-role', name: 'رتبة ملونة', description: 'رتبة مميزة باسم ولون من اختيارك', price: 5000, icon: 'tag' },
    ] } } },
    db,
};

// Seed demo data.
await db.set('guild:111111111111111111:ticketpanel', { title: 'RAZE SUPPORT', description: 'Pick a type below to open a ticket.', types: [{ label: 'Clan', emoji: '🛡️', description: 'Join the clan', categoryId: '', staffRoleId: 'r1' }, { label: 'Help and support', emoji: '🎧', description: 'Get help from staff' }] });
await db.set('guild:111111111111111111:config', {
    prefix: '!',
    welcomeChannel: '1175823940172841061',
    welcomeMessage: 'أهلاً {user} في {server}!',
    autoRole: '1175823940172841062',
    modRole: '1175823940172841063',
    dmOnClose: true,
});

await db.set('moderation_cases_list_111111111111111111', [
    { caseId: 42, type: 'Member Banned', userTag: 'spammer#1234', reason: 'سبام متكرر في القنوات العامة', timestamp: Date.now() - 86400000 },
    { caseId: 41, type: 'User Warned', userTag: 'newbie#5555', reason: 'كلام غير لائق', timestamp: Date.now() - 2 * 86400000 },
    { caseId: 40, type: 'Member Timed Out', userTag: 'troll#9999', reason: 'إزعاج في الرومات الصوتية', timestamp: Date.now() - 3 * 86400000 },
]);

const now = Date.now();
await db.set('guild:111111111111111111:leveling:users:1001', { xp: 4820, level: 12 });
await db.set('guild:111111111111111111:leveling:users:1002', { xp: 3310, level: 10 });
await db.set('guild:111111111111111111:leveling:users:1003', { xp: 1975, level: 7 });
await db.set('guild:111111111111111111:economy:1001', { wallet: 1250, bank: 9000 });
await db.set('guild:111111111111111111:economy:1002', { wallet: 780, bank: 4200 });
await db.set('guild:111111111111111111:giveaway:abc123', { prize: 'نيترو كلاسيك شهر', winnerCount: 1, endsAt: now + 3600_000, ended: false });
await db.set('guild:111111111111111111:giveaway:def456', { prize: 'رتبة VIP لمدة أسبوع', winnerCount: 3, endsAt: now + 7200_000, ended: false });

const app = express();
app.get('/health', (_req, res) => res.json({ status: 'healthy', dev: true }));
mountDashboard(app, client);

const port = Number(process.env.PORT || 3000);
app.listen(port, '0.0.0.0', () => {
    console.log(`Dev dashboard on http://localhost:${port}`);
});
