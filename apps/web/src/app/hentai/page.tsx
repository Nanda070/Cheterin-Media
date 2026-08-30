import { redirect } from "next/navigation";

/** Dedicated 18+ catalog removed — send bookmarks to the regular catalog. */
export default function HentaiCatalogRemovedPage() {
  redirect("/catalog");
}
