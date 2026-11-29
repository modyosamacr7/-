import { Events } from 'discord.js';
import { logAudit, v, userLine } from '../services/auditLogHelper.js';

export default {
  name: Events.ChannelUpdate,
  once: false,

  async execute(...args) {
    const [oldC, newC, client] = args;
    if (!newC.guild) return;
    const lines = [`**Channel:** ${newC.toString()}`, `**ID:** \`${newC.id}\``];
    const ch = [];
    if (oldC.name !== newC.name) ch.push(`**Name:** ${v(oldC.name)} → ${v(newC.name)}`);
    if (oldC.topic !== newC.topic) ch.push(`**Topic:** ${v(oldC.topic)} → ${v(newC.topic)}`);
    if (oldC.nsfw !== newC.nsfw) ch.push(`**NSFW:** ${v(oldC.nsfw)} → ${v(newC.nsfw)}`);
    if (oldC.rateLimitPerUser !== newC.rateLimitPerUser) ch.push(`**Slowmode:** ${v(oldC.rateLimitPerUser)}s → ${v(newC.rateLimitPerUser)}s`);
    if (oldC.parentId !== newC.parentId) ch.push(`**Category:** ${oldC.parent?.name ?? '*(none)*'} → ${newC.parent?.name ?? '*(none)*'}`);
    if (oldC.bitrate !== newC.bitrate) ch.push(`**Bitrate:** ${v(oldC.bitrate)} → ${v(newC.bitrate)}`);
    if (oldC.userLimit !== newC.userLimit) ch.push(`**User limit:** ${v(oldC.userLimit)} → ${v(newC.userLimit)}`);
    if (ch.length) await logAudit(client, newC.guild.id, 'channel.update', '✏️ Channel updated', [...lines, ...ch], { channelId: newC.id });
    const ow = [];
    const ids = new Set([...(oldC.permissionOverwrites?.cache?.keys() ?? []), ...(newC.permissionOverwrites?.cache?.keys() ?? [])]);
    for (const id of ids) {
      const a = oldC.permissionOverwrites.cache.get(id);
      const b = newC.permissionOverwrites.cache.get(id);
      const who = (b ?? a).type === 0 ? (newC.guild.roles.cache.get(id)?.toString() ?? id) : `<@${id}>`;
      if (!a) ow.push(`➕ Overwrite added for ${who}`);
      else if (!b) ow.push(`➖ Overwrite removed for ${who}`);
      else if (a.allow.bitfield !== b.allow.bitfield || a.deny.bitfield !== b.deny.bitfield) ow.push(`🔄 Overwrite changed for ${who}`);
    }
    if (ow.length) await logAudit(client, newC.guild.id, 'permissions.update', '🔐 Channel permissions changed', [...lines, ...ow.slice(0, 15)], { channelId: newC.id });
  },
};
