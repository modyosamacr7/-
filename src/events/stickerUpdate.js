import { Events } from 'discord.js';
import { logAudit, v, userLine } from '../services/auditLogHelper.js';

export default {
  name: Events.GuildStickerUpdate,
  once: false,

  async execute(...args) {
    const [a, b, client] = args;
    if (!b.guild || a.name === b.name) return;
    await logAudit(client, b.guild.id, 'sticker.update', '🔄 Sticker renamed', [`**Name:** ${v(a.name)} → ${v(b.name)}`, `**ID:** \`${b.id}\``]);
  },
};
