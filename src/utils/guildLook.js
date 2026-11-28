// guildLook.js — per-server look & language (default embed color, language),
// carried through an interaction with AsyncLocalStorage so createEmbed can read it.
import { AsyncLocalStorage } from 'node:async_hooks';

export const lookStore = new AsyncLocalStorage();
const HEX = /^#[0-9a-fA-F]{6}$/;
const cache = new Map();

export const lookKey = (guildId) => `guild:${guildId}:look`;

export async function getGuildLook(client, guildId) {
    if (!guildId || !client?.db?.get) return {};
    const hit = cache.get(guildId);
    if (hit && Date.now() - hit.at < 30000) return hit.v;
    let v = {};
    try {
        const raw = await client.db.get(lookKey(guildId), null);
        const o = raw && raw.value !== undefined ? raw.value : raw;
        if (o && typeof o === 'object') v = { color: HEX.test(o.color || '') ? o.color : undefined, lang: o.lang === 'en' ? 'en' : 'ar' };
    } catch { /* keep default */ }
    cache.set(guildId, { at: Date.now(), v });
    return v;
}

export async function setGuildLook(client, guildId, look) {
    const cur = await getGuildLook(client, guildId);
    const next = { ...cur, ...look };
    await client.db.set(lookKey(guildId), next);
    cache.set(guildId, { at: Date.now(), v: next });
}

export function currentLook() {
    return lookStore.getStore() || {};
}
