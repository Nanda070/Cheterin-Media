# -*- coding: utf-8 -*-
"""Idempotently mark Phase D1 done in AUDIT-PLAN. Preserves sibling Di notes."""
from pathlib import Path
import re

p = Path("docs/AUDIT-PLAN-2026-09.md")
text = p.read_text(encoding="utf-8")

d1_bullet = (
    "- **2026-09-23 — D1 (local, not pushed):** OAuth vs read-only impersonation — "
    "Discord/Shikimori link через `getActorUser()` + `resolveOAuthFlow`; "
    "callback blocked при `impersonating`; Discord login vs `/api/auth/discord/link` split; "
    "signed `state` binds actor+session (`lib/auth/oauth-state.ts`). "
    "Check: `npx tsx scripts/check-oauth-state.ts` (all green).\n"
)

if "— D1 (local, not pushed):" not in text:
    # Prefer insert after Phase D tags / before Phase D Tests or after last Phase D Di bullet
    needle = "- **2026-09-23 — Phase D Tests (plan only):**"
    if needle in text:
        text = text.replace(needle, d1_bullet + needle, 1)
        print("inserted D1 progress bullet before Tests")
    else:
        raise SystemExit("cannot place D1 bullet")
else:
    print("D1 progress bullet OK")

# Summary row: ensure D1 mentioned in IN PROGRESS line
m = re.search(
    r"\| D1–D8 \| Phase D high \(mostly `backend`; D8=`infra/CI`; P0/P1/P2 tagged\) \| ([^|]+) \|",
    text,
)
if m:
    cell = m.group(1).strip()
    if "D1" not in cell or "BACKLOG" in cell and "D1" not in cell.split("DONE")[0]:
        # Rebuild preserving other DONE ids if present
        dones = []
        for di in ("D1", "D2", "D3", "D4", "D5", "D6"):
            if di == "D1" or (di in cell and "DONE" in cell):
                if di not in dones:
                    dones.append(di)
        if "D1" not in dones:
            dones.insert(0, "D1")
        # Always include D1; keep others already marked DONE in cell
        for di in ("D2", "D3", "D4", "D5", "D6"):
            if f"{di}" in cell and "DONE" in cell and di not in dones:
                dones.append(di)
        # Simpler: if cell already lists DONE items, add D1+
        if "**DONE**" in cell or "IN PROGRESS" in cell:
            # Extract existing Di tokens before DONE
            existing = re.findall(r"D[1-6]", cell)
            ids = []
            for di in ("D1", "D2", "D3", "D4", "D5", "D6"):
                if di == "D1" or di in existing:
                    if di not in ids:
                        ids.append(di)
            new_cell = f"**IN PROGRESS** — {'+'.join(ids)} **DONE** local (2026-09-23); rest backlog / siblings"
        else:
            new_cell = "**IN PROGRESS** — D1 **DONE** local (2026-09-23); rest backlog / siblings"
        text = text[: m.start(1)] + new_cell + text[m.end(1) :]
        print(f"updated D1-D8 summary -> {new_cell}")
    else:
        print(f"D1-D8 summary already mentions D1: {cell}")
else:
    print("WARN: D1-D8 row missing")

# Progress table row
text2, n = re.subn(
    r"\| D1 \| \*\*High\*\* \| `backend` \| \*\*P0 критично\*\* \| OAuth vs read-only impersonation \| [^|]+ \|",
    "| D1 | **High** | `backend` | **P0 критично** | OAuth vs read-only impersonation | **DONE** (2026-09-23, local) |",
    text,
    count=1,
)
text = text2
print(f"D1 progress row replacements: {n}")

# Heading
text2, n = re.subn(
    r"(#### D1\. OAuth нарушает read-only impersonation — \*\*High\*\* — `backend` — \*\*P0 критично\*\* — )(?:☐|\*\*DONE\*\*)",
    r"\1**DONE**",
    text,
    count=1,
)
text = text2
print(f"D1 heading replacements: {n}")

# Shipped note
shipped_line = (
    "- **Shipped (2026-09-23, local):** `resolveOAuthFlow` + signed "
    "`mintOAuthState`/`checkOAuthState` (mode `login`|`link`, HMAC over actorId+sessionId). "
    "Discord: `/api/auth/discord` = login only; `/api/auth/discord/link` = account-link; "
    "callback links via `flow.binding.actorId` from `getActorUser()`, refuses `impersonating`. "
    "Shikimori remains link-only with the same gates. Tests: `scripts/check-oauth-state.ts`."
)
if "Shipped (2026-09-23, local):** `resolveOAuthFlow`" not in text:
    # After D1 Effort line, before #### D2
    pattern = (
        r"(#### D1\. OAuth нарушает read-only impersonation[\s\S]*?- \*\*Effort:\*\* M)\n+"
        r"(#### D2\.)"
    )

    def repl(match: re.Match[str]) -> str:
        return match.group(1) + "\n" + shipped_line + "\n\n" + match.group(2)

    text2, n = re.subn(pattern, repl, text, count=1)
    text = text2
    print(f"D1 shipped note insertions: {n}")
else:
    print("D1 shipped note OK")

# Test checkbox
text2, n = re.subn(
    r"- \[[ x]\] D1 — OAuth impersonation / actor-link:.*",
    "- [x] D1 — OAuth impersonation / actor-link: `scripts/check-oauth-state.ts` (2026-09-23, local)",
    text,
    count=1,
)
text = text2
print(f"D1 checkbox replacements: {n}")

p.write_text(text, encoding="utf-8")
print("AUDIT-PLAN written")
