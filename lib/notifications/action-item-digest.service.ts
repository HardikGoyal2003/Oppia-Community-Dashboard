import {
  getNotificationDeliveryById,
  recordNotificationDelivery,
} from "@/db/notification-deliveries/notification-deliveries.db";
import {
  getActionItems,
  markActionItemsNotified,
} from "@/db/action-items/action-items.db";
import { getUsersByTeam } from "@/db/users/users.db";
import { isTeamLeadRole } from "@/lib/auth/roles";
import { getAppBaseUrl } from "@/lib/config/server";
import { resolveTeamLeadEmail } from "@/lib/config/lead-emails";
import {
  buildJobRequestSheetUrl,
  JOB_REQUEST_SHEET_SOURCE,
} from "@/lib/config/job-request-sheet.constants";
import { syncActionItems } from "@/lib/action-items/action-items.service";
import type {
  ActionItemModel,
  ActionItemSyncSummary,
} from "@/lib/domain/action-items.types";
import type { ServerJobRequest } from "@/lib/domain/job-requests.types";
import type {
  NotificationChannelKey,
  NotificationDeliveryStatus,
} from "@/lib/domain/notifications.types";
import { TEAM_DEFINITIONS_BY_KEY } from "@/lib/domain/team-definitions";
import { getPendingJobRequestsByTeam } from "@/lib/job-requests/job-request-sheet.service";
import { NOTIFICATION_CHANNELS } from "@/lib/notifications/channels";
import {
  buildWeeklyActionItemsDigest,
  type WeeklyDigestItem,
  type WeeklyDigestJob,
} from "@/lib/notifications/templates/action-items-weekly-digest.template";
import { getIstDateKey, getIstWeekStartDateKey } from "@/lib/utils/date.utils";

/** Delivery kind recorded for weekly action-item digests. */
const WEEKLY_ACTION_ITEMS_DIGEST_KIND = "weekly_action_items_digest";

type DigestChannelOutcome = {
  channel: NotificationChannelKey;
  status: NotificationDeliveryStatus;
  detail: string;
};

/** Outcome of reading pending job requests for this digest run. */
type DigestJobRequestSummary = {
  pendingCount: number;
  unmatchedTeamCount: number;
  overdueCount: number;
  error: string | null;
};

type DigestTeamOutcome = {
  teamKey: string;
  teamName: string;
  itemCount: number;
  jobRequestCount: number;
  recipientCount: number;
  /** Recipients without a usable email address (in-app still reached them). */
  recipientsWithoutEmail: number;
  channelOutcomes: DigestChannelOutcome[];
};

type ActionItemDigestSummary = {
  force: boolean;
  periodKey: string;
  synced: ActionItemSyncSummary;
  jobRequests: DigestJobRequestSummary;
  teamsConsidered: number;
  teamsNotified: number;
  skippedTeamKeys: string[];
  teams: DigestTeamOutcome[];
  startedAt: string;
  finishedAt: string;
};

/**
 * Builds the deterministic delivery id used for idempotency.
 *
 * @param periodKey The IST week-start date key.
 * @param teamKey The team key.
 * @param channel The notification channel key.
 * @returns The delivery document id.
 */
function buildDeliveryId(
  periodKey: string,
  teamKey: string,
  channel: NotificationChannelKey,
): string {
  return [WEEKLY_ACTION_ITEMS_DIGEST_KIND, periodKey, teamKey, channel]
    .map((part) => part.trim().replace(/[^A-Za-z0-9_-]+/g, "_"))
    .join("__");
}

/**
 * Resolves digest recipients: the team's leads, with their best-known email.
 *
 * @param teamKey The team key stored on user records.
 * @returns The lead recipients for the team.
 */
async function getDigestRecipientsForTeam(
  teamKey: string,
): Promise<Array<{ uid: string; email: string | null; fullName: string }>> {
  const users = await getUsersByTeam(teamKey);

  return users
    .filter((user) => isTeamLeadRole(user.role))
    .map((user) => ({
      uid: user.id,
      email: resolveTeamLeadEmail(teamKey) ?? (user.email?.trim() || null),
      fullName: user.fullName?.trim() || user.githubUsername,
    }));
}

/**
 * Groups current action items by team key.
 *
 * @param items All persisted action items.
 * @returns Active items keyed by team key.
 */
