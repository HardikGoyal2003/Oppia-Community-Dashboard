import { redirect } from "next/navigation";
import { isAdminRole } from "@/lib/auth/roles";
import { requirePagePlatform } from "@/lib/auth/session";
import MyContributionJourneyTab from "@/features/dashboard/views/contributor-view/components/my-contribution-journey.tab";

export default async function MyContributionJourneyPage() {
  const { session, platform } = await requirePagePlatform();
  const { role } = session.user;

  if (isAdminRole(role)) {
    redirect("/dashboard/incoming-requests");
  }

  if (role !== "CONTRIBUTOR") {
    redirect("/dashboard/overview");
  }

  return <MyContributionJourneyTab platform={platform} />;
}
