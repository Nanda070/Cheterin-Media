import { getDb } from "@/lib/db";
import { adminAuditLog } from "@/lib/db/schema";

export function writeAdminAudit(opts: {
  actorId: string;
  actorUsername: string;
  action: string;
  target?: string | null;
  details?: string | null;
}) {
  try {
    getDb()
      .insert(adminAuditLog)
      .values({
        id: crypto.randomUUID(),
        actorId: opts.actorId,
        actorUsername: opts.actorUsername,
        action: opts.action,
        target: opts.target || null,
        details: opts.details || null,
        createdAt: new Date(),
      })
      .run();
  } catch {
    /* never fail the user-facing action */
  }
}
