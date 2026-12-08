import { redirect } from "next/navigation";
import { isAdminRole, isTeamLeadRole } from "@/lib/auth/roles";
import { requirePagePlatform } from "@/lib/auth/session";
import { IncomingRequestTab } from "@/features/dashboard/views/tech-lead-view/tabs/incoming-request.tab";
import { TeamIncomingRequestsTab } from "@/features/dashboard/views/team-lead-view/tabs/incoming-requests.tab";

export default async function IncomingRequestsPage() {
  const { session } = await requirePagePlatform();
  const { role } = session.user;

  if (isAdminRole(role)) {
    return <IncomingRequestTab />;
  }

  if (isTeamLeadRole(role)) {
    return <TeamIncomingRequestsTab />;
  }

  redirect("/dashboard/overview");
}
