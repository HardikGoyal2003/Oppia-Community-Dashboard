import type { ServerJobRequest } from "@/lib/domain/job-requests.types";
import { fetchPendingJobRequests } from "@/lib/job-requests/job-request-sheet.fetcher";

/** Pending job requests grouped by dashboard team key. */
export type PendingJobRequestsByTeam = {
  jobsByTeam: Map<string, ServerJobRequest[]>;
  /** Every pending request returned by the sheet, including unmapped teams. */
  pendingCount: number;
  /** Requests whose team value could not be mapped to a dashboard team. */
  unmatchedTeamCount: number;
};

/**
 * Reads pending job requests from the sheet and groups them by team key.
 *
 * @returns The grouped requests and routing diagnostics.
 */
export async function getPendingJobRequestsByTeam(): Promise<PendingJobRequestsByTeam> {
  const requests = await fetchPendingJobRequests();
  const jobsByTeam = new Map<string, ServerJobRequest[]>();
  let unmatchedTeamCount = 0;

  for (const request of requests) {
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
    unmatchedTeamCount,
  };
}
