import { NextResponse } from "next/server";
import { requirePlatform } from "@/lib/auth/session";
import {
  getContributorJourneySnapshotByUid,
  markContributorJourneyManualItemCompletedByUid,
} from "@/lib/contributor-journey/contributor-journey.service";
import { toDbErrorResponse } from "@/lib/api/error-response";

type ContributorJourneyPatchBody = {
  itemId: string;
};

/**
 * Returns the persisted contributor journey progress merged with roadmap config.
 *
 * @returns The current contributor journey snapshot for the signed-in user.
 */
export async function GET() {
  const auth = await requirePlatform();

  if (auth.response) {
    return auth.response;
  }

  const { session, platform } = auth;
  const snapshot = await getContributorJourneySnapshotByUid(
    session.user.id,
    platform,
  );
  return NextResponse.json(snapshot);
}

/**
 * Marks one manual contributor journey item as completed. Completion is one-way.
 *
 * @param req The incoming request carrying a stable item id.
 * @returns The updated contributor journey snapshot.
 */
export async function PATCH(req: Request) {
  const auth = await requirePlatform();

  if (auth.response) {
    return auth.response;
  }

  const { session, platform } = auth;
  const body = (await req
    .json()
    .catch(() => null)) as ContributorJourneyPatchBody | null;

  if (!body?.itemId) {
    return NextResponse.json({ error: "Invalid itemId." }, { status: 400 });
  }

  const itemId = body.itemId.trim();

  try {
    const progress = await markContributorJourneyManualItemCompletedByUid(
      session.user.id,
      platform,
      itemId,
    );
    const snapshot = await getContributorJourneySnapshotByUid(
      session.user.id,
      platform,
      progress,
    );
    return NextResponse.json(snapshot);
  } catch (error) {
    const response = toDbErrorResponse(error);

    if (response) {
      return response;
    }

    throw error;
  }
}
