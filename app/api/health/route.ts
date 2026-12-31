import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Lightweight liveness endpoint for container health checks. It deliberately
 * touches no database or session so a busy (or overloaded) panel still reports
 * healthy instead of being restarted mid-traffic. The server guard exempts it
 * from per-client rate limits and the admission gate.
 */
export function GET() {
  return NextResponse.json(
    { status: "ok" },
    { headers: { "cache-control": "no-store" } },
  );
}
