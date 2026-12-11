// tournament.js — tournament registration: forms stored per guild, Discord modal entry,
// entries forwarded to a chosen channel. Minimal data: name, phone, country, extras, Discord id.
import {
    ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder,
    TextInputBuilder, TextInputStyle, MessageFlags, LabelBuilder, StringSelectMenuBuilder, FileUploadBuilder, AttachmentBuilder,
} from 'discord.js';
import { getGuildLook } from '../utils/guildLook.js';

const key = (guildId) => `guild:${guildId}:tournaments`;
const MAX_TOURNAMENTS = 25;

export const COUNTRIES = [
    ['eg', 'مصر', 'Egypt'], ['sa', 'السعودية', 'Saudi Arabia'], ['ae', 'الإمارات', 'UAE'], ['kw', 'الكويت', 'Kuwait'],
    ['qa', 'قطر', 'Qatar'], ['bh', 'البحرين', 'Bahrain'], ['om', 'عمان', 'Oman'], ['ye', 'اليمن', 'Yemen'],
    ['iq', 'العراق', 'Iraq'], ['sy', 'سوريا', 'Syria'], ['lb', 'لبنان', 'Lebanon'], ['jo', 'الأردن', 'Jordan'],
    ['ps', 'فلسطين', 'Palestine'], ['sd', 'السودان', 'Sudan'], ['ly', 'ليبيا', 'Libya'], ['tn', 'تونس', 'Tunisia'],
    ['dz', 'الجزائر', 'Algeria'], ['ma', 'المغرب', 'Morocco'], ['mr', 'موريتانيا', 'Mauritania'], ['so', 'الصومال', 'Somalia'],
    ['dj', 'جيبوتي', 'Djibouti'], ['km', 'جزر القمر', 'Comoros'],
];
const T = {
    ar: { uid: 'معرف اللاعب / UID', country: 'الدولة', pick: 'اختار دولتك', shot: 'صورة حساب اللعبة', register: 'سجّل الآن', closed: 'التسجيل مقفول.', full: 'العدد اكتمل.', dup: 'انت مسجل قبل كده.', ok: 'تم تسجيلك. بالتوفيق!', badImg: 'لازم ترفع صورة (PNG أو JPG أو WEBP) أقل من 8 ميجا.', gone: 'البطولة دي مش متاحة.', modal: 'تسجيل في البطولة', entry: 'تسجيل جديد', user: 'حساب ديسكورد', max: 'الحد الأقصى' },
    en: { uid: 'Player ID / UID', country: 'Country', pick: 'Pick your country', shot: 'Game account screenshot', register: 'Register now', closed: 'Registration is closed.', full: 'Registration is full.', dup: 'You are already registered.', ok: 'You are registered. Good luck!', badImg: 'Upload an image (PNG, JPG or WEBP) under 8 MB.', gone: 'This tournament is not available.', modal: 'Tournament registration', entry: 'New registration', user: 'Discord account', max: 'Max entries' },
};
const countryName = (code, lang) => { const c = COUNTRIES.find((x) => x[0] === code); return c ? (lang === 'en' ? c[2] : c[1]) : code; };

export const countryLabel = (code, locale) => countryName(code, locale === 'en' ? 'en' : 'ar');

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

const dataBuf = (v, name) => {
    const m = /^data:image\/(jpeg|png);base64,([A-Za-z0-9+/=]+)$/.exec(String(v || ''));
    return m ? { attachment: Buffer.from(m[2], 'base64'), name: `${name}.${m[1] === 'jpeg' ? 'jpg' : 'png'}` } : null;
};

