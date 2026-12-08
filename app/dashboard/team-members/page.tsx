import { redirect } from "next/navigation";
import { isTeamLeadRole } from "@/lib/auth/roles";
import { requirePagePlatform } from "@/lib/auth/session";
import { TeamMembersTab } from "@/features/dashboard/views/team-lead-view/tabs/team-members.tab";

export default async function TeamMembersPage() {
  const { session } = await requirePagePlatform();

  if (!isTeamLeadRole(session.user.role)) {
    redirect("/dashboard/overview");
  }

  return <TeamMembersTab />;
}
