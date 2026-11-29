import { Events } from 'discord.js';
import { logAudit, v, userLine } from '../services/auditLogHelper.js';

export default {
  name: Events.InviteDelete,
  once: false,

  async execute(...args) {
    const [inv, client] = args;
    if (!inv.guild) return;
    await logAudit(client, inv.guild.id, 'invite.delete', '🔗 Invite deleted', [`**Code:** \`${inv.code}\``, `**Channel:** ${inv.channel ? inv.channel.toString() : '-'}`]);
  },
};
