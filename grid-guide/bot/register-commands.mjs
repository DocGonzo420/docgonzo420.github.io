// Registers the slash commands with Discord. Run once, and again after changing commands.js:
//   DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... node register-commands.mjs
// Add DISCORD_GUILD_ID=... to register on one server only (shows up instantly).
import { COMMANDS } from './commands.js';

const { DISCORD_APP_ID: app, DISCORD_BOT_TOKEN: token, DISCORD_GUILD_ID: guild } = process.env;
if (!app || !token) { console.error('Set DISCORD_APP_ID and DISCORD_BOT_TOKEN first.'); process.exit(1); }
const url = guild
  ? `https://discord.com/api/v10/applications/${app}/guilds/${guild}/commands`
  : `https://discord.com/api/v10/applications/${app}/commands`;
const res = await fetch(url, {
  method: 'PUT',
  headers: { 'content-type': 'application/json', authorization: `Bot ${token}` },
  body: JSON.stringify(COMMANDS),
});
console.log(res.status, res.ok ? 'Commands registered.' : await res.text());
