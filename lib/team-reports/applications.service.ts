import {
  getCurrentSchemaVersion,
  SCHEMA_KEYS,
} from "@/db/schema/schema-version";
import type { ActionItemModel } from "@/lib/domain/action-items.types";
import { parseSheetTimestamp } from "@/lib/utils/sheet-timestamp.utils";
import { parse } from "csv-parse/sync";
import {
  APPLICATION_RULE_KEY,
  APPLICATION_SHEET_CSV_URL,
} from "@/lib/config/application-sheet.constants";
import { TEAM_DEFINITIONS_BY_KEY } from "@/lib/domain/team-definitions";

const MINIMUM_PENDING_DAYS = 2;
const MS_PER_DAY = 86_400_000;
const ACTIVE_STATUSES = ["New", "Reviewing", "Interviewing"] as const;

type Application = {
  row: number;
  applicant: string;
  status: (typeof ACTIVE_STATUSES)[number];
  submittedAt: Date | null;
  teamKeys: string[];
};

// Match the start of each checkbox option. Descriptions can contain commas
// and free-text responses can mention teams the applicant did not select.
const WEB_OPTIONS = [
  ["LEAP", /(?:^|,\s*)LEAP Team\b/i],
  ["CORE", /(?:^|,\s*)CORE Team\b/i],
  ["DEV_WORKFLOW", /(?:^|,\s*)Developer Workflow Team\b/i],
] as const;
const ANDROID_OPTIONS = [
  ["CLAM", /(?:^|,\s*)Core Learner and Mastery flows\b/i],
  ["DEV_WORKFLOW_INFRA", /(?:^|,\s*)Developer Workflow \+ Infrastructure\b/i],
] as const;

/**
 * Read active applications without returning other form responses.
 *
 * @param csv Google Sheets CSV export of the application tab.
 * @returns One entry per active row, including every selected dashboard team.
 */
export function parseApplications(csv: string): Application[] {
  const [headers = [], ...rows]: string[][] = parse(csv, {
    bom: true,
    relax_column_count: true,
  });
  const columns = headers.map((header) => header.trim().toLowerCase());
  const timestampIndex = columns.indexOf("timestamp");
  const statusIndex = columns.indexOf("application status");
  const githubIndex = columns.indexOf("what is your github username?");
  const webIndex = columns.findIndex((header) =>
    header.includes("oppia-web teams"),
  );
  const androidIndex = columns.findIndex((header) =>
    header.includes("oppia-android teams"),
  );
  if (
    [timestampIndex, statusIndex, githubIndex, webIndex, androidIndex].includes(
      -1,
    )
  ) {
    throw new Error("Missing application sheet columns.");
  }

  const applications: Application[] = [];
  rows.forEach((cells, index) => {
    const value = cells[statusIndex]?.trim().toLowerCase();
    const status = ACTIVE_STATUSES.find(
      (option) => option.toLowerCase() === value,
    );
    if (!status) return;

    const web = cells[webIndex]?.trim() ?? "";
    const android = cells[androidIndex]?.trim() ?? "";
    const selections = [
      ...WEB_OPTIONS.filter(([, pattern]) => pattern.test(web)),
      ...ANDROID_OPTIONS.filter(([, pattern]) => pattern.test(android)),
    ];
    const row = index + 2;
    applications.push({
      row,
      applicant: cells[githubIndex]?.trim() || `Row ${row}`,
      status,
      submittedAt: parseSheetTimestamp(cells[timestampIndex] ?? ""),
      teamKeys: selections.map(([key]) => key),
    });
  });
  return applications;
}

/**
 * Fetch the application tab without persisting form data.
 *
 * @returns Currently active applications in sheet order.
 */
async function fetchApplications() {
  const response = await fetch(APPLICATION_SHEET_CSV_URL, {
    cache: "no-store",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error("Application sheet unavailable.");
  return parseApplications(await response.text());
}

const NEXT_STEPS = {
  New: "Review the application and contact the applicant.",
  Reviewing:
    "Follow up on the review and let the applicant know the next step.",
  Interviewing: "Confirm the interview or follow up on its outcome.",
};

/**
 * Build one live action per application for each selected team in scope.
 *
 * @param scope The authorized team filter, or all teams for an admin.
 * @returns Application action items for the requested scope.
 */
export async function getApplicationActionItems(scope: {
  teamId?: string | null;
}): Promise<(ActionItemModel & { applicationRow: number })[]> {
  let applications: Application[];
  try {
    applications = await fetchApplications();
  } catch {
    console.error("Could not load pending applications from the sheet.");
    return [];
  }

  const now = new Date();
  const schemaVersion = getCurrentSchemaVersion(SCHEMA_KEYS.ACTION_ITEMS);
  const items: (ActionItemModel & { applicationRow: number })[] = [];
  for (const {
    row,
    status,
    applicant,
    teamKeys,
    submittedAt,
  } of applications) {
    if (!submittedAt) continue;
    const pendingDays = Math.floor(
      (now.getTime() - submittedAt.getTime()) / MS_PER_DAY,
    );
    if (pendingDays < MINIMUM_PENDING_DAYS) continue;

    for (const teamKey of teamKeys) {
      const { teamId, teamName } = TEAM_DEFINITIONS_BY_KEY[teamKey];
      if (scope.teamId && scope.teamId !== teamId) continue;
      items.push({
        id: `application-${teamId}-${row}`,
        teamId,
        teamKey,
        teamName,
        applicationRow: row,
        ruleKey: APPLICATION_RULE_KEY,
        message: `${applicant}’s application (${status}) — pending for ${pendingDays} days.`,
        reason: NEXT_STEPS[status],
        priority: "medium",
        detectedAt: submittedAt,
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
