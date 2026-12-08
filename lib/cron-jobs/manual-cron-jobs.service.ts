import type {
  CronJobDefinition,
  CronJobRunResult,
} from "@/lib/domain/cron-jobs.types";
import { LibInvalidStateError } from "@/lib/lib.errors";
import { captureDailyUnansweredIssueMetrics } from "@/lib/team-metrics/capture-daily-team-metrics.service";
import { captureDailyDiscussionMetrics } from "@/lib/discussion-metrics/capture-daily-discussion-metrics.service";
import { syncTeamData } from "@/lib/teams/sync-team-data.service";
import { syncOrgMeta } from "@/lib/org-meta/sync-org-meta.service";
import { syncReviewerTeams } from "@/lib/team-activity/sync-reviewer-teams.service";
import { syncReviewCycles } from "@/lib/team-activity/sync-review-cycles.service";
import { syncPendingReviews } from "@/lib/team-activity/sync-pending-reviews.service";
import { syncTeamMemberSheet } from "@/lib/team-member-sheet/sync-team-member-sheet.service";
import { sendWeeklyActionItemDigest } from "@/lib/notifications/action-item-digest.service";

const CRON_JOBS: CronJobDefinition[] = [
  {
    key: "capture_daily_team_metrics",
    name: "Capture Daily Team Metrics",
    description:
      "Fetch unanswered issue counts for all configured teams and store a snapshot in dailyTeamMetrics.",
  },
  {
    key: "capture_daily_discussion_metrics",
    name: "Capture Daily Discussion Metrics",
    description:
      "Fetch unanswered discussion counts for each platform and store a snapshot in dailyDiscussionMetrics.",
  },
  {
    key: "sync_team_data",
    name: "Sync Team Data",
    description:
      "Refresh team leads, team members, and team metadata from the users collection.",
  },
  {
    key: "sync_org_meta",
    name: "Sync Org Meta",
    description:
      "Fetch org members and repo collaborators from GitHub and cache them in Firestore for faster unanswered-issues lookups.",
  },
  {
    key: "sync_reviewer_teams",
    name: "Sync Reviewer Teams",
    description:
      "Fetch web sub-teams and their members from GitHub under all-web-dev-teams and store in teamReviewers collection.",
  },
  {
    key: "sync_review_cycles",
    name: "Sync Review Cycles",
    description:
      "Fetch open PRs updated in the last 24h and PRs closed in the last 24h, extract completed review cycles from their timelines into reviewCycles, refresh metrics for the reviewers active in that window, and refresh the dashboard analytics snapshot. Runs daily; run before Sync Pending Reviews.",
  },
  {
    key: "sync_pending_reviews",
    name: "Sync Pending Reviews",
    description:
      "Fetch current open PR assignments and replace pendingReviews on current reviewer-team members only, leaving review cycle history and metrics untouched. Runs daily; run after Sync Review Cycles, never concurrently.",
  },
  {
    key: "sync_team_member_sheet",
    name: "Sync Team Member Sheet",
    description:
      "Read each web team's public member sheet, flag people who are not registered on the dashboard, and delete items when they register or leave the sheet. Runs daily; team reports and the weekly digest read the resulting action items.",
  },
  {
    key: "send_action_item_digest",
    name: "Send Action Items Digest",
    description:
      "Sync action items, read server job requests that have been waiting too long for each team from the shared sheet, and send the weekly digest to each team's leads.",
    supportsForce: true,
  },
];

/**
 * Lists cron jobs that can be manually triggered in development mode.
 *
 * @returns The supported cron jobs.
 */
export function listAvailableCronJobs(): CronJobDefinition[] {
  return CRON_JOBS;
}

/**
 * Runs a supported cron job and returns a human-readable summary.
 *
 * @param jobKey The cron job key to execute.
 * @param options Optional run options; `force` bypasses idempotency for jobs
 * that support it.
 * @returns The executed job result.
 */
