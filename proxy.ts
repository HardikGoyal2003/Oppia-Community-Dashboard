import { withAuth } from "next-auth/middleware";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";
import { isSuperAdminRole } from "@/lib/auth/roles";
import { isMaintenanceModeEnabled } from "@/lib/config/maintenance";

export default withAuth(
  function middleware(req: NextRequest) {
    const { pathname } = req.nextUrl;
    const maintenanceModeEnabled = isMaintenanceModeEnabled();
    const token = (
      req as NextRequest & {
        nextauth?: {
          token?: {
            invalidUser?: boolean;
            role?: string;
          } | null;
        };
      }
    ).nextauth?.token;
    const isSuperAdmin = isSuperAdminRole(token?.role);

    if (maintenanceModeEnabled) {
      if (isSuperAdmin) {
        return NextResponse.next();
      }

      if (pathname.startsWith("/api/")) {
        return NextResponse.json(
          { error: "Maintenance mode is enabled." },
          { status: 503 },
        );
      }

      if (pathname !== "/maintenance") {
        return NextResponse.redirect(new URL("/maintenance", req.url));
      }

      return NextResponse.next();
    }

    if (pathname === "/maintenance") {
      return NextResponse.redirect(new URL("/", req.url));
    }

    if (pathname === "/control-panel") {
      if (!token || token.invalidUser) {
        return NextResponse.redirect(new URL("/login", req.url));
      }

      if (!isSuperAdmin) {
        // Rewrite keeps the requested URL in the address bar while rendering
        // the unauthorized screen.
        return NextResponse.rewrite(new URL("/unauthorized", req.url), {
          status: 403,
        });
      }
    }

    // Valid logged-in users should not access home or login
    if (
      token &&
      !token.invalidUser &&
      (pathname === "/" || pathname === "/login")
    ) {
      return NextResponse.redirect(new URL("/dashboard", req.url));
    }

    return NextResponse.next();
  },
  {
    callbacks: {
      authorized: ({ token, req }) => {
        const { pathname } = req.nextUrl;

        // Public pages: always accessible
        if (
          pathname === "/" ||
          pathname === "/login" ||
          pathname === "/maintenance" ||
          pathname === "/unauthorized" ||
          pathname.startsWith("/api/")
        ) {
          return true;
        }

        if (pathname === "/control-panel") {
          return !!token && !token.invalidUser;
        }

        // Protected routes: only valid users
        if (pathname.startsWith("/dashboard")) {
          return !!token && !token.invalidUser;
        }

        return true;
      },
    },
    pages: {
      signIn: "/login",
    },
  },
);

export const config = {
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico).*)"],
};
