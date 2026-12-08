import { redirect } from "next/navigation";
import { isAdminRole } from "@/lib/auth/roles";
import { requirePagePlatform } from "@/lib/auth/session";
import { TeamReportsTab } from "@/features/dashboard/views/tech-lead-view/tabs/team-reports.tab";

export default async function TeamReportsPage() {
  const { session } = await requirePagePlatform();

  if (!isAdminRole(session.user.role)) {
    redirect("/dashboard/overview");
  }

  return <TeamReportsTab />;
}
