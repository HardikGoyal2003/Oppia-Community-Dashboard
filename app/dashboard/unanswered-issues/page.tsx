import { redirect } from "next/navigation";
import { requirePagePlatform } from "@/lib/auth/session";
import UnansweredIssuesTab from "@/features/dashboard/shared/unanswered-issues.tab";

export default async function UnansweredIssuesPage() {
  const { session } = await requirePagePlatform();
  const { role } = session.user;

  if (role === "CONTRIBUTOR" || role === "TEAM_MEMBER") {
    redirect("/dashboard/overview");
  }

  return <UnansweredIssuesTab />;
}
