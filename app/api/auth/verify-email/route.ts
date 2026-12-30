import { NextRequest, NextResponse } from "next/server";

/** Address used in earlier emails: forwards to the confirmation page. */
export async function GET(request: NextRequest) {
  const page = new URL("/verify-email", request.url);
  const token = request.nextUrl.searchParams.get("token");
  if (token) page.searchParams.set("token", token);
  return NextResponse.redirect(page);
}
