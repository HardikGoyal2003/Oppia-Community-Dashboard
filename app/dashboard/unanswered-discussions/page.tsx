import { redirect } from "next/navigation";
import { requirePagePlatform } from "@/lib/auth/session";
import UnansweredDiscussionsTab from "@/features/dashboard/shared/unanswered-discussions.tab";

export default async function UnansweredDiscussionsPage() {
  const { session } = await requirePagePlatform();

  if (session.user.role === "CONTRIBUTOR") {
    redirect("/dashboard/overview");
  }

  return <UnansweredDiscussionsTab />;
}
