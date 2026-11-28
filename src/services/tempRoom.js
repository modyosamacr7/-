// tempRoom.js — control panel and actions for temporary voice rooms (Join to Create).
import {
    ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder, ModalBuilder,
    TextInputBuilder, TextInputStyle, UserSelectMenuBuilder, MessageFlags,
} from 'discord.js';
import { getJoinToCreateConfig, saveJoinToCreateConfig, formatChannelName } from '../utils/database.js';

const COLOR = 0x3b82f6;

const EN = {
    title: 'Room control', lines: ['Room owner: <@ID>', 'These buttons control this room. Only the room owner can use them.', '', '**Lock / Unlock:** stop or allow people joining.', '**Hide / Show:** hide the room from the channel list or show it.', '**Name / Limit / Bitrate:** rename the room, set max members or audio quality.', '**Allow / Ban / Kick:** pick a member from the list.', '**Transfer / Claim:** hand the room to someone or take it if the owner left.', '**Info:** owner and status.'],
    labels: { lock: 'Lock', unlock: 'Unlock', hide: 'Hide', show: 'Show', info: 'Info', name: 'Name', limit: 'Limit', bitrate: 'Bitrate', transfer: 'Transfer', claim: 'Claim room', allow: 'Allow user', ban: 'Ban user', kick: 'Kick' },
};

export function buildPanel(owner, lang = 'ar') {
    const en = lang === 'en';
    const embed = new EmbedBuilder()
        .setColor(COLOR)
        .setTitle(en ? EN.title : 'التحكم في الروم')
        .setDescription(en ? EN.lines.join('\n').replace('ID', owner.id) : [
            `صاحب الروم: <@${owner.id}>`,
            'الأزرار دي بتتحكم في الروم ده. صاحب الروم بس هو اللي يقدر يستخدمها.',
            '',
            '**قفل / فتح:** تمنع أو تسمح لأي حد يدخل.',
            '**إخفاء / إظهار:** الروم يختفي أو يظهر في قايمة القنوات.',
            '**الاسم / العدد / البيتريت:** غيّر اسم الروم أو أقصى عدد أو جودة الصوت.',
            '**اسمح / امنع / اطرد:** اختار عضو من القايمة.',
            '**نقل الملكية / استلم الروم:** سلّم الروم لحد تاني أو خده لو صاحبه خرج.',
            '**معلومات:** صاحب الروم وحالته.',
        ].join('\n'))
        .setFooter({ text: 'RAZE SYSTEM' });
    const EMO = { lock: '🔒', unlock: '🔓', hide: '👻', show: '👁️', info: 'ℹ️', name: '✏️', limit: '👥', bitrate: '🎚️', transfer: '🔁', claim: '👑', allow: '✅', ban: '⛔', kick: '🥾' };
    const b = (id, label, style = ButtonStyle.Secondary) =>
        new ButtonBuilder().setCustomId(`troom:${id}`).setLabel(en ? EN.labels[id] : label).setStyle(style).setEmoji(EMO[id]);
    const rows = [
        [b('lock', 'قفل'), b('unlock', 'فتح'), b('hide', 'إخفاء'), b('show', 'إظهار'), b('info', 'معلومات')],
        [b('name', 'الاسم'), b('limit', 'العدد'), b('bitrate', 'البيتريت'), b('transfer', 'نقل الملكية'), b('claim', 'استلم الروم', ButtonStyle.Primary)],
        [b('allow', 'اسمح لحد', ButtonStyle.Success), b('ban', 'امنع حد', ButtonStyle.Danger), b('kick', 'اطرد', ButtonStyle.Danger)],
    ].map((r) => new ActionRowBuilder().addComponents(r));
    return { embeds: [embed], components: rows };
}

async function reply(interaction, content) {
    const payload = { content, flags: MessageFlags.Ephemeral };
    if (interaction.deferred || interaction.replied) return interaction.followUp(payload).catch(() => {});
    return interaction.reply(payload).catch(() => {});
}

async function getRoom(interaction, client) {
    const channel = interaction.channel;
    if (!channel || channel.type !== 2) {
        await reply(interaction, 'الأزرار دي شغالة جوه الروم الصوتي المؤقت بس.');
        return null;
    }
    const config = await getJoinToCreateConfig(client, interaction.guildId);
    const info = config.temporaryChannels?.[channel.id];
    if (!info) {
        await reply(interaction, 'ده مش روم مؤقت.');
        return null;
    }
    return { channel, info, config };
}