function groupActiveItemsByTeam(
  items: ActionItemModel[],
): Map<string, ActionItemModel[]> {
  const groups = new Map<string, ActionItemModel[]>();

  for (const item of items) {
    const existing = groups.get(item.teamKey);

    if (existing) {
      existing.push(item);
    } else {
      groups.set(item.teamKey, [item]);
    }
  }

  return groups;
}

/**
 * Loads pending job requests from the tracking sheet. A sheet failure is
 * reported in the summary instead of blocking the action-item digest.
 *
 * @returns The jobs grouped by team and a diagnostic summary.
 */
async function loadPendingJobRequests(): Promise<{
  jobsByTeam: Map<string, ServerJobRequest[]>;
  summary: DigestJobRequestSummary;
}> {
  try {
    const result = await getPendingJobRequestsByTeam();

    return {
      jobsByTeam: result.jobsByTeam,
      summary: {
        pendingCount: result.pendingCount,
        unmatchedTeamCount: result.unmatchedTeamCount,
        overdueCount: result.overdueCount,
        error: null,
      },
    };
  } catch (error) {
    return {
      jobsByTeam: new Map(),
      summary: {
        pendingCount: 0,
        unmatchedTeamCount: 0,
        overdueCount: 0,
        error:
          error instanceof Error
            ? error.message
            : "Failed to read the job request sheet.",
      },
    };
  }
}

/**
 * Syncs action items and sends the weekly digest to each team's leads through
 * every registered channel. Delivery is idempotent per (week, team, channel)
 * unless `force` is set, so overlapping cron/manual runs never double-send.
 *
 * @param options Optional run options.
 * @returns A summary of the run for cron/control-panel reporting.
 */
