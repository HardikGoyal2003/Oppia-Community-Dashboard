import { NextResponse } from "next/server";
import { parseContributionPlatform } from "@/lib/auth/auth.types";
import { requirePlatform } from "@/lib/auth/session";
import { getDiscussionMetricHistory } from "@/lib/discussion-metrics/discussion-metrics.service";

export async function GET(req: Request) {
  const requestedPlatform = parseContributionPlatform(
    new URL(req.url).searchParams.get("platform"),
  );

  // Admins may inspect any platform; everyone else is limited to the
  // platform selected during sign-up.
  const auth = await requirePlatform(requestedPlatform);

  if (auth.response) {
    return auth.response;
  }

  const { platform } = auth;

  try {
    const metrics = await getDiscussionMetricHistory(platform);

    return NextResponse.json({ metrics });
  } catch (error) {
    console.error(error);

    return NextResponse.json(
      { error: "Failed to fetch discussion metrics." },
      { status: 500 },
    );
  }
}
