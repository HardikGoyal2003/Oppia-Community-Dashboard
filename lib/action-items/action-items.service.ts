import {
  deleteActionItems,
  getActionItems,
  getActionItemsByTeamId,
  upsertActionItems,
} from "@/db/action-items/action-items.db";
import {
  type ActionItemModel,
  type ActionItemSyncSummary,
} from "@/lib/domain/action-items.types";
import {
  TEAM_DEFINITIONS_BY_ID,
  TEAM_DEFINITIONS_BY_KEY,
} from "@/lib/domain/team-definitions";
import { getOverdueJobActionItems } from "@/lib/job-requests/job-request-action-items.service";
import { getTeamReportsSnapshot } from "@/lib/team-reports/team-reports.service";

/**
 * Builds the document id for an action item. Items live at
 * `teams/{teamId}/actionItems/{id}`, so the id only has to be unique within
 * one team: the rule key plus any parameter suffix.
 *
 * @param ruleKey The stable rule identifier from the team report.
 * @returns The action item document id.
 */
function buildActionItemId(ruleKey: string): string {
  return ruleKey.trim().replace(/[^A-Za-z0-9_-]+/g, "-");
}

/**
 * Resolves the team key for a team report id (e.g. `WEB_CORE` -> `CORE`).
 *
 * @param teamId The team document id.
 * @returns The matching team key, or the team id when no definition matches.
 */
function getTeamKeyForTeamId(teamId: string): string {
  return TEAM_DEFINITIONS_BY_ID[teamId]?.teamKey ?? teamId;
}

/**
 * Resolves the team document id for a team key stored on user records
 * (e.g. `CORE` -> `WEB_CORE`).
 *
 * @param teamKey The team key stored on user records.
 * @returns The matching team document id, or null when no definition matches.
 */
export function getTeamIdForKey(teamKey: string): string | null {
  return TEAM_DEFINITIONS_BY_KEY[teamKey]?.teamId ?? null;
}

/**
 * Derives action items from the current team reports and persists them.
 *
 * Items are existence-based: a rule present in the latest report is upserted,
 * while a rule absent from the report is deleted. If it appears again later,
 * it is created as a new item with a fresh notification history.
 *
 * @returns A summary of what the sync changed.
 */
export async function syncActionItems(): Promise<ActionItemSyncSummary> {
  const [snapshot, existingItems] = await Promise.all([
    getTeamReportsSnapshot(),
    getActionItems(),
  ]);

  const existingByKey = new Map(
    existingItems.map((item) => [`${item.teamId}/${item.id}`, item]),
  );
  const now = new Date();
  const itemsToUpsert: Array<Omit<ActionItemModel, "schemaVersion">> = [];
  const touchedKeys = new Set<string>();

  let createdCount = 0;
  let updatedCount = 0;
  let deletedCount = 0;

  for (const report of snapshot.reports) {
    const teamKey = getTeamKeyForTeamId(report.id);

    for (const step of report.nextSteps) {
      const id = buildActionItemId(step.ruleKey);
      const compositeKey = `${report.id}/${id}`;
      const prior = existingByKey.get(compositeKey);
      touchedKeys.add(compositeKey);

      if (!prior) {
        createdCount += 1;
        itemsToUpsert.push({
          id,
          teamId: report.id,
          teamKey,
          teamName: report.teamName,
          ruleKey: step.ruleKey,
          message: step.message,
          priority: step.priority,
          reason: step.reason,
          detectedAt: now,
          lastDetectedAt: now,
          firstNotifiedAt: null,
          lastNotifiedAt: null,
          notificationCount: 0,
          createdAt: now,
          updatedAt: now,
        });
        continue;
      }

      updatedCount += 1;
      const { schemaVersion: _schemaVersion, ...priorItem } = prior;

      itemsToUpsert.push({
        ...priorItem,
        teamName: report.teamName,
        message: step.message,
        priority: step.priority,
        reason: step.reason,
        lastDetectedAt: now,
        updatedAt: now,
      });
    }
  }

  const staleItems = existingItems.filter((prior) => {
    const compositeKey = `${prior.teamId}/${prior.id}`;
    return !touchedKeys.has(compositeKey);
  });
  deletedCount = staleItems.length;

  await Promise.all([
    upsertActionItems(itemsToUpsert),
    deleteActionItems(staleItems),
  ]);

  return {
    detectedCount: touchedKeys.size,
    createdCount,
    updatedCount,
    deletedCount,
    currentCount: touchedKeys.size,
    syncedAt: now.toISOString(),
  };
}

/**
 * Orders action items for display by priority, then newest detections.
 *
 * @param left The first item.
 * @param right The second item.
 * @returns The sort comparison result.
 */
export function compareActionItemsForDisplay(
  left: ActionItemModel,
  right: ActionItemModel,
): number {
  const priorityRank = (item: ActionItemModel) =>
    item.priority === "high" ? 0 : item.priority === "medium" ? 1 : 2;
  const priorityDiff = priorityRank(left) - priorityRank(right);

  if (priorityDiff !== 0) {
    return priorityDiff;
  }

  return right.detectedAt.getTime() - left.detectedAt.getTime();
}

/**
 * Syncs the persisted action items and returns everything visible for the
 * requested scope. Overdue job requests are merged in as transient action
 * items so team leads see them in the dashboard and team reports alongside the
 * rule-derived items; they are not persisted, so the weekly digest still
 * renders jobs in its own section.
 *
 * @param scope The requested action-item scope.
 * @returns The synced, merged, and sorted action items for the scope.
 */
export async function getSyncedActionItems(scope: {
  teamId?: string | null;
}): Promise<ActionItemModel[]> {
  await syncActionItems();

  const [items, jobItems] = await Promise.all([
    scope.teamId ? getActionItemsByTeamId(scope.teamId) : getActionItems(),
    getOverdueJobActionItems({ teamId: scope.teamId }),
  ]);

  return [...items, ...jobItems].sort(compareActionItemsForDisplay);
}
