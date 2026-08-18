import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth/session";

export const AB_GUEST_COOKIE = "chetmedia_ab";

/** Stable subject id for A/B buckets: logged-in userId or guest cookie. */
export async function getAbSubjectId(): Promise<string> {
  const user = await getCurrentUser();
  if (user) return user.id;

  const cookieStore = await cookies();
  const existing = cookieStore.get(AB_GUEST_COOKIE)?.value?.trim();
  if (existing) return existing;

  const id = crypto.randomUUID();
  cookieStore.set(AB_GUEST_COOKIE, id, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return id;
}
