import { NextResponse } from "next/server";
import { parseContributionPlatform } from "@/lib/auth/auth.types";
import { requireSession } from "@/lib/auth/session";
import { toDbErrorResponse } from "@/lib/api/error-response";
import { updateUserPlatform } from "@/lib/users/users.service";

type PlatformRequestBody = {
  platform?: string | null;
};

// Allows the logged-in user to set their own contribution platform.
export async function PATCH(req: Request) {
  const auth = await requireSession();

  if (auth.response) {
    return auth.response;
  }

  const { session } = auth;
  const body = (await req
    .json()
    .catch(() => null)) as PlatformRequestBody | null;
  const platform = parseContributionPlatform(body?.platform);

  if (!platform) {
    return NextResponse.json(
      { error: "Invalid platform. Expected WEB or ANDROID." },
      { status: 400 },
    );
  }

  try {
    await updateUserPlatform(session.user.id, platform);
  } catch (error) {
    const response = toDbErrorResponse(error);

    if (response) {
      return response;
    }

    throw error;
  }

  return NextResponse.json({ success: true, platform });
}
