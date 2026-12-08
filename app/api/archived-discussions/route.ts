import { NextResponse } from "next/server";
import { parseContributionPlatform } from "@/lib/auth/auth.types";
import {
  requirePlatform,
  requireSession,
  resolveContributionPlatform,
} from "@/lib/auth/session";
import { toDbErrorResponse } from "@/lib/api/error-response";
import {
  archiveDiscussion,
  getArchivedDiscussions,
  unarchiveDiscussion,
} from "@/lib/archived-discussions/archived-discussions.service";
import type { Discussion } from "@/lib/domain/discussions.types";

type ArchivedDiscussionRequestBody = {
  discussion: Discussion;
  discussionNumber: number;
  platform: string;
};

function isDiscussion(
  value: Discussion | null | undefined,
): value is Discussion {
  if (!value) {
    return false;
  }

  return (
    typeof value.discussionNumber === "number" &&
    Number.isInteger(value.discussionNumber) &&
    value.discussionNumber > 0 &&
    typeof value.discussionUrl === "string" &&
    typeof value.discussionTitle === "string" &&
    typeof value.createdAt === "string"
  );
}

export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const requestedPlatform = parseContributionPlatform(
    searchParams.get("platform"),
  );

  // Admins may inspect any platform; everyone else is limited to the
  // platform selected during sign-up.
  const auth = await requirePlatform(requestedPlatform);

  if (auth.response) {
    return auth.response;
  }

  const archivedDiscussions = await getArchivedDiscussions(auth.platform);
  return NextResponse.json({ archivedDiscussions });
}

export async function POST(req: Request) {
  const auth = await requireSession();

  if (auth.response) {
    return auth.response;
  }

  const { session } = auth;
  const body = (await req.json()) as ArchivedDiscussionRequestBody;
  const requestedPlatform = parseContributionPlatform(body.platform);

  // Admins may modify any platform; everyone else is limited to the
  // platform selected during sign-up.
  const platform = resolveContributionPlatform(session, requestedPlatform);

  if (!platform || !isDiscussion(body.discussion)) {
    return NextResponse.json(
      { error: "Invalid archived discussion payload." },
      { status: 400 },
    );
  }

  try {
    await archiveDiscussion(
      {
        discussionNumber: body.discussion.discussionNumber,
        discussionUrl: body.discussion.discussionUrl,
        discussionTitle: body.discussion.discussionTitle,
        createdAt: body.discussion.createdAt,
      },
      platform,
      session.user.githubUsername,
    );
  } catch (error) {
    const response = toDbErrorResponse(error);

    if (response) {
      return response;
    }

    throw error;
  }

  return NextResponse.json({ success: true });
}

export async function DELETE(req: Request) {
  const auth = await requireSession();

  if (auth.response) {
    return auth.response;
  }

  const { session } = auth;
  const body = (await req.json()) as ArchivedDiscussionRequestBody;
  const requestedPlatform = parseContributionPlatform(body.platform);

  // Admins may modify any platform; everyone else is limited to the
  // platform selected during sign-up.
  const platform = resolveContributionPlatform(session, requestedPlatform);

  if (
    !platform ||
    typeof body.discussionNumber !== "number" ||
    !Number.isInteger(body.discussionNumber) ||
    body.discussionNumber <= 0
  ) {
    return NextResponse.json(
      { error: "Invalid archived discussion payload." },
      { status: 400 },
    );
  }

  try {
    await unarchiveDiscussion(body.discussionNumber, platform);
  } catch (error) {
    const response = toDbErrorResponse(error);

    if (response) {
      return response;
    }

    throw error;
  }

  return NextResponse.json({ success: true });
}
