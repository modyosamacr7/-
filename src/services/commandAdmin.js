// commandAdmin.js — dashboard-managed commands:
//  * removed built-in commands (not registered with Discord until restored)
//  * custom commands per guild (registered as GUILD commands, so they do not use the 100 global slots)
import { SlashCommandBuilder, EmbedBuilder, MessageFlags } from 'discord.js';
import { logger } from '../utils/logger.js';

const unwrap = (raw) => (raw && raw.value !== undefined ? raw.value : raw);
const removedKey = 'bot:removedcommands';
const customKey = (g) => `guild:${g}:customcommands`;
export const MAX_CUSTOM = 25;
export const PROTECTED = new Set(['commands', 'configwizard', 'help']);
export const NAME_RE = /^[-_\p{L}\p{N}]{1,32}$/u;

export async function loadRemoved(client) {
    const v = unwrap(await client.db.get(removedKey, null));
    return Array.isArray(v) ? v.map(String) : [];
}
export async function saveRemoved(client, list) {
    await client.db.set(removedKey, [...new Set(list)]);
    client.removedCommands = new Set(list);
}
export async function loadCustom(client, guildId) {
    const v = unwrap(await client.db.get(customKey(guildId), null));
    return Array.isArray(v) ? v : [];
}
export async function saveCustom(client, guildId, list) {
    await client.db.set(customKey(guildId), list);
}

// "ban" -> "/ban user [reason]" built from the registered option list
export function usageOf(json, subName = null) {
    const opts = subName ? (json.options || []).find((o) => o.type === 1 && o.name === subName)?.options || [] : (json.options || []).filter((o) => o.type !== 1 && o.type !== 2);
    const parts = opts.map((o) => (o.required ? `<${o.name}>` : `[${o.name}]`));
    return `/${json.name}${subName ? ' ' + subName : ''}${parts.length ? ' ' + parts.join(' ') : ''}`;
}

function stubFor(c) {
    const data = new SlashCommandBuilder().setName(c.name).setDescription(String(c.description || c.name).slice(0, 100)).setDMPermission(false);
    return { data, category: 'Fun', custom: true, execute: handleCustom };
}

export async function handleCustom(interaction, _config, client) {
    const list = await loadCustom(client, interaction.guildId);
    const c = list.find((x) => x.name === interaction.commandName);
    if (!c) return interaction.reply({ content: 'الأمر ده اتمسح. | This command was removed.', flags: MessageFlags.Ephemeral });
    if (c.roleId && !interaction.member?.roles?.cache?.has(c.roleId) && !interaction.memberPermissions?.has('Administrator')) {
        return interaction.reply({ content: 'الأمر ده مش متاح لرتبتك. | You cannot use this command.', flags: MessageFlags.Ephemeral });
    }
    const fill = (s) => String(s || '').replaceAll('{user}', `${interaction.user}`).replaceAll('{server}', interaction.guild?.name || '').replaceAll('{channel}', `${interaction.channel}`);
    const payload = { allowedMentions: { parse: [] } };
    if (c.embed) {
        const e = new EmbedBuilder().setColor(/^#[0-9a-f]{6}$/i.test(c.color || '') ? parseInt(c.color.slice(1), 16) : 0x3b82f6).setDescription(fill(c.reply).slice(0, 4000) || '\u200b');
        if (c.title) e.setTitle(fill(c.title).slice(0, 256));
        e.setFooter({ text: interaction.guild?.name || 'RAZE SYSTEM' });
        payload.embeds = [e];
    } else payload.content = fill(c.reply).slice(0, 2000) || '\u200b';
    if (c.private) payload.flags = MessageFlags.Ephemeral;
    return interaction.reply(payload);
}

// Registers stubs in client.commands and pushes the guild's custom commands to Discord.
export async function syncCustom(client, guildId) {
    const list = await loadCustom(client, guildId);
    for (const c of list) if (!client.commands.has(c.name)) client.commands.set(c.name, stubFor(c));
    const clientId = client.config?.bot?.clientId || client.user?.id;
    if (!clientId || !client.rest) return false;
    const body = list.map((c) => new SlashCommandBuilder().setName(c.name).setDescription(String(c.description || c.name).slice(0, 100)).setDMPermission(false).toJSON());
    await client.rest.put(`/applications/${clientId}/guilds/${guildId}/commands`, { body });
    return true;
}

export async function syncAllCustom(client) {
    for (const g of client.guilds.cache.values()) {
        try {
            const list = await loadCustom(client, g.id);
            if (list.length) await syncCustom(client, g.id);
        } catch (e) { logger.warn(`custom command sync failed for ${g.id}: ${e?.message}`); }
    }
}
