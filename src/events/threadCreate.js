import { Events } from 'discord.js';
import { logAudit, v, userLine } from '../services/auditLogHelper.js';

export default {
  name: Events.ThreadCreate,
  once: false,

  async execute(...args) {
    const [t, , client] = args;
    if (!t.guild) return;
    await logAudit(client, t.guild.id, 'thread.create', '🧵 Thread created', [`**Thread:** ${t.toString()}`, `**Parent:** ${t.parent ? t.parent.toString() : '-'}`]);
  },
};
