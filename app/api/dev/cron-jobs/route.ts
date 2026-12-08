import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth/session";
import { isDevelopmentMode } from "@/lib/config/server";
import {
  listAvailableCronJobs,
  runCronJob,
} from "@/lib/cron-jobs/manual-cron-jobs.service";

type CronJobRunRequestBody = {
  force?: boolean;
  jobKey?: string;
};

export async function GET() {
  if (!isDevelopmentMode()) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const auth = await requireSuperAdmin();

  if (auth.response) {
    return auth.response;
  }

  return NextResponse.json({ jobs: listAvailableCronJobs() });
}

export async function POST(req: Request) {
  if (!isDevelopmentMode()) {
    return NextResponse.json({ error: "Not found." }, { status: 404 });
  }

  const auth = await requireSuperAdmin();

  if (auth.response) {
    return auth.response;
  }

  const body = (await req.json()) as CronJobRunRequestBody;
  const jobKey = typeof body.jobKey === "string" ? body.jobKey.trim() : "";

  if (!jobKey) {
    return NextResponse.json({ error: "jobKey is required." }, { status: 400 });
  }

  try {
    const run = await runCronJob(jobKey, { force: body.force === true });
    return NextResponse.json({ run });
  } catch (error) {
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "Failed to run cron job.",
      },
      { status: 500 },
    );
  }
}
