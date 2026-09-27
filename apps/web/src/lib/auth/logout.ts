"use server";

import { redirect } from "next/navigation";
import { safeAuthNext } from "@/lib/auth/safe-next";
import { destroySession } from "@/lib/auth/session";

export async function logoutAction(formData?: FormData) {
  await destroySession();
  redirect(safeAuthNext(formData?.get("next"), "/"));
}
