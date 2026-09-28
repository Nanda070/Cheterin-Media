# Discord RPC PoC (Phase 0)

Local spike only — not a product binary. Proves classic IPC Rich Presence works **without a bot token**.

## Prerequisites

1. **Discord Desktop** running (logged in).
2. Application ID is already set to ChetMedia app `1533660325725868084` (public). Override via env if needed.
3. Optional: upload Rich Presence **Art Assets** in Dev Portal (key e.g. `chetmedia`) so `largeImageKey` renders; text/buttons work without assets.

## Commands

```powershell
cd apps\desktop-shell\poc
npm install
npm run probe          # Discord IPC pipes reachable?
npm run presence       # SET_ACTIVITY → hold → CLEAR
```

Override ID (optional):

```powershell
$env:DISCORD_RPC_CLIENT_ID = "1533660325725868084"
# or: $env:DISCORD_CLIENT_ID = "…"
npm run presence
```

Do **not** set `DISCORD_BOT_TOKEN` here — classic user Rich Presence uses Application ID only.

Optional: `$env:DISCORD_RPC_HOLD_MS = "30000"` to keep presence longer while you check Discord.
