import type { ServerJobRequest } from "@/lib/domain/job-requests.types";
import { fetchPendingJobRequests } from "@/lib/job-requests/job-request-sheet.fetcher";

/** Overdue job requests grouped by dashboard team key. */
export type PendingJobRequestsByTeam = {
  jobsByTeam: Map<string, ServerJobRequest[]>;
  /** Every open request returned by the sheet, before the overdue filter. */
  pendingCount: number;
  /** Open requests past the overdue threshold; only these are included. */
  overdueCount: number;
  /** Overdue requests whose team value could not be mapped to a dashboard team. */
  unmatchedTeamCount: number;
};

/**
 * Reads open job requests from the sheet and groups the overdue ones by team
 * key. Requests that have not yet crossed the overdue threshold are counted but
 * not grouped, so the digest only lists jobs that have waited too long.
 *
 * @returns The grouped overdue requests and routing diagnostics.
 */
export async function getPendingJobRequestsByTeam(): Promise<PendingJobRequestsByTeam> {
  const requests = await fetchPendingJobRequests();
  const jobsByTeam = new Map<string, ServerJobRequest[]>();
  let unmatchedTeamCount = 0;
  let overdueCount = 0;

  for (const request of requests) {
    if (!request.isOverdue) {
      continue;
    }

    overdueCount += 1;

    if (!request.teamKey) {
      unmatchedTeamCount += 1;
      continue;
    }

    const existing = jobsByTeam.get(request.teamKey);

    if (existing) {
      existing.push(request);
    } else {
      jobsByTeam.set(request.teamKey, [request]);
    }
  }

  return {
    jobsByTeam,
    pendingCount: requests.length,
    overdueCount,
    unmatchedTeamCount,
  };
}
