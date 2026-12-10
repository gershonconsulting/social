export const runtime = "edge";
/**
 * v4.95.0 — per-client "Data collection stopped" alert.
 *
 * GET  /api/cron/collection-stall   → preview: every client unit and why it is stalled. NEVER sends.
 * POST /api/cron/collection-stall   → 1) runs mirror-sync if it has not run for 6 h (client workspaces
 *                                        only get posts through it), 2) sends ONE internal email per
 *                                        stalled client per New York day to report@gershonconsulting.com.
 * Both: Authorization: Bearer <CRON_SECRET>. Called hourly by .github/workflows/collection-stall.yml.
 * Rules: src/lib/alerts/collection-stall-core.ts.
 */
import { NextRequest, NextResponse } from "next/server";
import { evaluate, readMirrorSyncAt, runStallAlerts } from "@/lib/alerts/collection-stall";

const MIRROR_EVERY_MS = 6 * 3_600_000;

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET;
  return !!secret && req.headers.get("authorization") === `Bearer ${secret}`;
}

export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  try {
    const ev = await evaluate();
    return NextResponse.json({ success: true, data: { ...ev, stalled: ev.verdicts.filter((v) => v.stalled).length } });
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "failed" }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  let mirror: unknown = "fresh";
  try {
    const last = await readMirrorSyncAt();
    if (!last || Date.now() - Date.parse(last) > MIRROR_EVERY_MS) {
      const url = new URL(req.url);
      const r = await fetch(`${url.protocol}//${url.host}/api/cron/mirror-sync`, {
        method: "POST",
        headers: { Authorization: `Bearer ${process.env.CRON_SECRET}` },
      });
      mirror = { status: r.status, body: (await r.text()).slice(0, 300) };
    }
  } catch (e) {
    mirror = { error: e instanceof Error ? e.message : String(e) };
  }
  try {
    const run = await runStallAlerts({ send: true });
    return NextResponse.json({ success: true, data: { mirror, ...run } });
  } catch (e) {
    return NextResponse.json({ success: false, mirror, error: e instanceof Error ? e.message : "failed" }, { status: 500 });
  }
}
