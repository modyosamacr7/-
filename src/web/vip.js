// vip.js — VIP entitlement model for the dashboard.
//
// VIP status is stored inside the existing guild config under the `vip` key:
//   vip: { enabled: boolean, plan: string, grantedBy: string, grantedAt: number, note?: string }
// Payment gateways are intentionally out of scope for now; the platform admin
// (bot owner) grants and revokes VIP manually.

import { getGuildConfig, patchGuildConfig } from '../services/config/guildConfig.js';
import { isAdmin } from './auth.js';

// Feature gates. tier 'free' = available on the free plan, 'vip' = VIP only.
export const FEATURE_MATRIX = [
    { key: 'gate.basicModeration', tier: 'free' },
    { key: 'gate.basicTickets', tier: 'free' },
    { key: 'gate.basicWelcome', tier: 'free' },
    { key: 'gate.leveling', tier: 'free' },
    { key: 'gate.economyCore', tier: 'free' },
    { key: 'gate.basicGiveaways', tier: 'free' },
    { key: 'gate.basicMusic', tier: 'free' },
    { key: 'gate.basicLogging', tier: 'free' },
    { key: 'gate.massModeration', tier: 'vip' },
    { key: 'gate.multiTickets', tier: 'vip' },
    { key: 'gate.reactionRoles', tier: 'vip' },
    { key: 'gate.joinToCreate', tier: 'vip' },
    { key: 'gate.serverCounters', tier: 'vip' },
    { key: 'gate.music247', tier: 'vip' },
    { key: 'gate.applications', tier: 'vip' },
    { key: 'gate.autoverify', tier: 'vip' },
    { key: 'gate.advancedLogging', tier: 'vip' },
    { key: 'gate.advancedWelcome', tier: 'vip' },
    { key: 'gate.countingGame', tier: 'vip' },
    { key: 'gate.birthdays', tier: 'vip' },
];

// Config keys that only VIP guilds may write through the dashboard.
export const GATED_CONFIG_KEYS = new Set([
    'logging.enabledEvents',
    'verification.autoVerify',
    'premiumRoleId',
    'ticketLogging.transcriptChannelId',
]);

export async function getVipStatus(client, guildId) {
    const config = await getGuildConfig(client, guildId);
    const vip = config?.vip;
    if (vip && vip.enabled) {
        return {
            active: true,
            plan: vip.plan || 'vip',
            grantedAt: vip.grantedAt || null,
            grantedBy: vip.grantedBy || null,
            note: vip.note || null,
        };
    }
    return { active: false };
}

// Admins always see everything unlocked ("his own account is admin, everything open").
export function hasVipAccess(req, vipStatus) {
    return vipStatus.active || isAdmin(req.user);
}

export async function grantVip(client, guildId, { by, note }) {
    return patchGuildConfig(client, guildId, {
        vip: {
            enabled: true,
            plan: 'vip',
            grantedBy: by || 'admin',
            grantedAt: Date.now(),
            note: note || null,
        },
    });
}

export async function revokeVip(client, guildId) {
    return patchGuildConfig(client, guildId, {
        vip: { enabled: false },
    });
}