export async function sendWeeklyActionItemDigest(
  options: { force?: boolean } = {},
): Promise<ActionItemDigestSummary> {
  const force = options.force ?? false;
  const startedAt = new Date();
  const periodKey = getIstWeekStartDateKey(startedAt);

  const [synced, jobRequests] = await Promise.all([
    syncActionItems(),
    loadPendingJobRequests(),
  ]);
  const base: Omit<
    ActionItemDigestSummary,
    "teamsConsidered" | "teamsNotified" | "skippedTeamKeys" | "teams"
  > = {
    force,
    periodKey,
    synced,
    jobRequests: jobRequests.summary,
    startedAt: startedAt.toISOString(),
    finishedAt: startedAt.toISOString(),
  };

  const items = await getActionItems();
  const groupedItems = groupActiveItemsByTeam(items);
  const teamKeys = new Set([
    ...groupedItems.keys(),
    ...jobRequests.jobsByTeam.keys(),
  ]);
  const recipientsByTeam = new Map(
    await Promise.all(
      Array.from(teamKeys).map(
        async (teamKey) =>
          [teamKey, await getDigestRecipientsForTeam(teamKey)] as const,
      ),
    ),
  );
  const appBaseUrl = getAppBaseUrl();
  const jobRequestSheetUrl = buildJobRequestSheetUrl(JOB_REQUEST_SHEET_SOURCE);
  const teams: DigestTeamOutcome[] = [];
  const skippedTeamKeys: string[] = [];
  let teamsNotified = 0;

  for (const teamKey of teamKeys) {
    const teamItems = groupedItems.get(teamKey) ?? [];
    const teamJobs = jobRequests.jobsByTeam.get(teamKey) ?? [];
    const recipients = recipientsByTeam.get(teamKey) ?? [];
    const teamEmail = resolveTeamLeadEmail(teamKey);
    const teamName =
      teamItems[0]?.teamName ??
      TEAM_DEFINITIONS_BY_KEY[teamKey]?.teamName ??
      teamKey;
    const emailRecipients = teamEmail
      ? recipients.length > 0
        ? recipients
        : [
            {
              uid: `team-email:${teamKey}`,
              email: teamEmail,
              fullName: teamName,
            },
          ]
      : recipients;

    if (recipients.length === 0 && !teamEmail) {
      skippedTeamKeys.push(teamKey);
      continue;
    }

    const digestItems: WeeklyDigestItem[] = teamItems.map((item) => ({
      id: item.id,
      message: item.message,
      reason: item.reason,
      priority: item.priority,
      detectedAt: item.detectedAt,
      notificationCount: item.notificationCount,
    }));
    const digestJobs: WeeklyDigestJob[] = teamJobs.map((job) => ({
      submitter: job.submitter,
      waitingDays: job.waitingDays,
      isOverdue: job.isOverdue,
      prUrl: job.prUrl,
      docUrl: job.docUrl,
    }));
    const digestItemCount = digestItems.length + digestJobs.length;

    const message = buildWeeklyActionItemsDigest({
      teamName,
      dateKey: getIstDateKey(startedAt),
      appBaseUrl,
      items: digestItems,
      jobs: digestJobs,
      jobRequestSheetUrl,
    });

    const channelOutcomes: DigestChannelOutcome[] = [];
    let anyDelivered = false;

    for (const channel of NOTIFICATION_CHANNELS) {
      const deliveryId = buildDeliveryId(periodKey, teamKey, channel.key);

      if (!force) {
        const existingDelivery = await getNotificationDeliveryById(deliveryId);

        if (existingDelivery?.status === "SENT") {
          channelOutcomes.push({
            channel: channel.key,
            status: "SKIPPED",
            detail: `Already delivered for week ${periodKey}.`,
          });
          continue;
        }
      }

      const channelRecipients =
        channel.key === "EMAIL" ? emailRecipients : recipients;

      if (!channel.isAvailable()) {
        await recordNotificationDelivery({
          id: deliveryId,
          kind: WEEKLY_ACTION_ITEMS_DIGEST_KIND,
          channel: channel.key,
          teamKey,
          periodKey,
          actionItemIds: teamItems.map((item) => item.id),
          recipientUids: [],
          itemCount: digestItemCount,
          status: "SKIPPED",
          error: "Channel is not configured or is disabled.",
          recordedAt: new Date(),
        });
        channelOutcomes.push({
          channel: channel.key,
          status: "SKIPPED",
          detail: "Channel is not configured or is disabled.",
        });
        continue;
      }

      try {
        const result = await channel.send(channelRecipients, message);
        const failureSummary =
          result.failed.map((failure) => failure.reason).join(" | ") || null;
        const status: NotificationDeliveryStatus =
          result.deliveredTo.length > 0
            ? "SENT"
            : result.failed.length > 0
              ? "FAILED"
              : "SKIPPED";

        await recordNotificationDelivery({
          id: deliveryId,
          kind: WEEKLY_ACTION_ITEMS_DIGEST_KIND,
          channel: channel.key,
          teamKey,
          periodKey,
          actionItemIds: teamItems.map((item) => item.id),
          recipientUids: result.deliveredTo,
          itemCount: digestItemCount,
          status,
          error: failureSummary,
          recordedAt: new Date(),
        });

        if (status === "SENT") {
          anyDelivered = true;
        }

        channelOutcomes.push({
          channel: channel.key,
          status,
          detail:
            status === "SENT"
              ? `Delivered to ${result.deliveredTo.length} recipient(s).`
              : (failureSummary ?? "No recipients reached."),
        });
      } catch (error) {
        const errorDetail =
          error instanceof Error ? error.message : "Channel send failed.";

        await recordNotificationDelivery({
          id: deliveryId,
          kind: WEEKLY_ACTION_ITEMS_DIGEST_KIND,
          channel: channel.key,
          teamKey,
          periodKey,
          actionItemIds: teamItems.map((item) => item.id),
          recipientUids: [],
          itemCount: digestItemCount,
          status: "FAILED",
          error: errorDetail,
          recordedAt: new Date(),
        });

        channelOutcomes.push({
          channel: channel.key,
          status: "FAILED",
          detail: errorDetail,
        });
      }
    }

    if (anyDelivered) {
      if (teamItems.length > 0) {
        await markActionItemsNotified(teamItems, new Date());
      }

      teamsNotified += 1;
    }

    teams.push({
      teamKey,
      teamName,
      itemCount: teamItems.length,
      jobRequestCount: teamJobs.length,
      recipientCount: Math.max(recipients.length, teamEmail ? 1 : 0),
      recipientsWithoutEmail: recipients.filter((recipient) => !recipient.email)
        .length,
      channelOutcomes,
    });
  }

  return {
    ...base,
    teamsConsidered: teamKeys.size,
    teamsNotified,
    skippedTeamKeys,
    teams,
    finishedAt: new Date().toISOString(),
  };
}
