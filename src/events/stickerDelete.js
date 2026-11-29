import { Events } from 'discord.js';
import { logAudit, v, userLine } from '../services/auditLogHelper.js';

export default {
  name: Events.GuildStickerDelete,
  once: false,

  async execute(...args) {
    const [x, client] = args;
    if (!x.guild) return;
    await logAudit(client, x.guild.id, 'sticker.delete', '➖ Sticker removed', [`**Name:** ${x.name}`, `**ID:** \`${x.id}\``]);
  },
};
