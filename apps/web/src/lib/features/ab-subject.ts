import { cookies } from "next/headers";
import { getCurrentUser } from "@/lib/auth/session";

export const AB_GUEST_COOKIE = "chetmedia_ab";

/**
 * Stable subject id for A/B buckets: logged-in userId or guest cookie.
 * Never writes cookies here — Server Components cannot modify cookies
 * (Next throws and kills the whole page). Persistence is proxy's job (`src/proxy.ts`).
 */
export async function getAbSubjectId(): Promise<string> {
  const user = await getCurrentUser();
  if (user) return user.id;

  const cookieStore = await cookies();
  const existing = cookieStore.get(AB_GUEST_COOKIE)?.value?.trim();
  if (existing) return existing;

  // First hit before proxy's Set-Cookie lands: ephemeral for this render only.
  return crypto.randomUUID();
}
