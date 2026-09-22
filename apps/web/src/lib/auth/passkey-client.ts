"use client";

import {
  browserSupportsWebAuthn,
  startAuthentication,
} from "@simplewebauthn/browser";
import type {
  AuthenticationResponseJSON,
  PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";

export function passkeysSupported(): boolean {
  return typeof window !== "undefined" && browserSupportsWebAuthn();
}

/** Browser ceremony + server verify for passwordless login. */
export async function runPasskeyLogin(
  loginHint?: string,
): Promise<{ ok: true } | { error: string }> {
  if (!passkeysSupported()) {
    return { error: "Браузер не поддерживает Passkeys" };
  }
  const optRes = await fetch("/api/auth/passkey/login/options", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ login: loginHint || undefined }),
  });
  const optData = (await optRes.json()) as {
    error?: string;
    challengeId?: string;
    options?: PublicKeyCredentialRequestOptionsJSON;
  };
  if (!optRes.ok || !optData.challengeId || !optData.options) {
    return {
      error:
        optData.error === "rate_limited"
          ? "Слишком много попыток — подожди"
          : "Не удалось начать вход по Passkey",
    };
  }

  let assertion: AuthenticationResponseJSON;
  try {
    assertion = await startAuthentication({ optionsJSON: optData.options });
  } catch {
    return { error: "Вход отменён или Passkey недоступен" };
  }

  const verifyRes = await fetch("/api/auth/passkey/login/verify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      challengeId: optData.challengeId,
      response: assertion,
    }),
  });
  const verifyData = (await verifyRes.json()) as { error?: string };
  if (!verifyRes.ok) {
    if (verifyData.error === "account_unavailable") {
      return { error: "Аккаунт недоступен" };
    }
    return { error: "Passkey не принят" };
  }
  return { ok: true };
}
