import { NextResponse } from "next/server";
import { isAuthorizedCronRequest } from "@/lib/auth/cron";
import { sendWeeklyActionItemDigest } from "@/lib/notifications/action-item-digest.service";

/**
 * Sends the weekly digest of action items and team job requests to team leads.
 * Idempotent per week; pass `?force=true` (still requiring CRON_SECRET) to
 * re-send intentionally.
 */
export async function GET(req: Request) {
  if (!isAuthorizedCronRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const force = new URL(req.url).searchParams.get("force") === "true";

  try {
    const summary = await sendWeeklyActionItemDigest({ force });
    return NextResponse.json(summary);
  } catch (error) {
    console.error(error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Failed to send the action items digest.",
      },
      { status: 500 },
    );
  }
}
