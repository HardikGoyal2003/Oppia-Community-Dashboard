import { NextResponse } from "next/server";
import { requirePlatform } from "@/lib/auth/session";
import { JOURNEY_VERIFICATION_KINDS } from "@/lib/domain/contributor-journey.types";
import type { JourneyVerificationKind } from "@/lib/domain/contributor-journey.types";
import { verifyContributorJourneyMilestoneByUid } from "@/lib/contributor-journey/contributor-journey-verification.service";
import { GitHubRestError } from "@/lib/github/github.rest";
import { toDbErrorResponse } from "@/lib/api/error-response";

type VerificationRequestBody = {
  url: string;
};

function parseVerificationKind(value: string): JourneyVerificationKind | null {
  return JOURNEY_VERIFICATION_KINDS.includes(value as JourneyVerificationKind)
    ? (value as JourneyVerificationKind)
    : null;
}

/**
 * Verifies and persists one contributor journey milestone proof URL.
 *
 * @param kind The stable verification kind (first-issue-claim, first-pr-merge, or second-pr-merge).
 * @param req The incoming request with proof URL.
 * @returns The verification result.
 */
export async function POST(
  req: Request,
  { params }: { params: Promise<{ kind: string }> },
) {
  const auth = await requirePlatform();

  if (auth.response) {
    return auth.response;
  }

  const { session, platform } = auth;
  const { kind } = await params;
  const parsedKind = parseVerificationKind(kind);

  if (!parsedKind) {
    return NextResponse.json(
      { error: "Invalid verification kind." },
      { status: 400 },
    );
  }

  const body = (await req
    .json()
    .catch(() => null)) as VerificationRequestBody | null;

  if (!body?.url) {
    return NextResponse.json(
      { error: "Verification URL is required." },
      { status: 400 },
    );
  }

  const url = body.url.trim();

  try {
    const verification = await verifyContributorJourneyMilestoneByUid(
      session.user.id,
      platform,
      parsedKind,
      url,
      session.user.githubUsername,
    );

    return NextResponse.json(verification);
  } catch (error) {
    const response = toDbErrorResponse(error);

    if (response) {
      return response;
    }

    if (error instanceof GitHubRestError) {
      return NextResponse.json(
        { error: error.message, details: error.details },
        { status: 502 },
      );
    }

    throw error;
  }
}
