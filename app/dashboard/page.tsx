import { redirect } from "next/navigation";
import { requirePageSession } from "@/lib/auth/session";

export default async function DashboardPage() {
  await requirePageSession();

  redirect("/dashboard/overview");
}
