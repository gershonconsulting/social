export const runtime = 'edge';
/**
 * Daily sync orchestrator.
 *
 * Runs in this order:
 *   1. runDailySync — legacy server-side post fetch (uses adapter registry +
 *      stored cookies/tokens). Best-effort: kept around because some
 *      platforms (Google Business, etc.) still go through it.
 *   2. Compliance recompute for all active clients, in cursor batches.
 *   3. (Phantombuster fallback — retired in v4.29.0.)
 *
 * The Chrome extension daily auto-sync (v0.10.0) is the primary data path —
 * runs inside the user's logged-in browser at their real residential IP, so
 * LinkedIn/X can't tell it from manual browsing. Phantombuster is the
 * fallback that kicks in when Chrome was closed all day.
 *
 * v4.95.1: one stage per call so no request nears Cloudflare's 100 s limit
 * (it returned HTTP 524 when everything ran in one call):
 *   GET ?stage=prep                         one-shots + legacy fetch -> next: compliance
 *   GET ?stage=compliance&cursor=<id>&limit=25   one batch -> next cursor or null
 * Mirror-sync is called by the workflow itself (own step), not from here.
 *
 * Auth: Authorization: Bearer <CRON_SECRET> header required when CRON_SECRET
 * is set in the environment.
 */

import { NextRequest, NextResponse } from "next/server";
import { runDailySync } from "@/lib/jobs/sync";
import prisma from "@/lib/db";
import { recomputeClientCompliance } from "@/lib/compliance/engine";
import { ClientStatus } from "@prisma/client";
import { subDays } from "date-fns";
import { isolateDmitri } from "@/lib/workspaces/empty-workspace";
import { seedValosWorkspace } from "@/lib/workspaces/seed-valos";
import { linkAltaviaCompetitors } from "@/lib/workspaces/link-altavia-competitors";
import { importRadarCompetitorsOnce } from "@/lib/workspaces/import-radar-competitors";
import { parseDailySyncParams, runBatch } from "@/lib/jobs/daily-sync-batch";
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (secret) {
    const auth = req.headers.get("authorization");
    if (auth !== `Bearer ${secret}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const { stage, cursor, limit } = parseDailySyncParams(new URL(req.url).searchParams);
  const timestamp = new Date().toISOString();

  if (stage === "prep") {
    // Backstop for the one-shot in the dashboard layout: make sure Dmitri's
    // workspace is emptied even if nobody has opened the dashboard. Marker-
    // guarded, never throws.
    await isolateDmitri();
    await seedValosWorkspace();
    await linkAltaviaCompetitors();
    // v4.69.0: every client's competitors from Radar (one-shot, marker-guarded).
    await importRadarCompetitorsOnce();

    // Legacy server-side post fetch (covers non-LinkedIn/X platforms).
    let legacy: { ran: boolean; error?: string } = { ran: false };
    try {
      await runDailySync(null);
      legacy = { ran: true };
    } catch (e) {
      legacy = { ran: false, error: e instanceof Error ? e.message : String(e) };
    }
    // v4.29.0: Phantombuster retired; the Chrome extension is the collection path.
    return NextResponse.json({
      success: true,
      stage,
      legacySync: legacy,
      next: { stage: "compliance", cursor: null },
      timestamp,
    });
  }

  // stage === "compliance": one bounded batch of active clients, ordered by id.
  try {
    const rows = await prisma.client.findMany({
      where: { status: ClientStatus.ACTIVE, ...(cursor ? { id: { gt: cursor } } : {}) },
      select: { id: true },
      orderBy: { id: "asc" },
      take: limit + 1,
    });
    const more = rows.length > limit;
    const ids = rows.slice(0, limit).map((r) => r.id);
    const rangeEnd = new Date();
    const rangeStart = subDays(rangeEnd, 2);
    const r = await runBatch(ids, more, async (id) => {
      await recomputeClientCompliance(id, rangeStart, rangeEnd);
    });
    return NextResponse.json({
      success: true,
      stage,
      processed: r.processed,
      failed: r.failed,
      next: r.next ? { stage: "compliance", cursor: r.next } : null,
      timestamp,
    });
  } catch (e) {
    return NextResponse.json(
      { success: false, stage, error: e instanceof Error ? e.message : String(e), timestamp },
      { status: 500 },
    );
  }
}
