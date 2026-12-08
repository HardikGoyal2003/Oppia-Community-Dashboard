import { requirePagePlatform } from "@/lib/auth/session";
import { MyReviewerReportsTab } from "@/features/dashboard/shared/my-reviewer-reports/components/my-reviewer-reports.tab";

export default async function MyReviewerReportsPage() {
  await requirePagePlatform();

  return <MyReviewerReportsTab />;
}
