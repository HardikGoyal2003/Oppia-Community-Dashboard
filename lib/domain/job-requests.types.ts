/**
 * A pending server job or action request read from the shared tracking sheet.
 * Only the fields needed to route and render the weekly digest are retained.
 */
export type ServerJobRequest = {
  /** Dashboard team key, or null when the sheet's team value is unmapped. */
  teamKey: string | null;
  /** Raw team value from the sheet, retained for diagnostics. */
  teamValue: string;
  /** Individual job names parsed from the sheet cell. */
  jobNames: string[];
  /** Current status label from the sheet. */
  status: string;
  /** Link to the PR that implements the job. */
  prUrl: string;
  /** Link to the instructions document for the person running the job. */
  docUrl: string;
  /** When the request was submitted, normalized to ISO 8601 when parseable. */
  submittedAt: string;
  /** Full days the request has been waiting when it was read; null if unknown. */
  waitingDays: number | null;
  /** Whether the request has been waiting long enough to be flagged overdue. */
  isOverdue: boolean;
  /** Name of the person who submitted the request. */
  submitter: string;
};
