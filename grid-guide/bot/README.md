# Grid Guide Discord bot

A Cloudflare Worker that answers `/week`, `/next`, `/series`, `/track`, `/help` and `/pick` (tick-several menus for licence classes, categories and series) from the same season file as docgonzolabs.com/grid-guide. Step-by-step setup in the browser is on the site's Discord page (`grid-guide/bot.html`).

## Files
- `worker.js`: the Worker. Imports `../lib.js`, the same logic the web pages use.
- `commands.js`: slash command definitions.
- `dist/worker.js`: `worker.js` and `lib.js` bundled into one file, for pasting into the Cloudflare dashboard. Rebuild after changing either:
  `npx esbuild worker.js --bundle --format=esm --outfile=dist/worker.js`
- `wrangler.toml`, `register-commands.mjs`: the command-line route instead of the dashboard.

## Command-line route
    cd grid-guide/bot
    npx wrangler login
    npx wrangler secret put DISCORD_PUBLIC_KEY
    npx wrangler deploy
    DISCORD_APP_ID=... DISCORD_BOT_TOKEN=... node register-commands.mjs
Then paste the Worker's address into Interactions Endpoint URL in the Discord Developer Portal.

## Secrets and variables
| Name | Kind | What |
|---|---|---|
| DISCORD_PUBLIC_KEY | secret | Required. Checks that requests come from Discord. |
| DISCORD_BOT_TOKEN | secret | Registers the commands by itself when Discord checks the Interactions Endpoint URL. |
| DISCORD_APP_ID, SETUP_KEY | secret | Optional: re-register commands by hand at `/setup?key=`. |
| WEBHOOK_URL | secret | Optional channel webhook for the Tuesday post. |
| POST_CATEGORIES, POST_CLASSES, POST_SERIES | variable | Optional limits for the Tuesday post. |
| DATA_BASE | variable | Where the season files live. Defaults to `https://docgonzolabs.com/grid-guide/data/`. |
