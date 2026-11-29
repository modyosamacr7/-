import { logEvent } from './loggingService.js';
import { logger } from '../utils/logger.js';

export async function logAudit(client, guildId, eventType, title, lines, extra = {}) {
  try {
    await logEvent({ client, guildId, eventType, data: { title, lines, ...extra } });
  } catch (error) {
    logger.error(`logAudit ${eventType} failed:`, error);
  }
}

export function permDiff(oldBits, newBits) {
  const o = BigInt(oldBits);
  const n = BigInt(newBits);
  return { added: n & ~o, removed: o & ~n };
}

export function permNames(PermissionsBitField, bits) {
  return new PermissionsBitField(bits).toArray().map((x) => `\`${x}\``).join(', ');
}

export function userLine(user) {
  return user ? `${user.toString()} (${user.tag ?? user.username ?? user.id})` : '*(unknown)*';
}

export const v = (x) => (x === null || x === undefined || x === '' ? '*(none)*' : String(x));
