import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/auth/cron";
import { syncTeamMemberSheet } from "@/lib/team-member-sheet/sync-team-member-sheet.service";

/**
 * Compares the public team member sheets with registered dashboard users.
 */
export async function GET(req: Request) {
  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const summary = await syncTeamMemberSheet();
    return NextResponse.json(summary);
  } catch (error) {
    console.error(error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to sync team member sheets.",
      },
      { status: 500 },
    );
  }
}
