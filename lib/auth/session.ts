import { getServerSession, type Session } from "next-auth";
import { redirect } from "next/navigation";
import { NextResponse } from "next/server";
import { authOptions } from "./auth.options";
import type { ContributionPlatform } from "./auth.types";
import {
  ADMIN_ROLES,
  SUPER_ADMIN_ROLES,
  TEAM_LEAD_ROLES,
  canSelectPlatform,
  type UserRole,
} from "./roles";

/** A session whose user is guaranteed to be present and valid. */
export type AuthenticatedSession = Session & {
  user: NonNullable<Session["user"]>;
};

/**
 * Result of an API auth guard. Exactly one of `session` or `response` is set,
 * so callers can early-return the response when authentication fails.
 */
export type ApiAuthResult =
  | { session: AuthenticatedSession; response?: undefined }
  | { session?: undefined; response: NextResponse };

/** Result of an API platform guard. */
export type ApiPlatformResult =
  | {
      session: AuthenticatedSession;
      platform: ContributionPlatform;
      response?: undefined;
    }
  | {
      session?: undefined;
      platform?: undefined;
      response: NextResponse;
    };

/**
 * Builds the standard unauthorized API response.
 *
 * @returns A 403 response for unauthenticated or unauthorized callers.
 */
function unauthorizedResponse(): NextResponse {
  return NextResponse.json({ error: "Unauthorized" }, { status: 403 });
}

/**
 * Builds the standard response for a request that has no usable platform.
 *
 * @returns A 400 response describing the missing platform.
 */
export function platformRequiredResponse(): NextResponse {
  return NextResponse.json(
    { error: "No contribution platform found for the current user." },
    { status: 400 },
  );
}

/**
 * Loads the current session and verifies that it belongs to a valid user.
 *
 * @returns The authenticated session, or null when unauthenticated or invalid.
 */
export async function getAuthenticatedSession(): Promise<AuthenticatedSession | null> {
  const session = await getServerSession(authOptions);

  if (!session?.user || session.invalidUser) {
    return null;
  }

  return session as AuthenticatedSession;
}

/**
 * Resolves the contribution platform a request is allowed to operate on.
 * Administrators may select any requested platform; everyone else is limited
 * to the platform chosen during sign-up.
 *
 * @param session The authenticated session.
 * @param requestedPlatform The platform requested by the caller, if any.
 * @returns The platform to use, or null when none is available.
 */
export function resolveContributionPlatform(
  session: AuthenticatedSession,
  requestedPlatform: ContributionPlatform | null,
): ContributionPlatform | null {
  return canSelectPlatform(session.user.role) && requestedPlatform
    ? requestedPlatform
    : session.user.platform;
}

/**
 * Requires a valid authenticated session for an API route.
 *
 * @returns The session, or a 403 response when unauthenticated.
 */
export async function requireSession(): Promise<ApiAuthResult> {
  const session = await getAuthenticatedSession();

  return session ? { session } : { response: unauthorizedResponse() };
}

/**
 * Requires the current user to hold one of the allowed roles.
 *
 * @param allowedRoles The roles permitted to access the route.
 * @returns The session, or a 403 response when unauthenticated or unauthorized.
 */
export async function requireRole(
  allowedRoles: readonly UserRole[],
): Promise<ApiAuthResult> {
  const result = await requireSession();

  if (result.response) {
    return result;
  }

  if (!allowedRoles.includes(result.session.user.role)) {
    return { response: unauthorizedResponse() };
  }

  return result;
}

/**
 * Requires an administrator session for an API route.
 *
 * @returns The session, or a 403 response when unauthorized.
 */
export function requireAdmin(): Promise<ApiAuthResult> {
  return requireRole(ADMIN_ROLES);
}

/**
 * Requires a super-admin session for an API route.
 *
 * @returns The session, or a 403 response when unauthorized.
 */
export function requireSuperAdmin(): Promise<ApiAuthResult> {
  return requireRole(SUPER_ADMIN_ROLES);
}

/**
 * Requires a team-lead session for an API route.
 *
 * @returns The session, or a 403 response when unauthorized.
 */
export function requireTeamLead(): Promise<ApiAuthResult> {
  return requireRole(TEAM_LEAD_ROLES);
}

/**
 * Requires a valid session with a contribution platform for an API route.
 *
 * @param requestedPlatform The platform requested by the caller, if any.
 * @returns The session and resolved platform, or an error response.
 */
export async function requirePlatform(
  requestedPlatform: ContributionPlatform | null = null,
): Promise<ApiPlatformResult> {
  const result = await requireSession();

  if (result.response) {
    return result;
  }

  const platform = resolveContributionPlatform(
    result.session,
    requestedPlatform,
  );

  if (!platform) {
    return { response: platformRequiredResponse() };
  }

  return { session: result.session, platform };
}

/**
 * Requires a valid session for a dashboard page, redirecting to login when
 * unauthenticated.
 *
 * @returns The authenticated session.
 */
export async function requirePageSession(): Promise<AuthenticatedSession> {
  const session = await getAuthenticatedSession();

  if (!session) {
    redirect("/login");
  }

  return session;
}

/**
 * Requires a valid session with a contribution platform for a dashboard page,
 * redirecting unauthenticated users to login and platform-less users to the
 * dashboard root.
 *
 * @returns The authenticated session and its contribution platform.
 */
export async function requirePagePlatform(): Promise<{
  session: AuthenticatedSession;
  platform: ContributionPlatform;
}> {
  const session = await requirePageSession();
  const { platform } = session.user;

  if (!platform) {
    redirect("/dashboard");
  }

  return { session, platform };
}
