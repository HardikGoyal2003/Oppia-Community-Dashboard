import { getJobRequestInstructions } from "@/lib/config/job-request-sheet.constants";
import type { ActionItemPriority } from "@/lib/domain/action-items.types";
import type { NotificationMessage } from "@/lib/domain/notifications.types";

/** An action item rendered into the weekly digest. */
export type WeeklyDigestItem = {
  id: string;
  message: string;
  reason: string;
  priority: ActionItemPriority;
  notificationCount: number;
};

/** A pending server job request rendered into the weekly digest. */
export type WeeklyDigestJob = {
  /** Name of the person who submitted the request. */
  submitter: string;
  /** Full days the request has been waiting; null when unknown. */
  waitingDays: number | null;
  /** Whether the request has been waiting long enough to be overdue. */
  isOverdue: boolean;
  prUrl: string;
  docUrl: string;
};

type WeeklyDigestInput = {
  teamName: string;
  /** IST date key (`YYYY-MM-DD`). */
  dateKey: string;
  /** Absolute app base URL; empty string yields relative links. */
  appBaseUrl: string;
  items: WeeklyDigestItem[];
  jobs: WeeklyDigestJob[];
  /** Public sheet where team leads can track job requests. */
  jobRequestSheetUrl: string;
};

type DigestCopy = {
  subject: string;
  title: string;
  intro: string;
};

/** Dashboard path that hosts the action item list for deep linking. */
const ACTION_ITEMS_DEEP_LINK_PATH = "/dashboard/overview";

const DATE_FORMAT = new Intl.DateTimeFormat("en-IN", {
  day: "numeric",
  month: "short",
  year: "numeric",
});

/**
 * Escapes dynamic copy for the HTML email body.
 *
 * @param value The dynamic text to escape.
 * @returns HTML-safe text.
 */
function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Formats an IST date key for the email subject.
 *
 * @param dateKey The `YYYY-MM-DD` date key.
 * @returns A human-readable date label.
 */
function formatDateLabel(dateKey: string): string {
  const [year, month, day] = dateKey.split("-").map(Number);
  return DATE_FORMAT.format(new Date(Date.UTC(year, month - 1, day)));
}

/**
 * Returns the concise team label used in the greeting.
 *
 * @param teamName The full team name.
 * @returns The concise team label.
 */
function getTeamLabel(teamName: string): string {
  return teamName
    .replace(/^\[(web|android)\]\s*/i, "")
    .replace(/\s+team\b.*$/i, "")
    .trim();
}

/**
 * Builds the explanation shown when an item is repeated in the digest.
 *
 * @param notificationCount Number of earlier weekly digests containing item.
 * @returns The reminder explanation, or an empty string for new items.
 */
function getReminderExplanation(notificationCount: number): string {
  if (notificationCount === 0) {
    return "";
  }

  if (notificationCount === 1) {
    return "Reminder #1 — This item was included in the previous weekly digest but has not been addressed yet.";
  }

  return `Reminder #${notificationCount} — This item has been included in the last ${notificationCount} weekly digests but has not been addressed yet.`;
}

/**
 * Formats a count with the correct singular or plural noun.
 *
 * @param count The item count.
 * @param singular The singular noun.
 * @param plural The plural noun.
 * @returns The formatted count label.
 */
function formatCountLabel(
  count: number,
  singular: string,
  plural: string,
): string {
  return `${count} ${count === 1 ? singular : plural}`;
}

/**
 * Describes how long a pending job has been waiting, flagging it when overdue.
 *
 * @param waitingDays Full days waited, or null when the submission time is unknown.
 * @param isOverdue Whether the request has crossed the overdue threshold.
 * @returns The waiting label used in the digest.
 */
function formatWaitingLabel(
  waitingDays: number | null,
  isOverdue: boolean,
): string {
  if (waitingDays === null) {
    return "waiting time unavailable";
  }

  const label = `waiting ${formatCountLabel(waitingDays, "day", "days")}`;

  return isOverdue ? `${label} — OVERDUE` : label;
}

/**
 * Describes who submitted a pending job.
 *
 * @param submitter The submitter name from the sheet.
 * @returns The requester label used in the digest.
 */
function formatSubmitterLabel(submitter: string): string {
  return submitter ? `Requested by ${submitter}` : "Requester not listed";
}

