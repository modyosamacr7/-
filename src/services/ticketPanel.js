// ticketPanel.js — ticket panel with a type dropdown. Config lives in the DB per guild;
// picking a type opens a reason form and creates a ticket via the normal ticket service.
import {
    ActionRowBuilder, StringSelectMenuBuilder, EmbedBuilder, ModalBuilder, TextInputBuilder, TextInputStyle,
    AttachmentBuilder, MessageFlags,
} from 'discord.js';
import { createTicket } from './ticket.js';
import { getGuildLook } from '../utils/guildLook.js';

const key = (g) => `guild:${g}:ticketpanel`;
export const MAX_TYPES = 10;
const EMOJI_RE = /^(<a?:\w{2,32}:\d{17,20}>|\p{Extended_Pictographic}[\p{Extended_Pictographic}\uFE0F\u200D]*|[\u{1F1E6}-\u{1F1FF}]{2})$/u;

export async function loadPanel(client, guildId) {
    const raw = await client.db.get(key(guildId), null);
    const v = raw && raw.value !== undefined ? raw.value : raw;
    return v && typeof v === 'object' ? v : { types: [] };
}
export async function savePanel(client, guildId, panel) {
    await client.db.set(key(guildId), panel);
}
export const validEmoji = (e) => (EMOJI_RE.test(String(e || '').trim()) ? String(e).trim() : '');

export function buildPanelMessage(panel, client) {
    const types = (panel.types || []).slice(0, MAX_TYPES);
    const lines = types.map((t) => `${t.emoji ? t.emoji + ' ' : ''}**${t.label}**${t.description ? ` \u2192 ${t.description}` : ''}`);
    const embed = new EmbedBuilder().setColor(/^#[0-9a-f]{6}$/i.test(panel.color || '') ? parseInt(panel.color.slice(1), 16) : 0x3b82f6)
        .setTitle(String(panel.title || 'Support').slice(0, 256))
        .setDescription([panel.description, lines.length ? '' : null, ...lines].filter((x) => x !== null && x !== undefined && x !== '' || x === '').join('\n').slice(0, 4000))
        .setAuthor({ name: 'RAZE \u30FB SYSTEM', iconURL: client.user?.displayAvatarURL?.() })
        .setThumbnail(client.user?.displayAvatarURL?.() || null)
        .setFooter({ text: String(panel.footer || 'RAZE SYSTEM').slice(0, 200) });
    const files = [];
    if (panel.bannerData && /^data:image\/(png|jpe?g|webp);base64,/.test(panel.bannerData)) {
        const m = panel.bannerData.match(/^data:image\/(png|jpe?g|webp);base64,(.+)$/);
        const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
        files.push(new AttachmentBuilder(Buffer.from(m[2], 'base64'), { name: `banner.${ext}` }));
        embed.setImage(`attachment://banner.${ext}`);
    } else if (/^https:\/\//i.test(panel.bannerUrl || '')) {
        embed.setImage(panel.bannerUrl);
    }
    const menu = new StringSelectMenuBuilder().setCustomId('tpanel:pick').setPlaceholder(String(panel.placeholder || 'Choose a ticket type').slice(0, 150))
        .addOptions(types.map((t, i) => {
            const o = { label: String(t.label).slice(0, 100), value: String(i), ...(t.description ? { description: String(t.description).slice(0, 100) } : {}) };
            const em = validEmoji(t.emoji);
            if (em) o.emoji = em;
            return o;
        }));
    return { embeds: [embed], files, components: [new ActionRowBuilder().addComponents(menu)], allowedMentions: { parse: [] } };
}

export async function publishPanel(guild, panel) {
    const ch = guild.channels.cache.get(panel.channelId);
    if (!ch?.isTextBased()) throw new Error('channel');
    const payload = buildPanelMessage(panel, guild.client);
    if (panel.messageId) {
        const old = await ch.messages.fetch(panel.messageId).catch(() => null);
        if (old) { await old.edit({ ...payload, attachments: [] }); return old.id; }
    }
    const msg = await ch.send(payload);
    return msg.id;
}

const msgs = {
    ar: { reason: 'سبب التذكرة', ph: 'اشرح مشكلتك...', title: 'فتح تذكرة', created: 'تم فتح تذكرتك:', gone: 'النوع ده مش متاح.' },
    en: { reason: 'Why are you opening this ticket?', ph: 'Describe your issue...', title: 'Open a ticket', created: 'Your ticket has been opened:', gone: 'This type is not available.' },
};

export async function handlePick(interaction, client) {
    const look = await getGuildLook(client, interaction.guildId);
    const M = msgs[look.lang === 'en' ? 'en' : 'ar'];
    const panel = await loadPanel(client, interaction.guildId);
    const idx = parseInt(interaction.values?.[0], 10);
    const type = panel.types?.[idx];
    // reset the dropdown so the same option can be chosen again
    if (!type) return interaction.reply({ content: M.gone, flags: MessageFlags.Ephemeral }).catch(() => {});
    const modal = new ModalBuilder().setCustomId(`tpanelmodal:${idx}`).setTitle(M.title.slice(0, 45)).addComponents(
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('reason').setLabel(M.reason.slice(0, 45)).setPlaceholder(M.ph).setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(1000)),
    );
    await interaction.showModal(modal).catch(() => {});
    // rebuild the dropdown so the same type can be picked again
    interaction.message?.edit({ components: buildPanelMessage(panel, client).components }).catch(() => {});
}

export async function handleModal(interaction, client, args) {
    const look = await getGuildLook(client, interaction.guildId);
    const M = msgs[look.lang === 'en' ? 'en' : 'ar'];
    await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
    const panel = await loadPanel(client, interaction.guildId);
    const type = panel.types?.[parseInt(args?.[0], 10)];
    if (!type) return interaction.editReply({ content: M.gone }).catch(() => {});
    try {
        const { channel } = await createTicket(interaction.guild, interaction.member, type.categoryId || null,
            interaction.fields.getTextInputValue('reason'), 'none', { staffRoleId: type.staffRoleId || null, typeLabel: type.label, typeEmoji: validEmoji(type.emoji) });
        await interaction.editReply({ content: `${M.created} ${channel}` }).catch(() => {});
    } catch (e) {
        await interaction.editReply({ content: String(e?.userMessage || e?.message || 'Could not create the ticket.').slice(0, 300) }).catch(() => {});
    }
}
