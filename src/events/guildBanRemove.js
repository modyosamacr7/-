import { Events, AuditLogEvent } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.GuildBanRemove,
  once: false,

  async execute(ban) {
    try {
      const guild = ban.guild;
      if (!guild) return;
      let executor = null;
      try {
        const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanRemove, limit: 5 });
        const entry = logs.entries.find((e) => e.target?.id === ban.user.id && Date.now() - e.createdTimestamp < 15000);
        if (entry) executor = entry.executor;
      } catch { /* no audit log permission */ }
      if (executor?.id === ban.client.user.id) return;
      const lines = [
        `**User:** ${ban.user.toString()} (${ban.user.tag})`,
        `**ID:** \`${ban.user.id}\``,
      ];
      if (executor) lines.push(`**By:** ${executor.toString()}`);
      await logEvent({
        client: ban.client,
        guildId: guild.id,
        eventType: EVENT_TYPES.MEMBER_UNBAN,
        data: {
          title: '🔓 Member unbanned',
          lines,
          thumbnail: ban.user.displayAvatarURL?.({ dynamic: true }),
          userId: ban.user.id,
        },
      });
    } catch (error) {
      logger.error('Error in guildBanRemove event:', error);
    }
  },
};
