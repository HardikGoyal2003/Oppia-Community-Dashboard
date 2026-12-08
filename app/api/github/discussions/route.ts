import { NextResponse } from "next/server";
import { parseContributionPlatform } from "@/lib/auth/auth.types";
import {
  platformRequiredResponse,
  requireSession,
  resolveContributionPlatform,
} from "@/lib/auth/session";
import { GITHUB_REPOS } from "@/lib/config";
import {
  fetchUnansweredDiscussions,
  GitHubGraphQLError,
} from "@/lib/github/github.fetcher";
import {
  getStoredOrgMeta,
  isValidCachedOrgMeta,
  toFetcherOrgMeta,
  type FetcherOrgMeta,
} from "@/lib/org-meta/org-meta.service";
import type { ContributionPlatform } from "@/lib/auth/auth.types";

export async function POST(req: Request) {
  const auth = await requireSession();

  if (auth.response) {
    return auth.response;
  }

  const { session } = auth;

  try {
    let clientOrgMeta: FetcherOrgMeta | undefined;
    let requestedPlatform: ContributionPlatform | null = null;

    try {
      const body = await req.json();
      if (body.orgMeta && isValidCachedOrgMeta(body.orgMeta)) {
        clientOrgMeta = toFetcherOrgMeta(body.orgMeta);
      }
      requestedPlatform = parseContributionPlatform(body.platform);
    } catch {
      // No body or invalid JSON — proceed without client orgMeta.
    }

    // Admins may inspect any platform; everyone else is limited to the
    // platform selected during sign-up.
    const platform = resolveContributionPlatform(session, requestedPlatform);

    if (!platform) {
      return platformRequiredResponse();
    }

    const repoTarget = GITHUB_REPOS[platform];

    if (!repoTarget) {
      return NextResponse.json(
        { error: `No GitHub repo configured for platform: ${platform}` },
        { status: 500 },
      );
    }

    const discussions = await fetchUnansweredDiscussions(
      repoTarget,
      platform,
      clientOrgMeta,
    );

    const orgMeta = await getStoredOrgMeta(platform);
    return NextResponse.json({
      discussions,
      orgMeta,
    });
  } catch (error) {
    console.error(error);

    if (error instanceof GitHubGraphQLError) {
      return NextResponse.json(
        { error: error.message, details: error.details },
        { status: 502 },
      );
    }

    return NextResponse.json(
      { error: "Failed to fetch GitHub discussions" },
      { status: 500 },
    );
  }
}
