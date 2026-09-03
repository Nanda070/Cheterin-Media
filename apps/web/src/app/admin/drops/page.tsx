import { redirect } from "next/navigation";

export default function AdminDropsPage() {
  redirect("/admin?tab=drops");
}
