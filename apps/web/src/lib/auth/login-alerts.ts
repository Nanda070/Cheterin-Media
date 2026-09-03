import { eq } from "drizzle-orm";
import { getDb } from "@/lib/db";
import { notifications, users } from "@/lib/db/schema";
import { sendMail } from "@/lib/mail/smtp";

/** In-app (+ optional SMTP) alert when a new device session is created. */
export async function notifyNewDeviceLogin(input: {
  userId: string;
  userAgent?: string | null;
  ip?: string | null;
}) {
  const db = getDb();
  const user = db.select().from(users).where(eq(users.id, input.userId)).get();
  if (!user || !user.loginAlertsEnabled) return;

  const ua = (input.userAgent || "неизвестное устройство").slice(0, 180);
  const ip = (input.ip || "—").slice(0, 64);
  const title = "Вход с нового устройства";
  const body = `${ua} · IP ${ip}`;
  const dedupeKey = `login:${Date.now()}:${crypto.randomUUID().slice(0, 8)}`;

  try {
    db.insert(notifications)
      .values({
        id: crypto.randomUUID(),
        userId: user.id,
        type: "system",
        title,
        body,
        href: "/settings?tab=security",
        dedupeKey,
        readAt: null,
        createdAt: new Date(),
      })
      .run();
  } catch {
    /* ignore */
  }

  const to = (user.backupEmail || user.email || "").trim();
  if (!to) return;
  const text = `${title}\n${body}\n\nЕсли это не вы — смените пароль и завершите сессии в настройках.`;
  try {
    await sendMail({
      to,
      subject: "ChetMedia: вход с нового устройства",
      text,
      html: `<p><strong>${title}</strong></p><p>${body}</p><p>Если это не вы — смените пароль и завершите сессии в настройках.</p>`,
    });
  } catch {
    /* SMTP may be unset — in-app notify already stored */
  }
}
