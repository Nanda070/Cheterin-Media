# -*- coding: utf-8 -*-
from pathlib import Path

p = Path("docs/TECHNICAL.md")
text = p.read_text(encoding="utf-8")

old = (
    "- Discord OAuth: login или link; **CSRF `state`** via shared `lib/auth/oauth-state.ts` → "
    "HttpOnly cookie `chetmedia_discord_oauth_state` (mint on authorize redirect; timing-safe verify + clear on callback).\n"
    "- Shikimori OAuth (link only): same helper → `chetmedia_shiki_oauth_state`. Check: `npx tsx scripts/check-oauth-state.ts`.\n"
)
new = (
    "- Discord OAuth: **login** (`/api/auth/discord`) vs **account-link** (`/api/auth/discord/link`); shared callback. "
    "Signed CSRF `state` via `lib/auth/oauth-state.ts` → HttpOnly cookie `chetmedia_discord_oauth_state` "
    "(mode + HMAC over actor/session for link; timing-safe verify + clear on callback).\n"
    "- Shikimori OAuth (**link only**): same helper → `chetmedia_shiki_oauth_state`; always requires real session.\n"
    "- **OAuth + impersonation (D1):** link/start/callback use `getActorUser()` + `resolveOAuthFlow`; "
    "refuse when effective user is `impersonating`; never write provider ids onto the impersonated target. "
    "Check: `npx tsx scripts/check-oauth-state.ts`.\n"
)

if "OAuth + impersonation (D1):" not in text:
    if old in text:
        text = text.replace(old, new, 1)
        print("updated Discord/Shikimori OAuth bullets")
    else:
        print("WARN: old Discord OAuth block not found exactly")
else:
    print("TECHNICAL D1 OAuth bullets already present")

exc = (
    "    - OAuth Discord/Shikimori: blocked while impersonating; "
    "account-link binds to actor session only (D1).\n"
)
if exc.strip() not in text:
    needle = "    - System: `jobs/cron`, `telegram/webhook`, auth OTP send/verify.\n"
    if needle in text:
        text = text.replace(needle, needle + exc, 1)
        print("added OAuth impersonation exception")
    else:
        print("WARN: system exception needle missing")
else:
    print("OAuth exception already present")

p.write_text(text, encoding="utf-8")
print("TECHNICAL written")
