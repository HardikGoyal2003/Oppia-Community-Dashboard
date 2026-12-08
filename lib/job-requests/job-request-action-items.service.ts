import {
  getCurrentSchemaVersion,
  SCHEMA_KEYS,
} from "@/db/schema/schema-version";
import { JOB_REQUEST_ACTION_ITEM_RULE_KEY } from "@/lib/config/job-request-sheet.constants";
import type { ActionItemModel } from "@/lib/domain/action-items.types";
import type { ServerJobRequest } from "@/lib/domain/job-requests.types";
import { TEAM_DEFINITIONS_BY_KEY } from "@/lib/domain/team-definitions";
import { parseDateValue } from "@/lib/utils/date.utils";
import { JOB_REQUEST_OVERDUE_AFTER_DAYS } from "./job-request-sheet.fetcher";
import {
  getPendingJobRequestsByTeam,
  type PendingJobRequestsByTeam,
} from "./job-request-sheet.service";

/** Matches the numeric id in a GitHub pull request URL. */
const GITHUB_PULL_REQUEST_PATTERN = /\/pull\/(\d+)/;

/** Maximum length of a generated action-item id. */
const MAX_ACTION_ITEM_ID_LENGTH = 120;

const SUBMITTED_DATE_FORMAT = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  timeZone: "Asia/Kolkata",
  year: "numeric",
});

/**
 * Converts arbitrary text into a Firestore-safe document id fragment.
 *
 * @param value The text to slugify.
 * @returns The slugified value.
 */
function slugify(value: string): string {
  return value
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_ACTION_ITEM_ID_LENGTH);
}

/**
 * Builds a stable id for a job request. The sheet has no row id, so the PR,
 * submission time, submitter, and job names are combined; the same row always
 * produces the same id, and two rows never collide.
 *
 * @param request The job request to identify.
 * @returns The action-item document id.
 */
function buildJobActionItemId(request: ServerJobRequest): string {
  const stableKey = [
    request.prUrl,
    request.submittedAt,
    request.submitter,
    request.jobNames.join(","),
  ]
    .filter(Boolean)
    .join("|");

  return slugify(`${JOB_REQUEST_ACTION_ITEM_RULE_KEY}-${stableKey}`);
}

/**
 * Builds the action-item message for one overdue job request. It names the
 * requester and how long the job has waited, but deliberately omits job names,
 * status, and request type, matching the weekly digest.
 *
 * @param request The overdue job request.
 * @returns The action-item message.
 */
function buildJobActionItemMessage(request: ServerJobRequest): string {
  const pullRequestMatch = GITHUB_PULL_REQUEST_PATTERN.exec(request.prUrl);
  const submittedAt = parseDateValue(request.submittedAt);
  const requesterLabel = request.submitter
    ? `requested by ${request.submitter}`
    : "with no requester listed";
  const contextLabel = pullRequestMatch
    ? ` (PR #${pullRequestMatch[1]})`
    : submittedAt
      ? ` submitted on ${SUBMITTED_DATE_FORMAT.format(submittedAt)}`
      : "";
  const waitingDays = request.waitingDays ?? JOB_REQUEST_OVERDUE_AFTER_DAYS;
  const dayLabel = waitingDays === 1 ? "day" : "days";

  return `Server job ${requesterLabel}${contextLabel} has been waiting ${waitingDays} ${dayLabel} for testing.`;
}

/**
 * Builds the action-item reason for an overdue job request.
 *
 * @returns The action-item reason.
 */
function buildJobActionItemReason(): string {
  return `The request has been waiting at least ${JOB_REQUEST_OVERDUE_AFTER_DAYS} days for the team to test it. Check the PR and instructions in the server jobs sheet.`;
}

/**
 * Turns overdue job requests into transient action items so they appear next to
 * the rule-derived items in the dashboard. Nothing is persisted: the sheet
 * stays the source of truth, and the weekly digest keeps rendering jobs in its
 * own section instead of duplicating them as action items.
 *
 * A sheet failure is logged and treated as "no job items" so the dashboard
 * still shows the persisted action items.
 *
 * @param scope The requested action-item scope.
 * @returns The overdue job action items, in sheet order.
 */
export async function getOverdueJobActionItems(scope: {
  teamId?: string | null;
}): Promise<ActionItemModel[]> {
  let jobsByTeam: PendingJobRequestsByTeam["jobsByTeam"];

  try {
    jobsByTeam = (await getPendingJobRequestsByTeam()).jobsByTeam;
  } catch (error) {
    console.error("Failed to read overdue job requests:", error);
    return [];
  }

  const now = new Date();
  const schemaVersion = getCurrentSchemaVersion(SCHEMA_KEYS.ACTION_ITEMS);
  const items: ActionItemModel[] = [];

  for (const [teamKey, requests] of jobsByTeam) {
    const definition = TEAM_DEFINITIONS_BY_KEY[teamKey];

    if (!definition) {
      continue;
    }

    if (scope.teamId && scope.teamId !== definition.teamId) {
      continue;
    }

    for (const request of requests) {
      items.push({
        id: buildJobActionItemId(request),
        teamId: definition.teamId,
        teamKey,
        teamName: definition.teamName,
        ruleKey: JOB_REQUEST_ACTION_ITEM_RULE_KEY,
        message: buildJobActionItemMessage(request),
        priority: "high",
        reason: buildJobActionItemReason(),
        detectedAt: parseDateValue(request.submittedAt) ?? now,
        lastDetectedAt: now,
        firstNotifiedAt: null,
        lastNotifiedAt: null,
        notificationCount: 0,
        createdAt: now,
        updatedAt: now,
        schemaVersion,
      });
    }
  }

  return items;
}
