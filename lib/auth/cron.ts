import { readEnv } from "@/lib/config/server";

/**
 * Verifies that a cron request carries the configured bearer secret.
 *
 * @param req The incoming cron request.
 * @returns True when the request is authorized.
 */
export function isAuthorizedCronRequest(req: Request): boolean {
  const cronSecret = readEnv("CRON_SECRET");

  if (!cronSecret) {
    return false;
  }

  return req.headers.get("authorization") === `Bearer ${cronSecret}`;
}
