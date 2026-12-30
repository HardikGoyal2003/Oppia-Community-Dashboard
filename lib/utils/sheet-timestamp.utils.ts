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
export function parseSheetTimestamp(value: string): Date | null {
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
