import { NextResponse } from "next/server";
import { requireTeamLead } from "@/lib/auth/session";
import { toDbErrorResponse } from "@/lib/api/error-response";
import {
  listPendingTeamMemberAccessRequests,
  resolveTeamMemberAccessRequest,
} from "@/lib/member-access-requests/member-access-requests.service";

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

  const requests = await listPendingTeamMemberAccessRequests(platform, team);

  return NextResponse.json({
    pending: requests,
  });
}

export async function PATCH(req: Request) {
  const auth = await requireTeamLead();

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

  const { team, platform, githubUsername } = session.user;

  if (!team || !platform) {
    return NextResponse.json(
      { error: "Your team assignment is incomplete." },
      { status: 400 },
    );
  }

  try {
    await resolveTeamMemberAccessRequest({
      requestId,
      decision: decision as "ACCEPT" | "DECLINE",
      reason,
      actor: {
        role: session.user.role,
        team: session.user.team ?? null,
        platform: session.user.platform ?? null,
        githubUsername,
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
