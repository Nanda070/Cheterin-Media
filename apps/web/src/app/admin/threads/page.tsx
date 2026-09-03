import { redirect } from "next/navigation";

export default function AdminThreadsPage() {
  redirect("/admin?tab=threads");
}
