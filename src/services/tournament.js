// tournament.js — tournament registration: forms stored per guild, Discord modal entry,
// entries forwarded to a chosen channel. Minimal data: name, phone, country, extras, Discord id.
import {
    ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder,
    TextInputBuilder, TextInputStyle, MessageFlags,
} from 'discord.js';
import { getGuildLook } from '../utils/guildLook.js';

const key = (guildId) => `guild:${guildId}:tournaments`;
const MAX_TOURNAMENTS = 25;

const T = {
    ar: { name: 'الاسم', phone: 'رقم الهاتف', country: 'الدولة', register: 'سجّل الآن', closed: 'التسجيل مقفول.', full: 'العدد اكتمل.', dup: 'انت مسجل قبل كده.', ok: 'تم تسجيلك. بالتوفيق!', bad: 'رقم الهاتف مش صحيح.', gone: 'البطولة دي مش متاحة.', modal: 'تسجيل في البطولة', entry: 'تسجيل جديد', user: 'حساب ديسكورد', count: 'الرقم', entries: 'المسجلين', max: 'الحد الأقصى' },
    en: { name: 'Name', phone: 'Phone number', country: 'Country', register: 'Register now', closed: 'Registration is closed.', full: 'Registration is full.', dup: 'You are already registered.', ok: 'You are registered. Good luck!', bad: 'That phone number is not valid.', gone: 'This tournament is not available.', modal: 'Tournament registration', entry: 'New registration', user: 'Discord account', count: 'No.', entries: 'Entries', max: 'Max entries' },
};

export async function loadTournaments(client, guildId) {
    const raw = await client.db.get(key(guildId), null);
    const v = raw && raw.value !== undefined ? raw.value : raw;
    return Array.isArray(v?.list) ? v.list : [];
}
export async function saveTournaments(client, guildId, list) {
    await client.db.set(key(guildId), { list });
}

export function newId() {
    return Math.random().toString(36).slice(2, 8);
}

export function announcement(t, lang = 'ar') {
    const L = T[lang === 'en' ? 'en' : 'ar'];
    const embed = new EmbedBuilder().setColor(0x3b82f6).setTitle(String(t.title).slice(0, 256));
    if (t.description) embed.setDescription(String(t.description).slice(0, 2000));
    if (t.max) embed.addFields({ name: L.max, value: String(t.max), inline: true });
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`tourn:reg:${t.id}`).setLabel(L.register).setStyle(ButtonStyle.Primary),
    );
    return { embeds: [embed], components: [row], allowedMentions: { parse: [] } };
}

async function reply(interaction, content) {
    const p = { content, flags: MessageFlags.Ephemeral };
    return (interaction.deferred || interaction.replied ? interaction.followUp(p) : interaction.reply(p)).catch(() => {});
}

export async function handleRegisterButton(interaction, client, args) {
    const id = args?.[1];
    const look = await getGuildLook(client, interaction.guildId);
    const L = T[look.lang === 'en' ? 'en' : 'ar'];
    const list = await loadTournaments(client, interaction.guildId);
    const t = list.find((x) => x.id === id);
    if (!t) return reply(interaction, L.gone);
    if (!t.open) return reply(interaction, L.closed);
    if (t.max && t.entries.length >= t.max) return reply(interaction, L.full);
    if (t.entries.some((e) => e.userId === interaction.user.id)) return reply(interaction, L.dup);
    const inp = (cid, label, style = TextInputStyle.Short) =>
        new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId(cid).setLabel(String(label).slice(0, 45)).setStyle(style).setRequired(true).setMaxLength(100));
    const modal = new ModalBuilder().setCustomId(`tournmodal:${t.id}`).setTitle(L.modal)
        .addComponents(inp('name', L.name), inp('phone', L.phone), inp('country', L.country), ...(t.extras || []).slice(0, 2).map((x, i) => inp(`x${i}`, x)));
    return interaction.showModal(modal).catch(() => {});
}

export async function handleRegisterModal(interaction, client, args) {
    const id = args?.[0];
    const look = await getGuildLook(client, interaction.guildId);
    const L = T[look.lang === 'en' ? 'en' : 'ar'];
    const list = await loadTournaments(client, interaction.guildId);
    const t = list.find((x) => x.id === id);
    if (!t) return reply(interaction, L.gone);
    if (!t.open) return reply(interaction, L.closed);
    if (t.max && t.entries.length >= t.max) return reply(interaction, L.full);
    if (t.entries.some((e) => e.userId === interaction.user.id)) return reply(interaction, L.dup);
    const clean = (s) => String(s || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 100);
    const phone = clean(interaction.fields.getTextInputValue('phone'));
    if (!/^\+?[0-9 ()\-]{6,20}$/.test(phone)) return reply(interaction, L.bad);
    const entry = {
        userId: interaction.user.id,
        tag: interaction.user.tag,
        name: clean(interaction.fields.getTextInputValue('name')),
        phone,
        country: clean(interaction.fields.getTextInputValue('country')),
        extras: (t.extras || []).slice(0, 2).map((_, i) => clean(interaction.fields.getTextInputValue(`x${i}`))),
        at: Date.now(),
    };
    t.entries.push(entry);
    await saveTournaments(client, interaction.guildId, list);
    await reply(interaction, L.ok);
    try {
        const ch = interaction.guild.channels.cache.get(t.entriesChannelId);
        if (ch?.isTextBased()) {
            const embed = new EmbedBuilder().setColor(0x22c55e).setTitle(`${L.entry} #${t.entries.length} - ${t.title}`.slice(0, 256))
                .addFields(
                    { name: L.name, value: entry.name || '-', inline: true },
                    { name: L.phone, value: entry.phone, inline: true },
                    { name: L.country, value: entry.country || '-', inline: true },
                    ...(t.extras || []).slice(0, 2).map((lab, i) => ({ name: String(lab).slice(0, 256), value: entry.extras[i] || '-', inline: true })),
                    { name: L.user, value: `<@${entry.userId}> (${entry.userId})`, inline: false },
                );
            await ch.send({ embeds: [embed], allowedMentions: { parse: [] } });
        }
    } catch { /* entry is stored even if the channel post fails */ }
}

export function toCsv(t) {
    const safe = (v) => {
        let s = String(v ?? '');
        if (/^[=+\-@]/.test(s)) s = `'${s}`;
        return `"${s.replace(/"/g, '""')}"`;
    };
    const head = ['#', 'Name', 'Phone', 'Country', ...(t.extras || []).slice(0, 2), 'Discord ID', 'Discord tag', 'Registered at'];
    const rows = t.entries.map((e, i) => [i + 1, e.name, e.phone, e.country, ...(t.extras || []).slice(0, 2).map((_, k) => e.extras?.[k] || ''), e.userId, e.tag, new Date(e.at).toISOString()]);
    return '\uFEFF' + [head, ...rows].map((r) => r.map(safe).join(',')).join('\r\n');
}
