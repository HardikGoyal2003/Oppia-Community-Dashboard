import { NextResponse } from "next/server";
import { parseContributionPlatform } from "@/lib/auth/auth.types";
import {
  requirePlatform,
  requireSession,
  resolveContributionPlatform,
} from "@/lib/auth/session";
import { toDbErrorResponse } from "@/lib/api/error-response";
import {
  archiveIssue,
  getArchivedIssues,
  unarchiveIssue,
} from "@/lib/archived-issues/archived-issues.service";
import type { Issue } from "@/lib/domain/issues.types";

type ArchivedIssueRequestBody = {
  issue: Issue;
  issueNumber: number;
  platform: string;
};

function isIssue(value: Issue | null | undefined): value is Issue {
  if (!value) {
    return false;
  }

  return (
    typeof value.issueNumber === "number" &&
    Number.isInteger(value.issueNumber) &&
    value.issueNumber > 0 &&
    typeof value.issueUrl === "string" &&
    typeof value.issueTitle === "string" &&
    typeof value.lastCommentCreatedAt === "string" &&
    typeof value.linkedProject === "string"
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

  const archivedIssues = await getArchivedIssues(auth.platform);
  return NextResponse.json({ archivedIssues });
}

export async function POST(req: Request) {
  const auth = await requireSession();

  if (auth.response) {
    return auth.response;
  }

  const { session } = auth;
  const body = (await req.json()) as ArchivedIssueRequestBody;
  const requestedPlatform = parseContributionPlatform(body.platform);

  // Admins may modify any platform; everyone else is limited to the
  // platform selected during sign-up.
  const platform = resolveContributionPlatform(session, requestedPlatform);

  if (!platform || !isIssue(body.issue)) {
    return NextResponse.json(
      { error: "Invalid archived issue payload." },
      { status: 400 },
    );
  }

  try {
    await archiveIssue(
      {
        issueNumber: body.issue.issueNumber,
        issueUrl: body.issue.issueUrl,
        issueTitle: body.issue.issueTitle,
        lastCommentCreatedAt: body.issue.lastCommentCreatedAt,
        linkedProject: body.issue.linkedProject,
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
  const body = (await req.json()) as ArchivedIssueRequestBody;
  const requestedPlatform = parseContributionPlatform(body.platform);

  // Admins may modify any platform; everyone else is limited to the
  // platform selected during sign-up.
  const platform = resolveContributionPlatform(session, requestedPlatform);

  if (
    !platform ||
    typeof body.issueNumber !== "number" ||
    !Number.isInteger(body.issueNumber) ||
    body.issueNumber <= 0
  ) {
    return NextResponse.json(
      { error: "Invalid archived issue payload." },
      { status: 400 },
    );
  }

  try {
    await unarchiveIssue(body.issueNumber, platform);
  } catch (error) {
    const response = toDbErrorResponse(error);

    if (response) {
      return response;
    }

    throw error;
  }

  return NextResponse.json({ success: true });
}
