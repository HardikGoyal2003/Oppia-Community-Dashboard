import { parse } from "csv-parse/sync";
import {
  buildJobRequestSheetCsvUrl,
  JOB_REQUEST_SHEET_SOURCE,
} from "@/lib/config/job-request-sheet.constants";
import type { ServerJobRequest } from "@/lib/domain/job-requests.types";

/** Maximum time allowed for the public job request sheet request. */
const FETCH_TIMEOUT_MS = 15_000;

/**
 * Minimum full days a pending request must have been waiting before the digest
 * nudges its team. Freshly submitted requests are given time to be picked up
 * normally, so they are held back until they cross this cutoff.
 */
export const JOB_REQUEST_MIN_WAITING_DAYS = 2;

/** Milliseconds in one day, used for waiting-time math. */
const MS_PER_DAY = 24 * 60 * 60 * 1000;

/** Column names used to locate fields in the sheet's header row. */
const COLUMNS = {
  team: ["what team does this job / server action correspond to?"],
  jobNames: ["what is the name of the job(s) to be run?"],
  status: ["status"],
  prUrl: [
    "link to the pr which needs to be deployed to the backup server for testing:",
  ],
  docUrl: [
    "url of a google doc with clear instructions on what the server admin needs to do:",
  ],
  submittedAt: ["timestamp"],
  submitter: ["what is your name?"],
} as const;

type SheetColumn = keyof typeof COLUMNS;

/**
 * Statuses that mean the job no longer needs attention from its team leads.
 * Matching is word-based so `Successful` and `PR merged` are treated as done
 * while `Run finished with errors` still counts as pending.
 */
const COMPLETED_STATUS_PATTERN =
  /\b(?:success(?:ful(?:ly)?)?|completed?|done|merged)\b/i;

/**
 * Normalizes a sheet header for matching.
 *
 * Headers contain line breaks followed by notes, so only the first line is
 * used and whitespace is collapsed.
 *
 * @param value The raw header text.
 * @returns The normalized header text.
 */
function normalizeHeader(value: string): string {
  return value.split("\n")[0].replace(/\s+/g, " ").trim().toLowerCase();
}

/**
 * Locates the required columns in the sheet header row.
 *
 * @param headers The parsed header row.
 * @returns The index of every required column.
 */
function getColumnIndexes(headers: string[]): Record<SheetColumn, number> {
  const normalizedHeaders = headers.map(normalizeHeader);
  const indexes = {} as Record<SheetColumn, number>;

  for (const column of Object.keys(COLUMNS) as SheetColumn[]) {
    const index = normalizedHeaders.findIndex((header) =>
      COLUMNS[column].some((alias) => header === alias),
    );

    if (index === -1) {
      throw new Error(`Job request sheet is missing the "${column}" column.`);
    }

    indexes[column] = index;
  }

  return indexes;
}

/**
 * Reads a trimmed cell value from a parsed CSV row.
 *
 * @param row The parsed CSV row.
 * @param index The column index.
 * @returns The trimmed cell value.
 */
function getCell(row: string[], index: number): string {
  return (row[index] ?? "").trim();
}

/**
 * Splits a job-name cell into individual names. Submitters list multiple jobs
 * with line breaks, commas, tabs, or numbered bullets.
 *
 * @param value The raw job-name cell.
 * @returns The parsed job names in sheet order.
 */
function parseJobNames(value: string): string[] {
  return value
    .split(/\r?\n|\t|,|;/)
    .map((part) => part.replace(/^\s*(?:\d+[.)]|[-*])\s*/, "").trim())
    .filter(Boolean);
}

/**
 * Normalizes a free-text team value for alias matching.
 *
 * @param value The raw team value.
 * @returns A lowercase, punctuation-free team label.
 */
