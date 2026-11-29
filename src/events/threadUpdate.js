import { Events } from 'discord.js';
import { logAudit, v, userLine } from '../services/auditLogHelper.js';

export default {
  name: Events.ThreadUpdate,
  once: false,

  async execute(...args) {
    const [a, b, client] = args;
    if (!b.guild) return;
    const ch = [];
    if (a.name !== b.name) ch.push(`**Name:** ${v(a.name)} → ${v(b.name)}`);
    if (a.archived !== b.archived) ch.push(`**Archived:** ${v(a.archived)} → ${v(b.archived)}`);
    if (a.locked !== b.locked) ch.push(`**Locked:** ${v(a.locked)} → ${v(b.locked)}`);
    if (!ch.length) return;
    await logAudit(client, b.guild.id, 'thread.update', '🧵 Thread updated', [`**Thread:** ${b.toString()}`, ...ch]);
  },
};
