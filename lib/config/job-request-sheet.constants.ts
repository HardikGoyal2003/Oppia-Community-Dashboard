/** A public Google Sheet tab that tracks server job and action requests. */
export type JobRequestSheetSource = {
  /** Google Sheets tab id from the sheet URL (`gid`). */
  gid: string;
  /** Document id of the Google Sheet. */
  sheetId: string;
};

/**
 * Builds the public CSV export URL for a job request sheet tab.
 *
 * @param source The job request sheet source.
 * @returns The CSV export URL.
 */
export function buildJobRequestSheetCsvUrl(
  source: JobRequestSheetSource,
): string {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    source.sheetId,
  )}/export?format=csv&gid=${encodeURIComponent(source.gid)}`;
}

/**
 * Builds the browser URL for a job request sheet tab.
 *
 * @param source The job request sheet source.
 * @returns The editable sheet URL.
 */
export function buildJobRequestSheetUrl(source: JobRequestSheetSource): string {
  return `https://docs.google.com/spreadsheets/d/${encodeURIComponent(
    source.sheetId,
  )}/edit?gid=${encodeURIComponent(source.gid)}`;
}

/**
 * The sheet tab that lists jobs and server actions waiting to be tested. Team
 * leads receive the rows matching their team in the weekly digest.
 */
export const JOB_REQUEST_SHEET_SOURCE: JobRequestSheetSource = Object.freeze({
  gid: "948463314",
  sheetId: "1Wegd0rZhVOm3Q3VCIw0xMbLC7IWtRyrEahiPn61Fhoo",
});

/**
 * Rule key used by dashboard action items that represent an overdue job
 * request. Shared by the action-item service and the UI so job items can be
 * recognized and linked back to the sheet.
 */
export const JOB_REQUEST_ACTION_ITEM_RULE_KEY = "job-request";

/**
 * Builds the follow-up instructions for team leads.
 *
 * @param count Number of pending requests shown together.
 * @returns Instructions for the dashboard or weekly digest.
 */
export function getJobRequestInstructions(count: number): string {
  const jobs = count === 1 ? "this job" : "these jobs";
  return `Please follow up with the server admins to get ${jobs} completed as soon as possible. You don’t need to update the server jobs sheet.`;
}
