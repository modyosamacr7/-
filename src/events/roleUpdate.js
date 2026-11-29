import { Events, PermissionsBitField } from 'discord.js';
import { permDiff, permNames } from '../services/auditLogHelper.js';
import { logAudit, v, userLine } from '../services/auditLogHelper.js';

export default {
  name: Events.GuildRoleUpdate,
  once: false,

  async execute(...args) {
    const [oldR, newR, client] = args;
    if (!newR.guild) return;
    const lines = [`**Role:** ${newR.toString()}`, `**ID:** \`${newR.id}\``];
    const ch = [];
    if (oldR.name !== newR.name) ch.push(`**Name:** ${v(oldR.name)} → ${v(newR.name)}`);
    if (oldR.hexColor !== newR.hexColor) ch.push(`**Color:** ${oldR.hexColor} → ${newR.hexColor}`);
    if (oldR.hoist !== newR.hoist) ch.push(`**Show separately:** ${v(oldR.hoist)} → ${v(newR.hoist)}`);
    if (oldR.mentionable !== newR.mentionable) ch.push(`**Mentionable:** ${v(oldR.mentionable)} → ${v(newR.mentionable)}`);
    if (ch.length) await logAudit(client, newR.guild.id, 'role.update', '🔄 Role updated', [...lines, ...ch]);
    if (oldR.permissions.bitfield !== newR.permissions.bitfield) {
      const { added, removed } = permDiff(oldR.permissions.bitfield, newR.permissions.bitfield);
      const pl = [...lines];
      if (added) pl.push(`**Added:** ${permNames(PermissionsBitField, added)}`);
      if (removed) pl.push(`**Removed:** ${permNames(PermissionsBitField, removed)}`);
      await logAudit(client, newR.guild.id, 'permissions.update', '🔐 Role permissions changed', pl);
    }
  },
};
