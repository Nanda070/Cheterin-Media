/**
 * Invariant checks for Discord/TG health liveness probes (AUDIT-PLAN D13):
 *   - configured ≠ live (null live when env missing)
 *   - timeout / http errors map to live=false with safe error codes
 *   - in-process cache avoids repeat fetch within TTL
 *   - public status source never exposes Discord/TG tokens or live fields
 *
 * Usage (from apps/web): npx tsx scripts/check-health-probes.ts
 *                         npm run check:health-probes
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import {
  BOT_LIVE_PROBE_CACHE_MS,
  BOT_LIVE_PROBE_TIMEOUT_MS,
  discordBotConfigured,
  probeDiscordBotLive,
  probeTelegramBotLive,
  resetBotLiveProbeCacheForTests,
  telegramBotConfigured,
} from "../src/lib/health/probes";

let failed = 0;

function assert(cond: unknown, msg: string) {
  if (!cond) {
    failed += 1;
    console.error(`FAIL: ${msg}`);
  } else {
    console.log(`ok: ${msg}`);
  }
}

function mockFetch(impl: (url: string, init?: RequestInit) => Promise<Response>) {
  return ((url: RequestInfo | URL, init?: RequestInit) => {
    const href = typeof url === "string" ? url : url instanceof URL ? url.href : url.url;
    return impl(href, init);
  }) as typeof fetch;
}

async function main() {
  const prevDiscord = process.env.DISCORD_BOT_TOKEN;
  const prevTgToken = process.env.TELEGRAM_BOT_TOKEN;
  const prevTgUser = process.env.TELEGRAM_BOT_USERNAME;

  function restoreEnv() {
    if (prevDiscord === undefined) delete process.env.DISCORD_BOT_TOKEN;
    else process.env.DISCORD_BOT_TOKEN = prevDiscord;
    if (prevTgToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = prevTgToken;
    if (prevTgUser === undefined) delete process.env.TELEGRAM_BOT_USERNAME;
    else process.env.TELEGRAM_BOT_USERNAME = prevTgUser;
  }

  try {
    assert(BOT_LIVE_PROBE_TIMEOUT_MS >= 1000, "probe timeout is at least 1s");
    assert(BOT_LIVE_PROBE_CACHE_MS >= 10_000, "probe cache is at least 10s");

    resetBotLiveProbeCacheForTests();
    delete process.env.DISCORD_BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_TOKEN;
    delete process.env.TELEGRAM_BOT_USERNAME;

    assert(!discordBotConfigured(), "discord not configured without token");
    assert(!telegramBotConfigured(), "telegram not configured without token+username");

    let fetchCalls = 0;
    const countingFetch = mockFetch(async () => {
      fetchCalls += 1;
      return new Response("{}", { status: 200 });
    });

    const d0 = await probeDiscordBotLive({ force: true, fetchImpl: countingFetch });
    const t0 = await probeTelegramBotLive({ force: true, fetchImpl: countingFetch });
    assert(d0.configured === false && d0.live === null, "discord unconfigured → live null");
    assert(t0.configured === false && t0.live === null, "telegram unconfigured → live null");
    assert(fetchCalls === 0, "no network when bots unconfigured");

    resetBotLiveProbeCacheForTests();
    process.env.DISCORD_BOT_TOKEN = "ci-fake-discord-token";
    fetchCalls = 0;
    const dOk = await probeDiscordBotLive({
      force: true,
      now: 1_000,
      fetchImpl: mockFetch(async (url, init) => {
        fetchCalls += 1;
        assert(url.includes("discord.com/api"), "discord hits Discord REST");
        const auth = String(
          (init?.headers as Record<string, string> | undefined)?.Authorization ?? "",
        );
        assert(auth.startsWith("Bot "), "discord Authorization is Bot scheme");
        return new Response(JSON.stringify({ id: "1", username: "secret-bot" }), {
          status: 200,
        });
      }),
    });
    assert(dOk.configured && dOk.live === true && dOk.error === null, "discord live ok");
    assert(fetchCalls === 1, "discord live made one fetch");
    assert(
      !JSON.stringify(dOk).includes("ci-fake-discord-token") &&
        !JSON.stringify(dOk).includes("secret-bot"),
      "discord probe result has no token/username",
    );

    fetchCalls = 0;
    const dCached = await probeDiscordBotLive({
      now: 1_000 + BOT_LIVE_PROBE_CACHE_MS - 1,
      fetchImpl: mockFetch(async () => {
        fetchCalls += 1;
        return new Response("{}", { status: 500 });
      }),
    });
    assert(dCached.live === true && fetchCalls === 0, "discord cache hit within TTL");

    resetBotLiveProbeCacheForTests();
    const d401 = await probeDiscordBotLive({
      force: true,
      now: 50_000,
      fetchImpl: mockFetch(async () => new Response("nope", { status: 401 })),
    });
    assert(
      d401.configured && d401.live === false && d401.error === "http_401",
      "discord 401 → live false + http_401",
    );

    resetBotLiveProbeCacheForTests();
    const dTimeout = await probeDiscordBotLive({
      force: true,
      now: 60_000,
      fetchImpl: mockFetch(async () => {
        const err = new Error("aborted");
        err.name = "AbortError";
        throw err;
      }),
    });
    assert(
      dTimeout.live === false && dTimeout.error === "timeout",
      "discord AbortError → timeout",
    );

    resetBotLiveProbeCacheForTests();
    process.env.TELEGRAM_BOT_TOKEN = "ci-fake-tg-token";
    process.env.TELEGRAM_BOT_USERNAME = "ChetMediaBot";
    fetchCalls = 0;
    const tOk = await probeTelegramBotLive({
      force: true,
      now: 100_000,
      fetchImpl: mockFetch(async (url) => {
        fetchCalls += 1;
        assert(url.includes("api.telegram.org/bot"), "telegram hits Bot API");
        assert(url.includes("getMe"), "telegram calls getMe");
        assert(url.includes("ci-fake-tg-token"), "token is path segment (Bot API shape)");
        return new Response(JSON.stringify({ ok: true, result: { username: "secret" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }),
    });
    assert(tOk.configured && tOk.live === true && tOk.error === null, "telegram live ok");
    assert(fetchCalls === 1, "telegram live made one fetch");
    assert(!JSON.stringify(tOk).includes("secret"), "telegram probe strips API username");

    fetchCalls = 0;
    const tCached = await probeTelegramBotLive({
      now: 100_000 + 1,
      fetchImpl: mockFetch(async () => {
        fetchCalls += 1;
        return new Response("{}", { status: 500 });
      }),
    });
    assert(tCached.live === true && fetchCalls === 0, "telegram cache hit within TTL");

    resetBotLiveProbeCacheForTests();
    const tBad = await probeTelegramBotLive({
      force: true,
      now: 200_000,
      fetchImpl: mockFetch(
        async () =>
          new Response(JSON.stringify({ ok: false }), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          }),
      ),
    });
    assert(
      tBad.live === false && tBad.error === "api_not_ok",
      "telegram ok:false → api_not_ok",
    );

    const publicStatusSrc = readFileSync(
      join(process.cwd(), "src/lib/status/public.ts"),
      "utf8",
    );
    assert(
      !publicStatusSrc.includes("DISCORD_BOT_TOKEN") &&
        !publicStatusSrc.includes("TELEGRAM_BOT_TOKEN") &&
        !publicStatusSrc.includes("probeDiscord") &&
        !publicStatusSrc.includes("probeTelegram"),
      "public status does not call Discord/TG live probes",
    );
    assert(
      !publicStatusSrc.includes("discordConfigured") &&
        !publicStatusSrc.includes("telegramConfigured"),
      "public status does not expose Discord/TG configured flags",
    );

    const probesSrc = readFileSync(join(process.cwd(), "src/lib/health/probes.ts"), "utf8");
    assert(
      probesSrc.includes("users/@me") && probesSrc.includes("getMe"),
      "probes call Discord @me and Telegram getMe",
    );
  } finally {
    restoreEnv();
    resetBotLiveProbeCacheForTests();
  }

  if (failed > 0) {
    console.error(`\n${failed} health-probe check(s) failed`);
    process.exit(1);
  }
  console.log("\nall health-probe checks passed");
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
