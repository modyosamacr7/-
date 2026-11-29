import { Events } from 'discord.js';
import { logAudit, v, userLine } from '../services/auditLogHelper.js';

export default {
  name: Events.VoiceStateUpdate,
  once: false,

  async execute(...args) {
    const [o, n, client] = args;
    const member = n.member ?? o.member;
    if (!member || member.user.bot) return;
    const base = [`**User:** ${userLine(member.user)}`];
    if (!o.channelId && n.channelId) await logAudit(client, n.guild.id, 'voice.join', '🔊 Joined voice', [...base, `**Channel:** ${n.channel}`], { userId: member.id });
    else if (o.channelId && !n.channelId) await logAudit(client, o.guild.id, 'voice.leave', '🔇 Left voice', [...base, `**Channel:** ${o.channel}`], { userId: member.id });
    else if (o.channelId && n.channelId && o.channelId !== n.channelId) await logAudit(client, n.guild.id, 'voice.move', '🔀 Moved voice channel', [...base, `**From:** ${o.channel}`, `**To:** ${n.channel}`], { userId: member.id });
  },
};
