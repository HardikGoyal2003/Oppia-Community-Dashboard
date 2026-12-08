import { NextResponse } from "next/server";
import {
  DbAuthorizationError,
  DbInvalidStateError,
  DbNotFoundError,
  DbValidationError,
  PendingMemberAccessRequestError,
} from "@/db/db.errors";

/**
 * Maps a known DB error to its standard API response.
 *
 * @param error The thrown value to map.
 * @returns The matching response, or null when the caller should rethrow.
 */
export function toDbErrorResponse<T>(error: T): NextResponse | null {
  if (error instanceof PendingMemberAccessRequestError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }

  if (error instanceof DbAuthorizationError) {
    return NextResponse.json({ error: error.message }, { status: 403 });
  }

  if (error instanceof DbNotFoundError) {
    return NextResponse.json({ error: error.message }, { status: 404 });
  }

  if (error instanceof DbInvalidStateError) {
    return NextResponse.json({ error: error.message }, { status: 409 });
  }

  if (error instanceof DbValidationError) {
    return NextResponse.json({ error: error.message }, { status: 400 });
  }

  return null;
}
