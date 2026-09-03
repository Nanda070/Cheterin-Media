import { redirect } from "next/navigation";

export default function AdminRoomsPage() {
  redirect("/admin?tab=rooms");
}
