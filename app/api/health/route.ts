import { NextResponse } from "next/server";
import { isDatabaseUp } from "@/lib/health";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** GET /api/health. Public: says only whether the app can reach its database. */
export async function GET() {
  const up = await isDatabaseUp();
  return NextResponse.json(
    { status: up ? "ok" : "not ok" },
    { status: up ? 200 : 503, headers: { "Cache-Control": "no-store" } }
  );
}
