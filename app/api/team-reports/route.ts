import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth/session";
import { getTeamReportsSnapshot } from "@/lib/team-reports/team-reports.service";

export async function GET() {
  const auth = await requireAdmin();

  if (auth.response) {
    return auth.response;
  }

  return NextResponse.json(await getTeamReportsSnapshot());
}
