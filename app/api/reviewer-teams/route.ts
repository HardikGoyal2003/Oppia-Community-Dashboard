import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import {
  ReviewerTeamsDataNotFoundError,
  getReviewerTeamsDashboard,
} from "@/lib/reviewer-teams/reviewer-teams-dashboard.service";

export async function GET() {
  const auth = await requireAdmin();

  if (auth.response) {
    return auth.response;
  }

  try {
    return NextResponse.json(await getReviewerTeamsDashboard());
  } catch (error) {
    if (error instanceof ReviewerTeamsDataNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }

    throw error;
  }
}