function isOwner(interaction, info) {
    return String(info.ownerId) === interaction.user.id;
}

async function setOwner(client, channel, newOwner, config) {
    const guildId = channel.guild.id;
    const cfg = await getJoinToCreateConfig(client, guildId);
    const info = cfg.temporaryChannels?.[channel.id];
    if (!info) return;
    const old = info.ownerId;
    info.ownerId = newOwner.id;
    await saveJoinToCreateConfig(client, guildId, { temporaryChannels: cfg.temporaryChannels });
    if (old && old !== newOwner.id) await channel.permissionOverwrites.delete(old).catch(() => {});
    await channel.permissionOverwrites.edit(newOwner.id, { Connect: true, Speak: true, ViewChannel: true, PrioritySpeaker: true, MoveMembers: true }).catch(() => {});
    const opts = cfg.channelOptions?.[info.triggerChannelId] || {};
    const template = opts.nameTemplate || cfg.channelNameTemplate || "{username}'s Room";
    const name = formatChannelName(template, {
        username: newOwner.user.username, userTag: newOwner.user.tag, displayName: newOwner.displayName,
        guildName: channel.guild.name, channelName: channel.name,
    });
    await channel.setName(String(name).slice(0, 100) || 'Voice Room').catch(() => {});
}

function modal(id, title, label, placeholder) {
    return new ModalBuilder().setCustomId(id).setTitle(title).addComponents(
        new ActionRowBuilder().addComponents(
            new TextInputBuilder().setCustomId('v').setLabel(label).setPlaceholder(placeholder || '').setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(100),
        ),
    );
}

export async function handleButton(interaction, client, args) {
    const action = args?.[0] || interaction.customId.split(':')[1];
    const room = await getRoom(interaction, client);
    if (!room) return;
    const { channel, info } = room;
    const guild = interaction.guild;

    if (action === 'info') {
        const everyone = channel.permissionOverwrites.cache.get(guild.id);
        const locked = everyone?.deny.has('Connect');
        const hidden = everyone?.deny.has('ViewChannel');
        const embed = new EmbedBuilder().setColor(COLOR).setTitle('معلومات الروم').addFields(
            { name: 'صاحب الروم', value: `<@${info.ownerId}>`, inline: true },
            { name: 'الحالة', value: `${locked ? 'مقفول' : 'مفتوح'} / ${hidden ? 'مخفي' : 'ظاهر'}`, inline: true },
            { name: 'العدد', value: channel.userLimit ? String(channel.userLimit) : 'مفتوح', inline: true },
            { name: 'البيتريت', value: `${Math.round(channel.bitrate / 1000)} kbps`, inline: true },
            { name: 'الموجودين', value: String(channel.members.size), inline: true },
        );
        return interaction.reply({ embeds: [embed], flags: MessageFlags.Ephemeral }).catch(() => {});
    }

    if (action === 'claim') {
        if (isOwner(interaction, info)) return reply(interaction, 'انت صاحب الروم أصلاً.');
        if (interaction.member.voice?.channelId !== channel.id) return reply(interaction, 'لازم تكون جوه الروم.');
        if (channel.members.has(info.ownerId)) return reply(interaction, 'صاحب الروم لسه جواه.');
        await setOwner(client, channel, interaction.member, room.config);
        return reply(interaction, 'بقيت انت صاحب الروم.');
    }

    if (!isOwner(interaction, info)) return reply(interaction, 'صاحب الروم بس يقدر يستخدم الزرار ده.');

    try {
        switch (action) {
            case 'lock': await channel.permissionOverwrites.edit(guild.id, { Connect: false }); return reply(interaction, 'الروم اتقفل.');
            case 'unlock': await channel.permissionOverwrites.edit(guild.id, { Connect: true }); return reply(interaction, 'الروم اتفتح.');
            case 'hide': await channel.permissionOverwrites.edit(guild.id, { ViewChannel: false }); return reply(interaction, 'الروم اتخفى.');
            case 'show': await channel.permissionOverwrites.edit(guild.id, { ViewChannel: null }); return reply(interaction, 'الروم ظهر تاني.');
            case 'name': return interaction.showModal(modal(`troommodal:name:${channel.id}`, 'اسم الروم', 'الاسم الجديد', 'مثال: روم الشباب'));
            case 'limit': return interaction.showModal(modal(`troommodal:limit:${channel.id}`, 'عدد الأعضاء', 'من 0 إلى 99 (0 = مفتوح)', '0'));
            case 'bitrate': return interaction.showModal(modal(`troommodal:bitrate:${channel.id}`, 'جودة الصوت', 'بالـ kbps (8 إلى 96)', '64'));
            case 'allow': case 'ban': case 'kick': case 'transfer': {
                const labels = { allow: 'اختار العضو اللي تسمحله يدخل', ban: 'اختار العضو اللي تمنعه', kick: 'اختار العضو اللي تطرده', transfer: 'اختار صاحب الروم الجديد' };
                const menu = new UserSelectMenuBuilder().setCustomId(`troomsel:${action}:${channel.id}`).setPlaceholder(labels[action]).setMinValues(1).setMaxValues(1);
                return interaction.reply({ content: labels[action], components: [new ActionRowBuilder().addComponents(menu)], flags: MessageFlags.Ephemeral }).catch(() => {});
            }
            default: return reply(interaction, 'زرار غير معروف.');
        }
    } catch {
        return reply(interaction, 'معرفتش أنفذ الأمر. اتأكد إن البوت معاه صلاحية إدارة القنوات.');
    }
}

