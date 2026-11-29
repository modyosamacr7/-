import { Events } from 'discord.js';
import { logAudit, v, userLine } from '../services/auditLogHelper.js';

export default {
  name: Events.InviteCreate,
  once: false,

  async execute(...args) {
    const [inv, client] = args;
    if (!inv.guild) return;
    await logAudit(client, inv.guild.id, 'invite.create', '🔗 Invite created', [
      `**Code:** \`${inv.code}\``,
      `**By:** ${userLine(inv.inviter)}`,
      `**Channel:** ${inv.channel ? inv.channel.toString() : '-'}`,
      `**Max uses:** ${inv.maxUses || 'unlimited'}`,
      `**Expires:** ${inv.maxAge ? `after ${Math.round(inv.maxAge / 3600)}h` : 'never'}`,
    ]);
  },
};
