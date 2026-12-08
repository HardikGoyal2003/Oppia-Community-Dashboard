import { getUsersByRoles, type UserRecord } from "@/db/users/users.db";
import { getTeamById, upsertTeam } from "@/db/teams/teams.db";
import { isTeamLeadRole } from "@/lib/auth/roles";
import { TEAM_DEFINITIONS } from "@/lib/domain/team-definitions";
import type {
  TeamLead,
  TeamLeadRole,
  TeamMember,
} from "@/lib/domain/teams.types";

type TeamDataSyncSummary = {
  updatedTeamsCount: number;
};

/**
 * Builds a lookup of team ids to the current team lead and lead trainee users assigned in the users collection.
 *
 * @param users The user records to derive team leads from.
 * @returns The derived leads keyed by stable team id.
 */
function buildLeadsByTeamId(users: UserRecord[]): Map<string, TeamLead[]> {
  return new Map(
    TEAM_DEFINITIONS.map((team) => [
      team.teamId,
      users
        .filter(
          (user) =>
            isTeamLeadRole(user.role) &&
            user.platform === team.platform &&
            user.team === team.teamKey &&
            Boolean(user.githubUsername.trim()),
        )
        .map((user) => ({
          role: user.role as TeamLeadRole,
          uid: user.id,
          username: user.githubUsername,
        })),
    ]),
  );
}

/**
 * Builds a lookup of team ids to the current team member users assigned in the users collection.
 *
 * @param users The user records to derive team members from.
 * @returns The derived members keyed by stable team id.
 */
function buildMembersByTeamId(users: UserRecord[]): Map<string, TeamMember[]> {
  return new Map(
    TEAM_DEFINITIONS.map((team) => [
      team.teamId,
      users
        .filter(
          (user) =>
            user.role === "TEAM_MEMBER" &&
            user.platform === team.platform &&
            user.team === team.teamKey &&
            Boolean(user.githubUsername.trim()),
        )
        .map((user) => ({
          uid: user.id,
          username: user.githubUsername,
        })),
    ]),
  );
}

/**
 * Refreshes each team's leads, members, and metadata from the users collection,
 * then stores the result in the teams collection.
 *
 * @returns A summary of the sync outcome.
 */
export async function syncTeamData(): Promise<TeamDataSyncSummary> {
  const users = await getUsersByRoles([
    "TEAM_LEAD",
    "LEAD_TRAINEE",
    "TEAM_MEMBER",
  ]);
  const leadsByTeamId = buildLeadsByTeamId(users);
  const membersByTeamId = buildMembersByTeamId(users);
  const lastUpdated = new Date();

  await Promise.all(
    TEAM_DEFINITIONS.map(async (team) => {
      const existingTeam = await getTeamById(team.teamId);

      await upsertTeam(team.teamId, {
        lastUpdated,
        leads: leadsByTeamId.get(team.teamId) ?? existingTeam?.leads ?? [],
        members:
          membersByTeamId.get(team.teamId) ?? existingTeam?.members ?? [],
        platform: team.platform,
        teamName: team.teamName,
      });
    }),
  );

  return {
    updatedTeamsCount: TEAM_DEFINITIONS.length,
  };
}
