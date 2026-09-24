from pathlib import Path
import re
p = Path("docs/AUDIT-PLAN-2026-09.md")
t = p.read_text(encoding="utf-8")
needle = "- **2026-09-23 — Phase D Tests (plan only):**"
bullet = (
    "- **2026-09-23 — D6 (local, not pushed):** OTP send rate-limit by IP + /24|/64 subnet "
    "(`OTP_SEND_*` in `lib/http/rate-limit.ts`); route `/api/auth/otp/send` gates before body; "
    "global SMTP-queue guard; identical API response for existing vs missing email "
    "(already-registered notice mail, no usable code). Checks: `npx tsx scripts/check-otp-send.ts` "
    "+ smoke subnet/IP constants.\n"
)
if "D6 (local, not pushed)" not in t and needle in t:
    t = t.replace(needle, bullet + needle, 1)
t = re.sub(
    r"\| D1–D8 \| Phase D high \(mostly `backend`; D8=`infra/CI`; P0/P1/P2 tagged\) \|[^|\n]+\|",
    "| D1–D8 | Phase D high (mostly `backend`; D8=`infra/CI`; P0/P1/P2 tagged) | **IN PROGRESS** — D6 **DONE** local (2026-09-23); rest per siblings |",
    t,
    count=1,
)
t = t.replace(
    "| D6 | **High** | `backend` | **P0 критично** | OTP send IP / subnet limits | ☐ backlog |",
    "| D6 | **High** | `backend` | **P0 критично** | OTP send IP / subnet limits | **DONE** (2026-09-23, local) |",
    1,
)
old = """#### D6. OTP send не ограничен по IP — **High** — `backend` — **P0 критично** — ☐

- **Слой / важность:** backend · P0 must (SMTP burn / abuse)
- **Проблема:** лимит в основном по email → можно размазать по адресам и жечь SMTP.
- **Файлы:** `apps/web/src/app/api/auth/otp/send/route.ts` (~6–46); `lib/rate-limit*`.
- **Fix:**
  - rate limit IP + subnet;
  - опционально CF/ASN;
  - лимит SMTP-очереди;
  - одинаковый ответ для existing/missing email.
- **Effort:** S–M"""
new = """#### D6. OTP send не ограничен по IP — **High** — `backend` — **P0 критично** — **DONE** (2026-09-23, local)

- **Слой / важность:** backend · P0 must (SMTP burn / abuse)
- **Проблема:** лимит в основном по email → можно размазать по адресам и жечь SMTP.
- **Файлы:** `apps/web/src/app/api/auth/otp/send/route.ts`; `lib/http/rate-limit.ts`; `lib/auth/email-otp.ts`.
- **Fix (landed):**
  - IP (`OTP_SEND_IP_RATE`) + subnet /24|/64 (`OTP_SEND_SUBNET_RATE`, `subnetForIp`) on send route before body;
  - global SMTP-queue guard (`OTP_SEND_SMTP_QUEUE_RATE`);
  - identical JSON for existing vs missing email; existing gets notice mail (no usable OTP code).
- **Tests:** `scripts/check-otp-send.ts` + smoke `subnetForIp` / OTP constants; wired into `npm run smoke`.
- **Effort:** S–M"""
if old in t:
    t = t.replace(old, new, 1)
t = t.replace(
    "- [ ] D6 — OTP IP/subnet limit: rate-limit smoke расширить или отдельный `check-otp-ip.ts`",
    "- [x] D6 — OTP IP/subnet limit: `scripts/check-otp-send.ts` + smoke `subnetForIp` / `OTP_SEND_*` (2026-09-23, local)",
    1,
)
p.write_text(t, encoding="utf-8")
print("AUDIT ok")

tp = Path("docs/TECHNICAL.md")
tt = tp.read_text(encoding="utf-8")
told = "- Регистрация OTP: preview (`checkRegistrationOtp` / `/api/auth/otp/verify`) **не** жжёт attempts; consume только в `registerAction`."
tnew = told + " Send (`/api/auth/otp/send`): IP + subnet (/24|/64) rate limits + global SMTP-queue guard (`OTP_SEND_*` in `lib/http/rate-limit.ts`); ответ одинаков для existing/missing email (existing → notice mail без кода). Check: `npx tsx scripts/check-otp-send.ts`."
if "OTP_SEND_*" not in tt and told in tt:
    tp.write_text(tt.replace(told, tnew, 1), encoding="utf-8")
    print("TECHNICAL patched")
else:
    print("TECHNICAL ok")
