import { NextResponse } from "next/server";
import { isTeamLeadAssignableRole, isUserRole } from "@/lib/auth/roles";
import { requireTeamLead } from "@/lib/auth/session";
import { toDbErrorResponse } from "@/lib/api/error-response";
import {
  getTeamMembers,
  updateTeamMemberAccess,
} from "@/lib/users/users.service";

export async function GET() {
  const auth = await requireTeamLead();

  if (auth.response) {
    return auth.response;
  }

  const { team } = auth.session.user;

  if (!team) {
    return NextResponse.json(
      { error: "You are not assigned to any team." },
      { status: 400 },
    );
  }

  const members = await getTeamMembers(team);
  return NextResponse.json(members);
}

export async function PATCH(req: Request) {
  const auth = await requireTeamLead();

  if (auth.response) {
    return auth.response;
  }

  const { session } = auth;
  const { team: callerTeam } = session.user;

  if (!callerTeam) {
    return NextResponse.json(
      { error: "You are not assigned to any team." },
      { status: 400 },
    );
  }

  const body = await req.json();
  const uid = typeof body.uid === "string" ? body.uid.trim() : "";
  const role = typeof body.role === "string" ? body.role.trim() : "";
  const requestedTeam = typeof body.team === "string" ? body.team.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (
    !uid ||
    !role ||
    !isUserRole(role) ||
    !isTeamLeadAssignableRole(role) ||
    !reason
  ) {
    return NextResponse.json(
      { error: "Invalid payload for user update." },
      { status: 400 },
    );
  }

  if (requestedTeam && requestedTeam !== callerTeam) {
    return NextResponse.json(
      {
        error: "You do not have permission to assign users to another team.",
      },
      { status: 403 },
    );
  }

  try {
    await updateTeamMemberAccess({
      uid,
      role,
      team: callerTeam,
      reason,
      actor: {
        role: session.user.role,
        team: session.user.team ?? null,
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
