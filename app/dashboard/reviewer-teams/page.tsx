import { redirect } from "next/navigation";
import { isAdminRole } from "@/lib/auth/roles";
import { requirePagePlatform } from "@/lib/auth/session";
import { ReviewerReportsTab } from "@/features/dashboard/views/tech-lead-view/tabs/reviewer-teams.tab";

export default async function ReviewerTeamsPage() {
  const { session } = await requirePagePlatform();

  if (!isAdminRole(session.user.role)) {
    redirect("/dashboard/overview");
  }

  return <ReviewerReportsTab />;
}
