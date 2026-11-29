import { Events } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.GuildMemberUpdate,
  once: false,

  async execute(oldMember, newMember) {
    try {
      if (!newMember.guild || oldMember.partial) return;

      if (oldMember.nickname !== newMember.nickname) {
        await logEvent({
          client: newMember.client,
          guildId: newMember.guild.id,
          eventType: EVENT_TYPES.MEMBER_NAME_CHANGE,
          data: {
            title: 'Nickname changed',
            lines: [
              `**User:** ${newMember.user.toString()} (${newMember.user.tag})`,
              `**ID:** \`${newMember.user.id}\``,
              `**Before:** ${oldMember.nickname || '*(no nickname)*'}`,
              `**After:** ${newMember.nickname || '*(no nickname)*'}`,
            ],
            thumbnail: newMember.user.displayAvatarURL({ dynamic: true }),
            userId: newMember.user.id,
          }
        });

      }

      if (oldMember.communicationDisabledUntilTimestamp !== newMember.communicationDisabledUntilTimestamp) {
        const until = newMember.communicationDisabledUntilTimestamp;
        await logEvent({
          client: newMember.client,
          guildId: newMember.guild.id,
          eventType: 'member.timeout',
          data: {
            title: until && until > Date.now() ? '⏳ Member timed out' : '✅ Timeout removed',
            lines: [
              `**User:** ${newMember.user.toString()} (${newMember.user.tag})`,
              until && until > Date.now() ? `**Until:** <t:${Math.floor(until / 1000)}:F>` : '**Timeout:** removed',
            ],
            thumbnail: newMember.user.displayAvatarURL({ dynamic: true }),
            userId: newMember.user.id,
          },
        });
      }

      const added = newMember.roles.cache.filter((r) => !oldMember.roles.cache.has(r.id));
      const removed = oldMember.roles.cache.filter((r) => !newMember.roles.cache.has(r.id));
      if (added.size || removed.size) {
        const lines = [
          `**User:** ${newMember.user.toString()} (${newMember.user.tag})`,
          `**ID:** \`${newMember.user.id}\``,
        ];
        if (added.size) lines.push(`**Added:** ${added.map((r) => r.toString()).join(' ')}`);
        if (removed.size) lines.push(`**Removed:** ${removed.map((r) => r.toString()).join(' ')}`);
        await logEvent({
          client: newMember.client,
          guildId: newMember.guild.id,
          eventType: EVENT_TYPES.MEMBER_ROLES,
          data: {
            title: '🎭 Member roles changed',
            lines,
            thumbnail: newMember.user.displayAvatarURL({ dynamic: true }),
            userId: newMember.user.id,
          },
        });
      }
    } catch (error) {
      logger.error('Error in guildMemberUpdate event:', error);
    }
  }
};