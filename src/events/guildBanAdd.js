import { Events, AuditLogEvent } from 'discord.js';
import { logEvent, EVENT_TYPES } from '../services/loggingService.js';
import { logger } from '../utils/logger.js';

export default {
  name: Events.GuildBanAdd,
  once: false,

  async execute(ban) {
    try {
      const guild = ban.guild;
      if (!guild) return;
      let executor = null;
      let reason = ban.reason || null;
      try {
        const logs = await guild.fetchAuditLogs({ type: AuditLogEvent.MemberBanAdd, limit: 5 });
        const entry = logs.entries.find((e) => e.target?.id === ban.user.id && Date.now() - e.createdTimestamp < 15000);
        if (entry) { executor = entry.executor; reason = entry.reason || reason; }
      } catch { /* no audit log permission */ }
      // Bans made through the bot's own commands are already logged as moderation.ban.
      if (executor?.id === ban.client.user.id) return;
      const lines = [
        `**User:** ${ban.user.toString()} (${ban.user.tag})`,
        `**ID:** \`${ban.user.id}\``,
      ];
      if (executor) lines.push(`**By:** ${executor.toString()}`);
      lines.push(`**Reason:** ${reason || '*(none)*'}`);
      await logEvent({
        client: ban.client,
        guildId: guild.id,
        eventType: EVENT_TYPES.MEMBER_BAN,
        data: {
          title: '🔨 Member banned',
          lines,
          thumbnail: ban.user.displayAvatarURL?.({ dynamic: true }),
          userId: ban.user.id,
        },
      });
    } catch (error) {
      logger.error('Error in guildBanAdd event:', error);
    }
  },
};