export async function runCronJob(
  jobKey: string,
  options: { force?: boolean } = {},
): Promise<CronJobRunResult> {
  const job = CRON_JOBS.find((item) => item.key === jobKey);

  if (!job) {
    throw new LibInvalidStateError("CronJob", `Unknown cron job: ${jobKey}`);
  }

  const startedAt = new Date();
  const force = job.supportsForce ? Boolean(options.force) : false;

  switch (job.key) {
    case "capture_daily_team_metrics": {
      const result = await captureDailyUnansweredIssueMetrics();
      const finishedAt = new Date();

      return {
        finishedAt,
        jobKey: job.key,
        jobName: job.name,
        startedAt,
        summary: [
          "Cron job completed.",
          `Captured at: ${finishedAt.toLocaleString("en-IN")}.`,
          `Date key: ${result.dateKey}.`,
          `Total teams: ${result.totalTeams}.`,
          ...result.teams.map(
            (team) =>
              `${team.platform} / ${team.teamName}: ${team.unansweredIssuesCount} unanswered issues.`,
          ),
        ].join("\n"),
      };
    }
    case "capture_daily_discussion_metrics": {
      const result = await captureDailyDiscussionMetrics();
      const finishedAt = new Date();

      return {
        finishedAt,
        jobKey: job.key,
        jobName: job.name,
        startedAt,
        summary: [
          "Cron job completed.",
          `Captured at: ${finishedAt.toLocaleString("en-IN")}.`,
          `Date key: ${result.dateKey}.`,
          ...result.platforms.map(
            (platformMetric) =>
              `${platformMetric.platform}: ${platformMetric.unansweredDiscussionsCount} unanswered discussions.`,
          ),
        ].join("\n"),
      };
    }
    case "sync_team_data": {
      const result = await syncTeamData();
      const finishedAt = new Date();

      return {
        finishedAt,
        jobKey: job.key,
        jobName: job.name,
        startedAt,
        summary: [
          "Cron job completed.",
          `Captured at: ${finishedAt.toLocaleString("en-IN")}.`,
          `Updated teams: ${result.updatedTeamsCount}.`,
        ].join("\n"),
      };
    }
    case "sync_org_meta": {
      const result = await syncOrgMeta();
      const finishedAt = new Date();

      return {
        finishedAt,
        jobKey: job.key,
        jobName: job.name,
        startedAt,
        summary: [
          "Cron job completed.",
          `Platforms: ${result.platforms.join(", ")}.`,
          `Org members: ${result.orgMemberCount}.`,
          `Collaborators: ${result.collaboratorCount}.`,
          `Last updated: ${result.lastUpdated}.`,
        ].join("\n"),
      };
    }
    case "sync_reviewer_teams": {
      const result = await syncReviewerTeams();
      const finishedAt = new Date();

      return {
        finishedAt,
        jobKey: job.key,
        jobName: job.name,
        startedAt,
        summary: [
          "Cron job completed.",
          `Platform: ${result.platform}.`,
          `Synced ${result.syncedTeamsCount} teams with ${result.totalMembersCount} members.`,
          `Initial docs created: ${result.initialDocsCreated}.`,
          `Team memberships updated: ${result.teamsUpdated}.`,
          `Last synced: ${finishedAt.toLocaleString("en-IN")}.`,
        ].join("\n"),
      };
    }
    case "sync_review_cycles": {
      const result = await syncReviewCycles();
      const finishedAt = new Date();

      return {
        finishedAt,
        jobKey: job.key,
        jobName: job.name,
        startedAt,
        summary: [
          "Cron job completed.",
          `Completed cycles: ${result.completedCyclesCount}.`,
          `New cycles: ${result.newCyclesCount}.`,
          `Updated reviewers: ${result.updatedReviewersCount}.`,
          `Finished at: ${finishedAt.toLocaleString("en-IN")}.`,
        ].join("\n"),
      };
    }
    case "sync_pending_reviews": {
      const result = await syncPendingReviews();
      const finishedAt = new Date();

      return {
        finishedAt,
        jobKey: job.key,
        jobName: job.name,
        startedAt,
        summary: [
          "Cron job completed.",
          `Pending reviews synced: ${result.pendingReviewsCount}.`,
          `Updated reviewers: ${result.updatedReviewersCount}.`,
          `Finished at: ${finishedAt.toLocaleString("en-IN")}.`,
        ].join("\n"),
      };
    }
    case "sync_team_member_sheet": {
      const result = await syncTeamMemberSheet();
      const finishedAt = new Date();

      return {
        finishedAt,
        jobKey: job.key,
        jobName: job.name,
        startedAt,
        summary: [
          "Cron job completed.",
          `Missing people: ${result.totalOpenCount}.`,
          ...result.teams.map(
            (team) =>
              `${team.teamKey}: ${team.missingCount} missing, ${team.newlyFlaggedCount} new, ${team.deletedCount} deleted, ${team.sheetMemberCount} rows in the sheet${team.error ? ` — ERROR: ${team.error}` : ""}.`,
          ),
          `Finished at: ${finishedAt.toLocaleString("en-IN")}.`,
        ].join("\n"),
      };
    }
    case "send_action_item_digest": {
      const result = await sendWeeklyActionItemDigest({ force });
      const finishedAt = new Date();

      return {
        finishedAt,
        jobKey: job.key,
        jobName: job.name,
        startedAt,
        summary: [
          force ? "Cron job completed (forced resend)." : "Cron job completed.",
          `Digest period (week starting): ${result.periodKey}.`,
          `Teams with active items or jobs: ${result.teamsConsidered}.`,
          `Teams notified: ${result.teamsNotified}.`,
          `Pending job requests: ${result.jobRequests.pendingCount} open, ${result.jobRequests.overdueCount} overdue and included (${result.jobRequests.unmatchedTeamCount} without a matching team).`,
          ...(result.jobRequests.error
            ? [`Job request sheet error: ${result.jobRequests.error}`]
            : []),
          ...result.teams.map(
            (team) =>
              `${team.teamKey}: ${team.itemCount} action item(s), ${team.jobRequestCount} job(s), ${team.recipientCount} recipient(s) — ${team.channelOutcomes
                .map(
                  (outcome) =>
                    `${outcome.channel}: ${outcome.status} (${outcome.detail})`,
                )
                .join(", ")}.`,
          ),
          ...(result.skippedTeamKeys.length > 0
            ? [
                `Skipped (no active items or jobs, or no leads): ${result.skippedTeamKeys.join(", ")}.`,
              ]
            : []),
        ].join("\n"),
      };
    }
    default:
      throw new LibInvalidStateError(
        "CronJob",
        `No cron runner registered for job: ${jobKey}`,
      );
  }
}
