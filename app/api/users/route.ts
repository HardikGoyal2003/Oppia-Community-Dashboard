import { NextResponse } from "next/server";
import { parseContributionPlatform } from "@/lib/auth/auth.types";
import { isAssignableUserRole } from "@/lib/auth/roles";
import { requireAdmin } from "@/lib/auth/session";
import { toDbErrorResponse } from "@/lib/api/error-response";
import {
  getManagedUsers,
  updateManagedUserAccess,
} from "@/lib/users/users.service";

export async function GET(req: Request) {
  const auth = await requireAdmin();

  if (auth.response) {
    return auth.response;
  }

  const { searchParams } = new URL(req.url);
  const platform =
    parseContributionPlatform(searchParams.get("platform")) ?? undefined;

  const users = await getManagedUsers(platform);
  return NextResponse.json(users);
}

export async function PATCH(req: Request) {
  const auth = await requireAdmin();

  if (auth.response) {
    return auth.response;
  }

  const { session } = auth;
  const body = await req.json();
  const uid = typeof body.uid === "string" ? body.uid.trim() : "";
  const role = typeof body.role === "string" ? body.role.trim() : "";
  const team = typeof body.team === "string" ? body.team.trim() : null;
  const githubUsername =
    typeof body.githubUsername === "string" ? body.githubUsername.trim() : "";
  const reason = typeof body.reason === "string" ? body.reason.trim() : "";

  if (
    !uid ||
    !role ||
    !isAssignableUserRole(role) ||
    !githubUsername ||
    !reason
  ) {
    return NextResponse.json(
      { error: "Invalid payload for user update." },
      { status: 400 },
    );
  }

  try {
    await updateManagedUserAccess({
      uid,
      role,
      team,
      githubUsername,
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
