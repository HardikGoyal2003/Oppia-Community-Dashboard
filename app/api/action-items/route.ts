import { NextResponse } from "next/server";
import { toDbErrorResponse } from "@/lib/api/error-response";
import { isAdminRole, isTeamLeadRole } from "@/lib/auth/roles";
import { requireSession } from "@/lib/auth/session";
import {
  getSyncedActionItems,
  getTeamIdForKey,
} from "@/lib/action-items/action-items.service";

/**
 * Returns the tracked action items for the caller's scope, syncing them from
 * the latest team reports first and merging in applications and overdue jobs, so the
 * dashboard and team reports always reflect current data.
 */
export async function GET(req: Request) {
  const auth = await requireSession();

  if (auth.response) {
    return auth.response;
  }

  const { role, team } = auth.session.user;
  const isLead = isTeamLeadRole(role);
  const isAdmin = isAdminRole(role);

  if (!isLead && !isAdmin) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
  }

  try {
    let teamId: string | null | undefined;

    if (isLead) {
      if (!team) {
        return NextResponse.json(
          { error: "You are not assigned to any team." },
          { status: 400 },
        );
      }

      teamId = getTeamIdForKey(team);
      if (!teamId) {
        return NextResponse.json({ error: "Unknown team." }, { status: 400 });
      }
    } else {
      const teamFilter = new URL(req.url).searchParams.get("team");
      if (teamFilter) {
        teamId = getTeamIdForKey(teamFilter);
        if (!teamId) {
          return NextResponse.json({ error: "Unknown team." }, { status: 400 });
        }
      }
    }

    const items = await getSyncedActionItems({ teamId });

    return NextResponse.json({
      items,
      count: items.length,
    });
  } catch (error) {
    const response = toDbErrorResponse(error);

    if (response) {
      return response;
    }

    throw error;
  }
}
