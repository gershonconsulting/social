export const runtime = 'edge';
/**
 * One-off / on-demand recompute of DailyCompliance under the Publish-only rule
 * (v4.96.0). Updates DERIVED numbers only (status, verifiedPostCount) through the
 * normal compliance engine; nothing is deleted and days before 2026-12-01 are
 * refused (they keep the old rule).
 *
 *   GET /api/cron/recompute-publish-only?from=2026-12-01&to=2026-12-09&limit=25&cursor=<id>
 *   Authorization: Bearer <CRON_SECRET>
 *
 * Scope: CAMPAIGN and INTERNAL, not archived (the companies the rule applies to).
 * Returns { processed, rowsChanged, companyPosts, next } — loop until next is null.
 */
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { ClientStatus, ClientType } from "@prisma/client";
import { recomputeClientCompliance } from "@/lib/compliance/engine";
import { runBatch } from "@/lib/jobs/daily-sync-batch";
import { PUBLISH_ONLY_FROM } from "@/lib/publish-only";

const DAY = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const sp = new URL(req.url).searchParams;
  const from = sp.get("from") || PUBLISH_ONLY_FROM;
  const to = sp.get("to") || new Date().toISOString().slice(0, 10);
  if (!DAY.test(from) || !DAY.test(to) || from > to) {
    return NextResponse.json({ success: false, error: "from and to must be YYYY-MM-DD, from <= to" }, { status: 400 });
  }
  if (from < PUBLISH_ONLY_FROM) {
    return NextResponse.json({ success: false, error: `from must be ${PUBLISH_ONLY_FROM} or later (earlier months keep the old rule)` }, { status: 400 });
  }
  const rawCursor = sp.get("cursor");
  const cursor = rawCursor && /^[A-Za-z0-9_-]{1,64}$/.test(rawCursor) ? rawCursor : null;
  const n = Number.parseInt(sp.get("limit") ?? "", 10);
  const limit = Number.isFinite(n) ? Math.min(50, Math.max(1, n)) : 25;

  const rows = await prisma.client.findMany({
    where: {
      status: { not: ClientStatus.ARCHIVED },
      clientType: { in: [ClientType.CAMPAIGN, ClientType.INTERNAL] },
      ...(cursor ? { id: { gt: cursor } } : {}),
    },
    select: { id: true },
    orderBy: { id: "asc" },
    take: limit + 1,
  });
  const ids = rows.slice(0, limit).map((r) => r.id);
  const rangeStart = new Date(`${from}T12:00:00Z`);
  const rangeEnd = new Date(`${to}T12:00:00Z`);
  let rowsChanged = 0;
  let companyPosts = 0;
  const r = await runBatch(ids, rows.length > limit, async (id) => {
    const res = await recomputeClientCompliance(id, rangeStart, rangeEnd);
    for (const x of res) { rowsChanged += x.rowsChanged; companyPosts += x.companyPosts; }
  });
  return NextResponse.json({
    success: true,
    from,
    to,
    processed: r.processed,
    failed: r.failed,
    rowsChanged,
    companyPosts,
    next: r.next ? { cursor: r.next } : null,
  });
}
