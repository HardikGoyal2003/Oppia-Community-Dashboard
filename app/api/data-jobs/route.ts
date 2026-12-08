import { NextResponse } from "next/server";
import { requireSuperAdmin } from "@/lib/auth/session";
import { toDbErrorResponse } from "@/lib/api/error-response";
import {
  listAvailableDataJobs,
  listRecentDataJobRuns,
  runDataJob,
} from "@/lib/data-jobs/data-jobs.service";

// Data jobs touch every document in several Firestore collections, so they
// need the full serverless execution window. The handlers enforce an internal
// time budget below this limit to report partial progress instead of being
// killed by the platform.
export const maxDuration = 300;

type DataJobRunRequestBody = {
  dryRun?: boolean;
  jobKey?: string;
};

export async function GET() {
  const auth = await requireSuperAdmin();

  if (auth.response) {
    return auth.response;
  }

  try {
    const [jobs, runs] = await Promise.all([
      listAvailableDataJobs(),
      listRecentDataJobRuns(),
    ]);

    return NextResponse.json({ jobs, runs });
  } catch (error) {
    const response = toDbErrorResponse(error);

    if (response) {
      return response;
    }

    throw error;
  }
}

export async function POST(req: Request) {
  const auth = await requireSuperAdmin();

  if (auth.response) {
    return auth.response;
  }

  const { session } = auth;
  const body = (await req.json()) as DataJobRunRequestBody;
  const jobKey = typeof body.jobKey === "string" ? body.jobKey.trim() : "";
  const dryRun = Boolean(body.dryRun);

  if (!jobKey) {
    return NextResponse.json({ error: "jobKey is required." }, { status: 400 });
  }

  const actor = session.user?.githubUsername;

  if (!actor) {
    return NextResponse.json(
      { error: "Unable to resolve the triggering super admin." },
      { status: 400 },
    );
  }

  try {
    const run = await runDataJob(
      jobKey,
      {
        userId: session.user.id,
        githubUsername: actor,
      },
      dryRun,
    );

    return NextResponse.json({ run });
  } catch (error) {
    const response = toDbErrorResponse(error);

    if (response) {
      return response;
    }

    throw error;
  }
}
