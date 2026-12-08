import { NextResponse } from "next/server";
import { parseContributionPlatform } from "@/lib/auth/auth.types";
import { isAssignableUserRole } from "@/lib/auth/roles";
import { requireAdmin, requireSession } from "@/lib/auth/session";
import { toDbErrorResponse } from "@/lib/api/error-response";
import { PendingMemberAccessRequestError } from "@/db/db.errors";
import {
  listPendingAdminMemberAccessRequests,
  resolveAdminMemberAccessRequest,
  submitMemberAccessRequest,
} from "@/lib/member-access-requests/member-access-requests.service";

export async function GET(req: Request) {
  const auth = await requireAdmin();

  if (auth.response) {
    return auth.response;
  }

  const { searchParams } = new URL(req.url);
  const platform =
    parseContributionPlatform(searchParams.get("platform")) ?? undefined;

  const requests = await listPendingAdminMemberAccessRequests(platform);
  return NextResponse.json({
    pending: requests,
  });
}

export async function POST(req: Request) {
  const auth = await requireSession();

  if (auth.response) {
    return auth.response;
  }

  const { session } = auth;
  const body = await req.json();
  const team = typeof body.team === "string" ? body.team.trim() : "";
  const role = typeof body.role === "string" ? body.role.trim() : "";
  const note = typeof body.note === "string" ? body.note.trim() : "";

  if (!team || !role || !isAssignableUserRole(role)) {
    return NextResponse.json(
      { error: "Missing or invalid fields: team, role." },
      { status: 400 },
    );
  }

  const { githubUsername: username, platform } = session.user;

  if (!username) {
    return NextResponse.json(
      {
        error:
          "No GitHub username was found on your account. Please sign out and sign in again.",
      },
      { status: 400 },
    );
  }

  if (!platform) {
    return NextResponse.json(
      { error: "No contribution platform was found on your account." },
      { status: 400 },
    );
  }

  try {
    await submitMemberAccessRequest({
      userId: session.user.id,
      platform,
      team,
      role,
      note,
      username,
    });
  } catch (error) {
    if (error instanceof PendingMemberAccessRequestError) {
      return NextResponse.json(
        {
          error: "You already have a pending team access request.",
          pendingRequest: {
            role: error.request.role,
            team: error.request.team,
            note: error.request.note,
            createdAt: error.request.createdAt.toISOString(),
          },
        },
        { status: 409 },
      );
    }

    const response = toDbErrorResponse(error);

    if (response) {
      return response;
    }

    throw error;
  }

  return NextResponse.json({ success: true });
}

export async function PATCH(req: Request) {
  const auth = await requireAdmin();

  if (auth.response) {
    return auth.response;
  }

  const { session } = auth;
  const body = await req.json();
  const requestId =
    typeof body.requestId === "string" ? body.requestId.trim() : "";
  const decision =
    typeof body.decision === "string" ? body.decision.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (!requestId || !decision || !["ACCEPT", "DECLINE"].includes(decision)) {
    return NextResponse.json(
      { error: "Invalid requestId/decision payload." },
      { status: 400 },
    );
  }

  if (decision === "DECLINE" && !reason) {
    return NextResponse.json(
      { error: "Decline reason is required." },
      { status: 400 },
    );
  }

  try {
    await resolveAdminMemberAccessRequest({
      requestId,
      decision: decision as "ACCEPT" | "DECLINE",
      reason,
      actor: {
        role: session.user.role,
        team: session.user.team ?? null,
        platform: session.user.platform ?? null,
        githubUsername: session.user.githubUsername,
      },
    });
  } catch (error) {
    const response = toDbErrorResponse(error);

    if (response) {
      return response;
    }

    throw error;
  }

  return NextResponse.json({ success: true });
}
