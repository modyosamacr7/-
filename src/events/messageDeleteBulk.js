import { Events } from 'discord.js';
import { logAudit, v, userLine } from '../services/auditLogHelper.js';

export default {
  name: Events.MessageBulkDelete,
  once: false,

  async execute(...args) {
    const [msgs, channel, client] = args;
    if (!channel.guild) return;
    await logAudit(client, channel.guild.id, 'message.bulkdelete', '🗑️ Messages bulk deleted', [`**Count:** ${msgs.size}`, `**Channel:** ${channel.toString()}`], { channelId: channel.id });
  },
};
