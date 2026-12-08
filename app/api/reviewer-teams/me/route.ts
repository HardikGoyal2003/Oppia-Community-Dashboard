import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import { getMyReviewerReport } from "@/lib/reviewer-teams/reviewer-teams-dashboard.service";

export async function GET() {
  const auth = await requireSession();

  if (auth.response) {
    return auth.response;
  }

  const githubUsername = auth.session.user.githubUsername.trim();

  if (!githubUsername) {
    return NextResponse.json(
      { error: "Your GitHub username is unavailable. Please sign in again." },
      { status: 400 },
    );
  }

  const report = await getMyReviewerReport(githubUsername);

  return NextResponse.json({ report });
}
