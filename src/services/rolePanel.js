// rolePanel.js — "get roles" panels: an embed with coloured buttons. Each button toggles a role.
// Config lives in the DB per guild. Buttons use customId "rzrole:<panelId>:<index>" so they survive restarts.
import { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, AttachmentBuilder, MessageFlags } from 'discord.js';
import { getGuildLook } from '../utils/guildLook.js';
import { validEmoji } from './ticketPanel.js';

const key = (g) => `guild:${g}:rolepanels`;
export const MAX_BUTTONS = 25;
export const MAX_PANELS = 10;
export const STYLES = { blue: ButtonStyle.Primary, grey: ButtonStyle.Secondary, green: ButtonStyle.Success, red: ButtonStyle.Danger };

export async function loadPanels(client, guildId) {
    const raw = await client.db.get(key(guildId), null);
    const v = raw && raw.value !== undefined ? raw.value : raw;
    return v && Array.isArray(v.panels) ? v.panels : [];
}
export async function savePanels(client, guildId, panels) {
    await client.db.set(key(guildId), { panels });
}
export const newPanelId = () => Math.random().toString(36).slice(2, 10);

export function buildRolePanelMessage(panel, guild) {
    const client = guild.client;
    const buttons = (panel.buttons || []).slice(0, MAX_BUTTONS);
    const color = /^#[0-9a-f]{6}$/i.test(panel.color || '') ? parseInt(panel.color.slice(1), 16) : 0x3b82f6;
    const embed = new EmbedBuilder().setColor(color);
    if (panel.title) embed.setTitle(String(panel.title).slice(0, 256));
    if (panel.description) embed.setDescription(String(panel.description).slice(0, 4000));
    const footerText = String(panel.footer || guild.name || 'RAZE SYSTEM').slice(0, 200);
    const icon = guild.iconURL?.({ extension: 'png', size: 64 }) || client.user?.displayAvatarURL?.({ extension: 'png', size: 64 });
    embed.setFooter({ text: footerText, ...(icon ? { iconURL: icon } : {}) });
    const files = [];
    const m = /^data:image\/(png|jpeg);base64,(.+)$/.exec(panel.bannerData || '');
    if (m) {
        const name = `banner.${m[1] === 'jpeg' ? 'jpg' : 'png'}`;
        files.push(new AttachmentBuilder(Buffer.from(m[2], 'base64'), { name }));
        embed.setImage(`attachment://${name}`);
    } else if (/^https:\/\//i.test(panel.bannerUrl || '')) embed.setImage(panel.bannerUrl);
    const perRow = Math.min(5, Math.max(1, Number(panel.perRow) || 3));
    const rows = [];
    buttons.forEach((b, i) => {
        if (i % perRow === 0) rows.push(new ActionRowBuilder());
        const btn = new ButtonBuilder().setCustomId(`rzrole:${panel.id}:${i}`).setLabel(String(b.label || '?').slice(0, 80)).setStyle(STYLES[b.style] || ButtonStyle.Secondary);
        const em = validEmoji(b.emoji);
        if (em) btn.setEmoji(em);
        rows[rows.length - 1].addComponents(btn);
    });
    return { embeds: [embed], files, components: rows.slice(0, 5), allowedMentions: { parse: [] } };
}

export async function publishRolePanel(guild, panel) {
    const ch = guild.channels.cache.get(panel.channelId);
    if (!ch?.isTextBased()) throw new Error('channel');
    const payload = buildRolePanelMessage(panel, guild);
    if (panel.messageId && panel.messageChannelId === panel.channelId) {
        const old = await ch.messages.fetch(panel.messageId).catch(() => null);
        if (old) { await old.edit({ ...payload, attachments: [] }); return old.id; }
    }
    const msg = await ch.send(payload);
    return msg.id;
}

const M = {
    ar: {
        gone: 'الزر ده مش متاح دلوقتي.', norole: 'الرتبة دي اتمسحت من السيرفر.',
        high: 'مش قادر أدي الرتبة دي. لازم رتبة البوت تبقى فوقها وعنده صلاحية Manage Roles.',
        add: 'تم إعطاؤك رتبة', del: 'تم سحب الرتبة منك', fail: 'حصلت مشكلة. جرب تاني.',
    },
    en: {
        gone: 'This button is not available.', norole: 'That role no longer exists.',
        high: 'I cannot give this role. The bot role must be above it and have Manage Roles.',
        add: 'You got the role', del: 'Role removed', fail: 'Something went wrong. Try again.',
    },
};

export async function handleRoleButton(interaction, client, args) {
    const look = await getGuildLook(client, interaction.guildId).catch(() => ({}));
    const T = M[look?.lang === 'en' ? 'en' : 'ar'];
    const reply = (content) => interaction.reply({ content, flags: MessageFlags.Ephemeral }).catch(() => {});
    try {
        const panels = await loadPanels(client, interaction.guildId);
        const panel = panels.find((p) => p.id === args?.[0]);
        const btn = panel?.buttons?.[parseInt(args?.[1], 10)];
        if (!btn) return reply(T.gone);
        const role = interaction.guild.roles.cache.get(btn.roleId);
        if (!role) return reply(T.norole);
        if (!role.editable) return reply(T.high);
        const member = interaction.member;
        if (member.roles.cache.has(role.id)) {
            await member.roles.remove(role.id, 'Role panel');
            return reply(`➖ ${T.del}: ${role}`);
        }
        if (panel.mode === 'single') {
            const others = (panel.buttons || []).map((b) => b.roleId).filter((id) => id && id !== role.id && member.roles.cache.has(id));
            if (others.length) await member.roles.remove(others, 'Role panel (single choice)');
        }
        await member.roles.add(role.id, 'Role panel');
        return reply(`✅ ${T.add}: ${role}`);
    } catch (e) {
        client.logger?.warn?.('role panel click failed', { error: e?.message });
        return reply(T.fail);
    }
}
