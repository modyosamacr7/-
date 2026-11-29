import { Events } from 'discord.js';
import { logAudit, v, userLine } from '../services/auditLogHelper.js';

export default {
  name: Events.GuildUpdate,
  once: false,

  async execute(...args) {
    const [oldG, newG, client] = args;
    const ch = [];
    if (oldG.name !== newG.name) ch.push(`**Name:** ${v(oldG.name)} → ${v(newG.name)}`);
    if (oldG.icon !== newG.icon) ch.push('**Icon:** changed');
    if (oldG.banner !== newG.banner) ch.push('**Banner:** changed');
    if (oldG.description !== newG.description) ch.push(`**Description:** ${v(oldG.description)} → ${v(newG.description)}`);
    if (oldG.verificationLevel !== newG.verificationLevel) ch.push(`**Verification level:** ${oldG.verificationLevel} → ${newG.verificationLevel}`);
    if (oldG.explicitContentFilter !== newG.explicitContentFilter) ch.push(`**Content filter:** ${oldG.explicitContentFilter} → ${newG.explicitContentFilter}`);
    if (oldG.afkChannelId !== newG.afkChannelId) ch.push(`**AFK channel:** ${oldG.afkChannelId ? `<#${oldG.afkChannelId}>` : '*(none)*'} → ${newG.afkChannelId ? `<#${newG.afkChannelId}>` : '*(none)*'}`);
    if (oldG.systemChannelId !== newG.systemChannelId) ch.push(`**System channel:** ${oldG.systemChannelId ? `<#${oldG.systemChannelId}>` : '*(none)*'} → ${newG.systemChannelId ? `<#${newG.systemChannelId}>` : '*(none)*'}`);
    if (oldG.ownerId !== newG.ownerId) ch.push(`**Owner:** <@${oldG.ownerId}> → <@${newG.ownerId}>`);
    if (!ch.length) return;
    await logAudit(client, newG.id, 'server.update', '⚙️ Server settings updated', ch);
  },
};
