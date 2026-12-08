import { NextResponse } from "next/server";
import { requireTeamLead } from "@/lib/auth/session";
import { getTeamReportForAssignment } from "@/lib/team-reports/team-reports.service";

export async function GET() {
  const auth = await requireTeamLead();

  if (auth.response) {
    return auth.response;
  }

  const { team, platform } = auth.session.user;

  if (!team || !platform) {
    return NextResponse.json(
      { error: "Your team assignment is incomplete." },
      { status: 400 },
    );
  }

  const report = await getTeamReportForAssignment(team, platform);

  if (!report) {
    return NextResponse.json(
      { error: "No team report found for your assignment." },
      { status: 404 },
    );
  }

  return NextResponse.json({ report });
}