export async function handleModal(interaction, client, args) {
    const [kind, channelId] = args;
    const channel = interaction.guild?.channels.cache.get(channelId);
    const config = await getJoinToCreateConfig(client, interaction.guildId);
    const info = config.temporaryChannels?.[channelId];
    if (!channel || !info || !isOwner(interaction, info)) return reply(interaction, 'مش متاح.');
    const v = interaction.fields.getTextInputValue('v').trim();
    try {
        if (kind === 'name') {
            await channel.setName(v.replace(/\s+/g, ' ').slice(0, 100) || 'Voice Room');
            return reply(interaction, 'اتغير الاسم.');
        }
        const n = parseInt(v, 10);
        if (!Number.isFinite(n)) return reply(interaction, 'اكتب رقم.');
        if (kind === 'limit') {
            await channel.setUserLimit(Math.max(0, Math.min(99, n)));
            return reply(interaction, 'اتغير العدد.');
        }
        const max = Math.floor((interaction.guild.maximumBitrate || 96000) / 1000);
        await channel.setBitrate(Math.max(8, Math.min(max, n)) * 1000);
        return reply(interaction, 'اتغيرت جودة الصوت.');
    } catch {
        return reply(interaction, 'معرفتش أنفذ الأمر.');
    }
}

export async function handleUserSelect(interaction, client, args) {
    const [action, channelId] = args;
    const channel = interaction.guild?.channels.cache.get(channelId);
    const config = await getJoinToCreateConfig(client, interaction.guildId);
    const info = config.temporaryChannels?.[channelId];
    if (!channel || !info || !isOwner(interaction, info)) return interaction.update({ content: 'مش متاح.', components: [] }).catch(() => {});
    const targetId = interaction.values[0];
    const member = await interaction.guild.members.fetch(targetId).catch(() => null);
    const done = (m) => interaction.update({ content: m, components: [] }).catch(() => {});
    if (!member) return done('العضو مش موجود.');
    if (targetId === interaction.user.id && action !== 'allow') return done('مينفعش تعملها على نفسك.');
    if (member.user.bot) return done('مينفعش على بوت.');
    try {
        if (action === 'allow') {
            await channel.permissionOverwrites.edit(targetId, { Connect: true, ViewChannel: true });
            return done(`<@${targetId}> يقدر يدخل دلوقتي.`);
        }
        if (action === 'ban') {
            await channel.permissionOverwrites.edit(targetId, { Connect: false, ViewChannel: false });
            if (member.voice?.channelId === channel.id) await member.voice.disconnect().catch(() => {});
            return done(`<@${targetId}> اتمنع من الروم.`);
        }
        if (action === 'kick') {
            if (member.voice?.channelId !== channel.id) return done('العضو مش في الروم.');
            await member.voice.disconnect();
            return done(`<@${targetId}> اتطرد من الروم.`);
        }
        if (action === 'transfer') {
            await setOwner(client, channel, member, config);
            return done(`<@${targetId}> بقى صاحب الروم.`);
        }
    } catch {
        return done('معرفتش أنفذ الأمر.');
    }
    return done('زرار غير معروف.');
}
