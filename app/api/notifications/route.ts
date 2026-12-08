import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth/session";
import {
  getNotificationsByUid,
  markNotificationAsReadByUid,
} from "@/lib/notifications/user-notifications.service";
import { toDbErrorResponse } from "@/lib/api/error-response";

export async function GET(req: Request) {
  const auth = await requireSession();

  if (auth.response) {
    return auth.response;
  }

  const { session } = auth;
  const { searchParams } = new URL(req.url);
  const statusParam = searchParams.get("status");
  const status =
    statusParam === "read"
      ? "READ"
      : statusParam === "unread"
        ? "UNREAD"
        : "ALL";

  try {
    const notifications = await getNotificationsByUid(session.user.id, status);

    return NextResponse.json({ notifications });
  } catch (error) {
    const response = toDbErrorResponse(error);

    if (response) {
      return response;
    }

    throw error;
  }
}

export async function PATCH(req: Request) {
  const auth = await requireSession();

  if (auth.response) {
    return auth.response;
  }

  const { session } = auth;
  const body = await req.json();
  const notificationId =
    typeof body.notificationId === "string" ? body.notificationId.trim() : "";

  if (!notificationId) {
    return NextResponse.json(
      { error: "Invalid notification id." },
      { status: 400 },
    );
  }

  try {
    await markNotificationAsReadByUid(session.user.id, notificationId);
  } catch (error) {
    const response = toDbErrorResponse(error);

    if (response) {
      return response;
    }

    throw error;
  }

  return NextResponse.json({ success: true });
}