export function announcement(t, lang = 'ar') {
    const L = T[lang === 'en' ? 'en' : 'ar'];
    const color = /^#[0-9a-fA-F]{6}$/.test(String(t.color || '')) ? parseInt(t.color.slice(1), 16) : 0x3b82f6;
    const embed = new EmbedBuilder().setColor(color).setTitle(String(t.title).slice(0, 256));
    if (t.description) embed.setDescription(String(t.description).slice(0, 2000));
    if (t.max) embed.addFields({ name: L.max, value: String(t.max), inline: true });
    const files = [];
    const th = dataBuf(t.thumb, 'thumb'); if (th) { files.push(th); embed.setThumbnail(`attachment://${th.name}`); }
    const im = dataBuf(t.image, 'banner'); if (im) { files.push(im); embed.setImage(`attachment://${im.name}`); }
    if (t.footer) {
        const fi = dataBuf(t.footerIcon, 'footer');
        if (fi) files.push(fi);
        embed.setFooter({ text: String(t.footer).slice(0, 2048), ...(fi ? { iconURL: `attachment://${fi.name}` } : {}) });
    }
    const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder().setCustomId(`tourn:reg:${t.id}`).setLabel(String(t.btnLabel || L.register).slice(0, 80)).setStyle(ButtonStyle.Primary),
    );
    return { embeds: [embed], components: [row], ...(files.length ? { files } : {}), allowedMentions: { parse: [] } };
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
    const en = look.lang === 'en';
    const lab = (label) => new LabelBuilder().setLabel(String(label).slice(0, 45));
    const txt = (cid, max = 100) => new TextInputBuilder().setCustomId(cid).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(max);
    const modal = new ModalBuilder().setCustomId(`tournmodal:${t.id}`).setTitle(L.modal)
        .addLabelComponents(
            lab(L.uid).setTextInputComponent(txt('uid', 40)),
            lab(L.country).setStringSelectMenuComponent(new StringSelectMenuBuilder().setCustomId('country').setPlaceholder(L.pick).setRequired(true)
                .addOptions(COUNTRIES.map((c) => ({ label: en ? c[2] : c[1], value: c[0] })))),
            lab(L.shot).setFileUploadComponent(new FileUploadBuilder().setCustomId('shot').setMinValues(1).setMaxValues(1).setRequired(true)),
            ...(t.extras || []).slice(0, 2).map((x, i) => lab(x).setTextInputComponent(txt(`x${i}`))),
        );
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
    const clean = (v) => String(v || '').replace(/[\r\n\t]+/g, ' ').trim().slice(0, 100);
    const lang = look.lang === 'en' ? 'en' : 'ar';
    const uid = clean(interaction.fields.getTextInputValue('uid'));
    const code = (interaction.fields.getStringSelectValues('country') || [])[0];
    const file = interaction.fields.getUploadedFiles('shot', false)?.first?.();
    if (!uid || !COUNTRIES.some((c) => c[0] === code)) return reply(interaction, L.gone);
    if (!file || !/^image\/(png|jpe?g|webp)/i.test(file.contentType || '') || (file.size || 0) > 8 * 1024 * 1024) return reply(interaction, L.badImg);
    await interaction.deferReply({ flags: MessageFlags.Ephemeral }).catch(() => {});
    const entry = {
        userId: interaction.user.id,
        tag: interaction.user.tag,
        uid,
        country: code,
        image: null,
        extras: (t.extras || []).slice(0, 2).map((_, i) => clean(interaction.fields.getTextInputValue(`x${i}`))),
        at: Date.now(),
    };
    let posted = false;
    try {
        const ch = interaction.guild.channels.cache.get(t.entriesChannelId);
        if (ch?.isTextBased()) {
            const ext = (file.name || 'shot.png').split('.').pop().replace(/[^a-z0-9]/gi, '').slice(0, 5) || 'png';
            const fname = `entry-${t.entries.length + 1}.${ext}`;
            const embed = new EmbedBuilder().setColor(0x22c55e).setTitle(`${L.entry} #${t.entries.length + 1} - ${t.title}`.slice(0, 256))
                .addFields(
                    { name: L.uid, value: `\`${uid}\``, inline: true },
                    { name: L.country, value: countryName(code, lang), inline: true },
                    { name: L.user, value: `<@${entry.userId}>`, inline: false },
                    ...(t.extras || []).slice(0, 2).map((lab, i) => ({ name: String(lab).slice(0, 256), value: entry.extras[i] || '-', inline: true })),
                )
                .setImage(`attachment://${fname}`);
            const msg = await ch.send({ embeds: [embed], files: [new AttachmentBuilder(file.url, { name: fname })], allowedMentions: { parse: [] } });
            entry.image = msg.attachments.first()?.url || null;
            posted = true;
        }
    } catch { /* handled below */ }
    t.entries.push(entry);
    await saveTournaments(client, interaction.guildId, list);
    await interaction.editReply({ content: posted ? L.ok : `${L.ok}` }).catch(() => {});
}

export function toCsv(t) {
    const safe = (v) => {
        let s = String(v ?? '');
        if (/^[=+\-@]/.test(s)) s = `'${s}`;
        return `"${s.replace(/"/g, '""')}"`;
    };
    const ex = (t.extras || []).slice(0, 2);
    const web = t.entries.some((e) => e.team || e.captain || e.source);
    const head = ['#', ...(web ? ['Team', 'Captain'] : []), 'Player ID / UID', 'Country', ...ex, 'Discord ID', 'Discord tag', 'Screenshot URL', 'Registered at', ...(web ? ['Source'] : [])];
    const rows = t.entries.map((e, i) => [
        i + 1,
        ...(web ? [e.team || '', e.captain || ''] : []),
        e.uid,
        countryName(e.country, 'en'),
        ...ex.map((_, k) => e.extras?.[k] || ''),
        e.userId,
        e.tag,
        e.image || '',
        new Date(e.at).toISOString(),
        ...(web ? [e.source === 'web' ? 'web' : 'discord'] : []),
    ]);
    return '\uFEFF' + [head, ...rows].map((r) => r.map(safe).join(',')).join('\r\n');
}
