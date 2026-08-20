import { redirect } from "next/navigation";

/** Telegram Login Widget removed — binding is via bot deep link in settings. */
export default function TelegramAuthRedirectPage() {
  redirect("/settings?tab=links");
}
