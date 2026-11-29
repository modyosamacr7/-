import { Events } from 'discord.js';
import { syncAllCustom } from '../services/commandAdmin.js';

export default {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    await syncAllCustom(client);
  },
};
