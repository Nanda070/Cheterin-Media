import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  checkOAuthState,
  clearOAuthStateCookie,
  resolveOAuthFlow,
} from "@/lib/auth/oauth-state";
import { getActorUser, getCurrentUser } from "@/lib/auth/session";
import { absoluteUrl } from "@/lib/site-url";
import {
  exchangeShikimoriCode,
  fetchShikimoriMe,
  saveShikimoriOAuthForUser,
  shikimoriOAuthConfigured,
} from "@/lib/shikimori/oauth";
import { SHIKIMORI_OAUTH_STATE_COOKIE } from "@/lib/shikimori/oauth-constants";

function redirectClearingState(path: string) {
  const res = NextResponse.redirect(absoluteUrl(path));
  clearOAuthStateCookie(res, SHIKIMORI_OAUTH_STATE_COOKIE);
  return res;
}

export async function GET(req: Request) {
  // Tokens are stored for the real cookie session, never the impersonated view.
  const actor = await getActorUser();
  const effective = await getCurrentUser();
  const flow = resolveOAuthFlow({
    actor: actor ? { id: actor.id, sessionId: actor.sessionId } : null,
    impersonating: effective?.impersonating,
    requireActor: true,
  });

  if (flow.kind !== "link") {
    return redirectClearingState(
      flow.kind === "blocked" && flow.reason === "impersonating"
        ? "/settings?error=shiki_impersonation"
        : "/login?next=/settings",
    );
  }

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const cookieStore = await cookies();
  const expected = cookieStore.get(SHIKIMORI_OAUTH_STATE_COOKIE)?.value;

  const stateCheck = checkOAuthState({
    cookieValue: expected,
    queryState: state,
    expectMode: "link",
    binding: flow.binding,
  });
  if (!code || !stateCheck.ok) {
    return redirectClearingState("/settings?error=shiki_state");
  }
  if (!shikimoriOAuthConfigured()) {
    return redirectClearingState("/settings?error=shiki_oauth");
  }

  try {
    const tokens = await exchangeShikimoriCode(code);
    const me = await fetchShikimoriMe(tokens.access_token);
    saveShikimoriOAuthForUser(flow.binding.actorId, me.id, me.nickname, tokens);
    return redirectClearingState("/settings?shiki=linked");
  } catch {
    return redirectClearingState("/settings?error=shiki_token");
  }
}
