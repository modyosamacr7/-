import { Events, AuditLogEvent } from 'discord.js';
import { logAudit, v, userLine } from '../services/auditLogHelper.js';

export default {
  name: Events.GuildMemberRemove,
  once: false,

  async execute(...args) {
    const [member, client] = args;
    if (!member.guild) return;
    let entry = null;
    try {
      const logs = await member.guild.fetchAuditLogs({ type: AuditLogEvent.MemberKick, limit: 5 });
      entry = logs.entries.find((e) => e.target?.id === member.id && Date.now() - e.createdTimestamp < 15000);
    } catch { return; }
    if (!entry || entry.executor?.id === client.user.id) return;
    await logAudit(client, member.guild.id, 'member.kick', '👢 Member kicked', [
      `**User:** ${userLine(member.user)}`,
      `**By:** ${userLine(entry.executor)}`,
      `**Reason:** ${v(entry.reason)}`,
    ], { userId: member.id });
  },
};