function normalizeTeamValue(value: string): string {
  return value
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Maps a sheet team value to the dashboard team key used on user records.
 *
 * The form exposes `Dev Workflow Team`, `LEAP`, and `CORE` directly and allows
 * an `Other` value. Matching stays deliberately exact on team words so a
 * generic value such as `Web` or `Android` is not sent to the wrong team.
 *
 * @param teamValue The raw team value from the sheet.
 * @returns The matching team key, or null when the value is ambiguous.
 */
export function resolveJobRequestTeamKey(teamValue: string): string | null {
  const normalized = normalizeTeamValue(teamValue);

  if (!normalized) {
    return null;
  }

  if (/\bleap\b/.test(normalized)) {
    return "LEAP";
  }

  if (/\bclam\b/.test(normalized)) {
    return "CLAM";
  }

  if (/\binfra(?:structure)?\b/.test(normalized)) {
    return "DEV_WORKFLOW_INFRA";
  }

  if (/\bcore\b/.test(normalized)) {
    return "CORE";
  }

  if (/\bworkflow\b/.test(normalized)) {
    return /\bandroid\b/.test(normalized)
      ? "DEV_WORKFLOW_INFRA"
      : "DEV_WORKFLOW";
  }

  return null;
}

/** Matches the `M/D/YYYY H:MM[:SS]` timestamps that Sheets exports for forms. */
const SHEET_TIMESTAMP_PATTERN =
  /^(\d{1,2})\/(\d{1,2})\/(\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Parses a Google Forms timestamp exported by Sheets.
 *
 * Form timestamps are recorded in the form owner's timezone. Oppia's sheets use
 * IST, which also matches the dashboard's existing date handling, so the naive
 * value is interpreted as Asia/Kolkata.
 *
 * @param value The raw timestamp cell.
 * @returns The parsed date, or null when the value is missing or unparseable.
 */
function parseSheetTimestamp(value: string): Date | null {
  const trimmed = value.trim();

  if (!trimmed) {
    return null;
  }

  const match = SHEET_TIMESTAMP_PATTERN.exec(trimmed);

  if (!match) {
    const fallback = new Date(trimmed);

    return Number.isNaN(fallback.getTime()) ? null : fallback;
  }

  const [, month, day, year, hour, minute, second] = match;
  const parsed = new Date(
    `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}T${hour.padStart(
      2,
      "0",
    )}:${minute}:${second ?? "00"}+05:30`,
  );

  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Counts the full days a request has been waiting.
 *
 * @param submittedAt The parsed submission time, or null when unknown.
 * @param now The reference time for the calculation.
 * @returns The number of full days waiting, or null when the submission time is unknown.
 */
function getWaitingDays(submittedAt: Date | null, now: Date): number | null {
  if (!submittedAt) {
    return null;
  }

  const elapsedMs = now.getTime() - submittedAt.getTime();

  return elapsedMs <= 0 ? 0 : Math.floor(elapsedMs / MS_PER_DAY);
}

/**
 * Builds a job request from one parsed sheet row.
 *
 * @param row The parsed CSV row.
 * @param indexes The located column indexes.
 * @param now The reference time used to measure how long the request has waited.
 * @returns The job request, or null when the row has no job names.
 */
function mapJobRequestRow(
  row: string[],
  indexes: Record<SheetColumn, number>,
  now: Date,
): ServerJobRequest | null {
  const jobNames = parseJobNames(getCell(row, indexes.jobNames));

  if (jobNames.length === 0) {
    return null;
  }

  const teamValue = getCell(row, indexes.team);
  const rawSubmittedAt = getCell(row, indexes.submittedAt);
  const submittedAt = parseSheetTimestamp(rawSubmittedAt);

  return {
    teamKey: resolveJobRequestTeamKey(teamValue),
    teamValue,
    jobNames,
    status: getCell(row, indexes.status),
    prUrl: getCell(row, indexes.prUrl),
    docUrl: getCell(row, indexes.docUrl),
    submittedAt: submittedAt?.toISOString() ?? rawSubmittedAt,
    waitingDays: getWaitingDays(submittedAt, now),
    submitter: getCell(row, indexes.submitter),
  };
}

/**
 * Checks whether a job request still needs attention. Completed rows are
 * excluded, and so are rows that have not yet been waiting for the cutoff
 * period. Rows with an unknown submission time are kept rather than silently
 * dropped.
 *
 * @param request The job request to inspect.
 * @returns True when the request has jobs, is not complete, and is old enough.
 */
function isPendingJobRequest(request: ServerJobRequest): boolean {
  if (COMPLETED_STATUS_PATTERN.test(request.status)) {
    return false;
  }

  return (
    request.waitingDays === null ||
    request.waitingDays >= JOB_REQUEST_MIN_WAITING_DAYS
  );
}

/**
 * Fetches the pending job and server-action requests from the public tracking
 * sheet. Completed rows and rows that have not yet crossed the waiting cutoff
 * are filtered out so the digest only nudges teams about work that is still
 * open and has been waiting long enough.
 *
 * @returns The pending requests in sheet order.
 */
export async function fetchPendingJobRequests(): Promise<ServerJobRequest[]> {
  const response = await fetch(
    buildJobRequestSheetCsvUrl(JOB_REQUEST_SHEET_SOURCE),
    {
      cache: "no-store",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    },
  );

  if (!response.ok) {
    throw new Error(
      `Job request sheet request failed with HTTP ${response.status}.`,
    );
  }

  const rows = parse(await response.text(), {
    bom: true,
    relax_column_count: true,
    skip_empty_lines: true,
  }) as string[][];

  if (rows.length === 0) {
    throw new Error("Job request sheet is empty.");
  }

  const indexes = getColumnIndexes(rows[0]);
  const requests: ServerJobRequest[] = [];
  const now = new Date();

  for (const row of rows.slice(1)) {
    const request = mapJobRequestRow(row, indexes, now);

    if (request && isPendingJobRequest(request)) {
      requests.push(request);
    }
  }

  return requests;
}
