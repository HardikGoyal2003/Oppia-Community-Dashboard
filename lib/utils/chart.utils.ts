/**
 * Formats a captured-at timestamp for a chart axis tick.
 *
 * @param capturedAtIso The ISO timestamp to format.
 * @returns The short IST date and time label.
 */
export function formatChartTickLabel(capturedAtIso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    hour: "2-digit",
    hour12: true,
    minute: "2-digit",
    month: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(capturedAtIso));
}

/**
 * Formats a captured-at timestamp for a chart tooltip.
 *
 * @param capturedAtIso The ISO timestamp to format.
 * @returns The full IST date and time label.
 */
export function formatChartTooltipLabel(capturedAtIso: string): string {
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(new Date(capturedAtIso));
}
