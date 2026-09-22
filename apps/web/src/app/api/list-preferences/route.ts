import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { getCurrentUser, requireMutableUser } from "@/lib/auth/session";
import { getDb } from "@/lib/db";
import { users } from "@/lib/db/schema";
import {
  DEFAULT_LIST_LABELS,
  DEFAULT_LIST_STATUSES,
  DEFAULT_LIST_STATUS_SET,
  parseHiddenDefaultLists,
  serializeHiddenDefaultLists,
  type DefaultListStatus,
} from "@/lib/lists/defaults";

function prefsPayload(hidden: DefaultListStatus[]) {
  const hiddenSet = new Set(hidden);
  return {
    hiddenDefaultLists: hidden,
    defaults: DEFAULT_LIST_STATUSES.map((id) => ({
      id,
      label: DEFAULT_LIST_LABELS[id],
      hidden: hiddenSet.has(id),
    })),
  };
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user) return NextResponse.json({ error: "auth_required" }, { status: 401 });

  const row = getDb().select().from(users).where(eq(users.id, user.id)).get();
  const hidden = parseHiddenDefaultLists(row?.hiddenDefaultLists);
  return NextResponse.json(prefsPayload(hidden));
}

export async function PATCH(req: Request) {
  const gate = await requireMutableUser();
  if (!gate.ok) return gate.response;
  const user = gate.user;

  const body = (await req.json()) as {
    /** Replace full hidden list */
    hiddenDefaultLists?: string[];
    /** Hide one status */
    hide?: string;
    /** Unhide one status */
    show?: string;
    /** Clear all hides */
    restoreDefaults?: boolean;
  };

  const db = getDb();
  const row = db.select().from(users).where(eq(users.id, user.id)).get();
  if (!row) return NextResponse.json({ error: "not_found" }, { status: 404 });

  let hidden = parseHiddenDefaultLists(row.hiddenDefaultLists);

  if (body.restoreDefaults) {
    hidden = [];
  } else if (Array.isArray(body.hiddenDefaultLists)) {
    hidden = body.hiddenDefaultLists.filter(
      (s): s is DefaultListStatus => DEFAULT_LIST_STATUS_SET.has(s),
    );
  } else if (body.hide && DEFAULT_LIST_STATUS_SET.has(body.hide)) {
    if (!hidden.includes(body.hide as DefaultListStatus)) {
      hidden = [...hidden, body.hide as DefaultListStatus];
    }
  } else if (body.show && DEFAULT_LIST_STATUS_SET.has(body.show)) {
    hidden = hidden.filter((s) => s !== body.show);
  } else {
    return NextResponse.json({ error: "bad_request" }, { status: 400 });
  }

  // Keep at least one default tab visible so /list always has a status nav.
  if (hidden.length >= DEFAULT_LIST_STATUSES.length) {
    return NextResponse.json(
      { error: "keep_one_default", message: "Нужен хотя бы один стандартный список" },
      { status: 400 },
    );
  }

  db.update(users)
    .set({
      hiddenDefaultLists: serializeHiddenDefaultLists(hidden),
      updatedAt: new Date(),
    })
    .where(eq(users.id, user.id))
    .run();

  return NextResponse.json({ ok: true, ...prefsPayload(hidden) });
}
