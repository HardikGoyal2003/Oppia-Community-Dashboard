"use client";

import {
  buildJobRequestSheetUrl,
  JOB_REQUEST_SHEET_SOURCE,
} from "@/lib/config/job-request-sheet.constants";

const JOB_REQUEST_SHEET_URL = buildJobRequestSheetUrl(JOB_REQUEST_SHEET_SOURCE);

/**
 * Links a job-request action item back to the shared server jobs sheet, where
 * the PR and instructions live.
 */
export function JobRequestSheetLink() {
  return (
    <a
      href={JOB_REQUEST_SHEET_URL}
      target="_blank"
      rel="noreferrer"
      className="text-[11px] font-semibold text-blue-700 hover:underline"
    >
      Open server jobs sheet
    </a>
  );
}
