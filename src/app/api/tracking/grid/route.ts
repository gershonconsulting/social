export const runtime = "edge";
/**
 * GET /api/tracking/grid — feeds the Collected and Posted pages (v4.88.0).
 * Per company, last 14 ET days: did our collector read it, how many posts.
 * Scoped to the caller's workspace by db.ts. Four queries, no post rows loaded.
 */
import { NextResponse } from "next/server";
import prisma from "@/lib/db";
import { buildGrid, lastDayKeys } from "@/lib/tracking/grid";

export const dynamic = "force-dynamic";

const DAYS = 14;

export async function GET() {
  try {
    const dayKeys = lastDayKeys(DAYS);
    const from = new Date(Date.parse(dayKeys[0] + "T00:00:00Z") - 86_400_000); // ET day starts at or after UTC midnight-1d

    const [clients, syncRows, posts, last] = await Promise.all([
      prisma.client.findMany({
        where: { archivedAt: null, status: { not: "ARCHIVED" } },
        select: { id: true, name: true, clientType: true },
        orderBy: { name: "asc" },
      }),
      prisma.syncJob.findMany({
        where: { jobType: "POST_SYNC", clientId: { not: null }, startedAt: { gte: from } },
        select: { clientId: true, startedAt: true, status: true, errorLogJson: true },
      }),
      prisma.socialPost.groupBy({
        by: ["clientId", "publishedDateLocal"],
        where: { publishedDateLocal: { gte: dayKeys[0] } },
        _count: { _all: true },
      }),
      prisma.socialPost.groupBy({ by: ["clientId"], _max: { publishedDateLocal: true } }),
    ]);

    const lastPostKeys: Record<string, string | null> = {};
    for (const r of last) lastPostKeys[r.clientId] = r._max.publishedDateLocal ?? null;

    const rows = buildGrid(
      clients.map((c) => ({ id: c.id, name: c.name, clientType: String(c.clientType) })),
      syncRows.map((r) => ({ clientId: r.clientId as string, startedAt: r.startedAt, status: String(r.status), errorLogJson: r.errorLogJson })),
      posts.map((p) => ({ clientId: p.clientId, dayKey: p.publishedDateLocal, count: p._count._all })),
      lastPostKeys,
      dayKeys,
    );

    return NextResponse.json({ success: true, data: { dayKeys, rows } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Server error";
    return NextResponse.json({ success: false, error: message }, { status: 500 });
  }
}
