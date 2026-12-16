// invite.js — the bot's public OAuth2 invite URL, shared by the dashboard and
// the public site so both point at exactly the same permissions.

import { getClientId } from './auth.js';

// Permissions the bot's commands actually use (grounded in src/commands):
// ManageGuild, ManageChannels, ManageRoles, Kick/Ban/ModerateMembers,
// ManageMessages, ViewAuditLog, ViewChannel, SendMessages, EmbedLinks,
// AttachFiles, ReadMessageHistory, AddReactions, MentionEveryone,
// Connect, Speak, MoveMembers, PrioritySpeaker, ChangeNickname (per-guild identity).
export const BOT_PERMISSIONS = [
    0x20n, // ManageGuild
    0x10n, // ManageChannels
    0x10000000n, // ManageRoles
    0x2n, // KickMembers
    0x4n, // BanMembers
    0x10000000000n, // ModerateMembers (timeouts)
    0x2000n, // ManageMessages (purge)
    0x80n, // ViewAuditLog (cases)
    0x400n, // ViewChannel
    0x800n, // SendMessages
    0x4000n, // EmbedLinks
    0x8000n, // AttachFiles
    0x10000n, // ReadMessageHistory
    0x40n, // AddReactions
    0x20000n, // MentionEveryone (giveaways)
    0x100000n, // Connect (music)
    0x200000n, // Speak
    0x100n, // PrioritySpeaker
    0x1000000n, // MoveMembers
    0x4000000n, // ChangeNickname (per-guild bot identity)
].reduce((a, b) => a | b, 0n);

export function botInviteUrl() {
    const params = new URLSearchParams({
        client_id: String(getClientId()),
        permissions: BOT_PERMISSIONS.toString(),
        scope: 'bot applications.commands',
    });
    return `https://discord.com/oauth2/authorize?${params.toString()}`;
}
