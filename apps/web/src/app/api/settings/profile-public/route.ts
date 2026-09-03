import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";

const ACCENT_RE = /^#[0-9A-Fa-f]{6}$/;

type Body = {
  pinnedQuote?: string | null;
  pinnedTitle?: string | null;
  pinnedSlug?: string | null;
  pinnedShikimoriId?: number | null;
  accent?: string | null;
  showcaseBadges?: string[] | null;
  clearBanner?: boolean;
};

function asOptionalString(v: unknown): string | null | undefined {
  if (v === undefined) return undefined;
  if (v === null) return null;
  if (typeof v !== "string") return undefined;
  return v;
}

export async function PATCH(req: Request) {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });
  if (user.impersonating) {
    return NextResponse.json({ error: "forbidden_impersonation" }, { status: 403 });
  }

  let body: Body;
  try {
    body = (await req.json()) as Body;
  } catch {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  const patch: Record<string, unknown> = { updatedAt: new Date() };

  if ("pinnedQuote" in body) {
    const raw = asOptionalString(body.pinnedQuote);
    if (raw === undefined) {
      return NextResponse.json({ error: "bad_quote" }, { status: 400 });
    }
    if (raw !== null && raw.trim().length > 280) {
      return NextResponse.json({ error: "quote_too_long", max: 280 }, { status: 400 });
    }
    patch.profilePinnedQuote = raw === null ? null : raw.trim() || null;
  }

  if ("pinnedTitle" in body) {
    const raw = asOptionalString(body.pinnedTitle);
    if (raw === undefined) {
      return NextResponse.json({ error: "bad_title" }, { status: 400 });
    }
    if (raw !== null && raw.trim().length > 120) {
      return NextResponse.json({ error: "title_too_long", max: 120 }, { status: 400 });
    }
    patch.profilePinnedTitle = raw === null ? null : raw.trim() || null;
  }

  if ("pinnedSlug" in body) {
    const raw = asOptionalString(body.pinnedSlug);
    if (raw === undefined) {
      return NextResponse.json({ error: "bad_slug" }, { status: 400 });
    }
    if (raw === null || !raw.trim()) {
      patch.profilePinnedSlug = null;
    } else {
      const cleaned = raw
        .trim()
        .replace(/^\/+/, "")
        .replace(/^anime\//, "")
        .replace(/^watch\//, "")
        .split("/")[0]
        .slice(0, 160);
      patch.profilePinnedSlug = cleaned || null;
    }
  }

  if ("pinnedShikimoriId" in body) {
    if (body.pinnedShikimoriId === null || body.pinnedShikimoriId === undefined) {
      patch.profilePinnedShikimoriId = null;
    } else if (
      typeof body.pinnedShikimoriId === "number" &&
      Number.isFinite(body.pinnedShikimoriId) &&
      body.pinnedShikimoriId > 0
    ) {
      patch.profilePinnedShikimoriId = Math.floor(body.pinnedShikimoriId);
    } else {
      return NextResponse.json({ error: "bad_shikimori_id" }, { status: 400 });
    }
  }

  if ("accent" in body) {
    if (body.accent === null || body.accent === "" || (typeof body.accent === "string" && !body.accent.trim())) {
      patch.profileAccent = null;
    } else if (typeof body.accent === "string" && ACCENT_RE.test(body.accent.trim())) {
      patch.profileAccent = body.accent.trim();
    } else {
      return NextResponse.json({ error: "bad_accent" }, { status: 400 });
    }
  }

  if ("showcaseBadges" in body) {
    if (body.showcaseBadges === null) {
      patch.showcaseBadges = null;
    } else if (Array.isArray(body.showcaseBadges)) {
      const ids = body.showcaseBadges
        .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
        .map((x) => x.trim())
        .slice(0, 8);
      patch.showcaseBadges = ids.length ? JSON.stringify(ids) : null;
    } else {
      return NextResponse.json({ error: "bad_showcase" }, { status: 400 });
    }
  }

  if (body.clearBanner) {
    patch.profileBannerUrl = null;
  }

  if (Object.keys(patch).length <= 1) {
    return NextResponse.json({ error: "nothing_to_update" }, { status: 400 });
  }

  getDb().update(users).set(patch).where(eq(users.id, user.id)).run();

  const fresh = getDb().select().from(users).where(eq(users.id, user.id)).get();

  return NextResponse.json({
    ok: true,
    profilePinnedQuote: fresh?.profilePinnedQuote ?? null,
    profilePinnedTitle: fresh?.profilePinnedTitle ?? null,
    profilePinnedSlug: fresh?.profilePinnedSlug ?? null,
    profilePinnedShikimoriId: fresh?.profilePinnedShikimoriId ?? null,
    profileAccent: fresh?.profileAccent ?? null,
    profileBannerUrl: fresh?.profileBannerUrl ?? null,
    showcaseBadges: fresh?.showcaseBadges ?? null,
  });
}