/**
 * Returns a URL only when it uses a safe web protocol.
 *
 * @param value The raw URL from the sheet.
 * @returns The normalized URL, or null when it is missing or unsafe.
 */
function getSafeHttpUrl(value: string): string | null {
  if (!value) {
    return null;
  }

  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:"
      ? url.toString()
      : null;
  } catch {
    return null;
  }
}

/**
 * Builds the subject, in-app title, and email introduction for the current mix
 * of action items and pending jobs.
 *
 * @param actionCount Number of action items in the digest.
 * @param jobCount Number of pending job requests in the digest.
 * @param teamLabel The concise team label.
 * @param dateLabel The human-readable digest date.
 * @returns The subject, title, and introduction copy.
 */
function getDigestCopy(
  actionCount: number,
  jobCount: number,
  teamLabel: string,
  dateLabel: string,
): DigestCopy {
  const actionLabel = formatCountLabel(
    actionCount,
    "action item",
    "action items",
  );
  const jobLabel = formatCountLabel(
    jobCount,
    "job pending testing",
    "jobs pending testing",
  );

  if (actionCount > 0 && jobCount > 0) {
    return {
      subject: `${teamLabel}: ${actionLabel} and ${jobLabel} need your attention — ${dateLabel}`,
      title: `You have ${actionLabel} and ${jobLabel} for ${teamLabel}. Please follow up with the server admins about pending jobs.`,
      intro: `You have ${actionLabel} requiring your attention and ${jobLabel} for your team. Please review them as soon as possible.`,
    };
  }

  if (jobCount > 0) {
    const pronoun = jobCount === 1 ? "it" : "them";

    return {
      subject: `${teamLabel}: ${jobLabel} — ${dateLabel}`,
      title: `You have ${jobLabel} for ${teamLabel}. Please follow up with the server admins.`,
      intro: `You have ${jobLabel} for your team. Please review ${pronoun} as soon as possible.`,
    };
  }

  const pronoun = actionCount === 1 ? "it" : "them";
  const attentionVerb = actionCount === 1 ? "needs" : "need";

  return {
    subject: `${teamLabel}: ${actionLabel} ${attentionVerb} your attention — ${dateLabel}`,
    title: `You have ${actionLabel} requiring your attention for ${teamLabel}. Please review and address ${pronoun} in the dashboard.`,
    intro: `You have ${actionLabel} requiring your attention. Please review and address ${pronoun} in the dashboard as soon as possible.`,
  };
}

/**
 * Builds a concise weekly digest email covering action items and pending jobs.
 *
 * @param input The team, date, action items, and jobs to render.
 * @returns The rendered notification message.
 */
