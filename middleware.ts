import { NextResponse, type NextRequest } from "next/server";
import { checkConsoleOrigin } from "./lib/console-origin";

// The deployed HTTP entry covers SSR, RSC and direct PDF/API navigation without an extra sign-in.
export function middleware(request: NextRequest) {
  const checked = checkConsoleOrigin(request);
  if (!checked.ok) return new NextResponse("Forbidden", { status: 403, headers: { "Cache-Control": "no-store" } });
  const response = NextResponse.next();
  response.headers.set("Cross-Origin-Resource-Policy", "same-origin");
  response.headers.set("X-Content-Type-Options", "nosniff");
  response.headers.set("Cache-Control", "no-store");
  return response;
}
export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
