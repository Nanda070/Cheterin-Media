import { redirect } from "next/navigation";

export default function AdminFlagsPage() {
  redirect("/admin?tab=flags");
}