export function buildWeeklyActionItemsDigest(
  input: WeeklyDigestInput,
): NotificationMessage {
  const { teamName, appBaseUrl, items, jobs, jobRequestSheetUrl } = input;
  const jobInstructions = getJobRequestInstructions(jobs.length);
  const teamShortLabel = getTeamLabel(teamName);
  const teamLabel = `${teamShortLabel} Team`;
  const dateLabel = formatDateLabel(input.dateKey);
  const { subject, title, intro } = getDigestCopy(
    items.length,
    jobs.length,
    teamLabel,
    dateLabel,
  );
  const dashboardLink = `${appBaseUrl}${ACTION_ITEMS_DEEP_LINK_PATH}`;

  const sortedItems = [...items].sort(
    (left, right) => priorityRank(left.priority) - priorityRank(right.priority),
  );

  const textLines = [`Hi ${teamShortLabel} leads,`, "", intro, ""];

  if (sortedItems.length > 0) {
    if (jobs.length > 0) {
      textLines.push("Action items:");
    }

    sortedItems.forEach((item) => {
      const reminderLabel = getReminderExplanation(item.notificationCount);
      textLines.push(
        `- [${item.priority.toUpperCase()}] ${item.message}${reminderLabel ? ` (${reminderLabel})` : ""}`,
      );
    });

    textLines.push("");
  }

  if (jobs.length > 0) {
    textLines.push("Jobs pending testing:");

    for (const job of jobs) {
      const safePrUrl = getSafeHttpUrl(job.prUrl);
      const safeDocUrl = getSafeHttpUrl(job.docUrl);
      const details = [
        formatWaitingLabel(job.waitingDays, job.isOverdue),
        safePrUrl ? `PR: ${safePrUrl}` : "",
        safeDocUrl ? `Instructions: ${safeDocUrl}` : "",
      ].filter(Boolean);

      textLines.push(
        `- ${formatSubmitterLabel(job.submitter)} — ${details.join(" | ")}`,
      );
    }

    textLines.push(
      "",
      jobInstructions,
      `View request details in the server jobs sheet: ${jobRequestSheetUrl}`,
      "",
    );
  }

  if (sortedItems.length > 0) {
    textLines.push(
      `Review all action items in the dashboard for a more detailed view: ${dashboardLink}`,
      "",
    );
  }

  textLines.push(
    jobs.length > 0 && sortedItems.length === 0
      ? "Please do not reply to this email."
      : "Please do not reply to this email. Use the dashboard.",
    "",
    "Thanks,",
    "Hardik",
  );

  const htmlItems = sortedItems
    .map(
      (item) => `
        <li style="margin:0 0 14px;">
          <strong style="color:${priorityColor(item.priority)};">[${item.priority.toUpperCase()}]</strong> ${escapeHtml(item.message)}${getReminderExplanation(item.notificationCount) ? ` <span style="color:#64748b;">(${escapeHtml(getReminderExplanation(item.notificationCount))})</span>` : ""}
        </li>`,
    )
    .join("");

  const htmlJobs = jobs
    .map((job) => {
      const safePrUrl = getSafeHttpUrl(job.prUrl);
      const safeDocUrl = getSafeHttpUrl(job.docUrl);
      const waitingLabel = escapeHtml(
        formatWaitingLabel(job.waitingDays, job.isOverdue),
      );
      const details = [
        job.isOverdue
          ? `<strong style="color:#dc2626;">${waitingLabel}</strong>`
          : `<span style="color:#64748b;">${waitingLabel}</span>`,
        safePrUrl ? `<a href="${escapeHtml(safePrUrl)}">PR</a>` : "",
        safeDocUrl
          ? `<a href="${escapeHtml(safeDocUrl)}">Instructions</a>`
          : "",
      ].filter(Boolean);

      return `
        <li style="margin:0 0 10px;">
          <strong>${escapeHtml(formatSubmitterLabel(job.submitter))}</strong> — ${details.join(" · ")}
        </li>`;
    })
    .join("");

  const actionItemsSection =
    sortedItems.length > 0
      ? `
  <h3 style="font-size:15px;margin:18px 0 8px;">Action items</h3>
  <ul style="padding-left:22px;">${htmlItems}</ul>`
      : "";

  const jobsSection =
    jobs.length > 0
      ? `
  <h3 style="font-size:15px;margin:18px 0 8px;">Jobs pending testing</h3>
  <ul style="padding-left:22px;">${htmlJobs}</ul>
  <p>${escapeHtml(jobInstructions)}</p>
  <p><a href="${escapeHtml(jobRequestSheetUrl)}">View request details in the server jobs sheet.</a></p>`
      : "";

  const dashboardLinkSection =
    sortedItems.length > 0
      ? `
  <p><a href="${dashboardLink}">Review all action items in the dashboard for a more detailed view.</a></p>`
      : "";

  const bodyHtml = `
<div style="font-family:Arial,Helvetica,sans-serif;color:#111827;font-size:14px;line-height:1.5;">
  <p>Hi ${escapeHtml(teamShortLabel)} Leads,</p>
  <p>${escapeHtml(intro)}</p>${actionItemsSection}${jobsSection}${dashboardLinkSection}
  <p style="color:#64748b;font-size:12px;">Please do not reply to this email.</p>
  <p>Thanks,<br>Hardik</p>
</div>`;

  return {
    subject,
    title,
    bodyText: textLines.join("\n"),
    bodyHtml,
    deepLinkPath: ACTION_ITEMS_DEEP_LINK_PATH,
  };
}

/**
 * Returns the sort rank for an action-item priority.
 *
 * @param priority The action-item priority.
 * @returns The priority sort rank.
 */
function priorityRank(priority: ActionItemPriority): number {
  return priority === "high" ? 0 : priority === "medium" ? 1 : 2;
}

/**
 * Returns the HTML color for an action-item priority.
 *
 * @param priority The action-item priority.
 * @returns The HTML color.
 */
function priorityColor(priority: ActionItemPriority): string {
  return priority === "high"
    ? "#dc2626"
    : priority === "medium"
      ? "#d97706"
      : "#64748b";
}
