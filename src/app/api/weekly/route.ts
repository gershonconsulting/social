export const runtime = "edge";
import { NextRequest, NextResponse } from "next/server";
import { ClientStatus, ClientType, ConnectionStatus } from "@prisma/client";
import prisma from "@/lib/db";
import { dashAuthorized, weekFrom } from "@/lib/dash-auth";
import { postingWeekly } from "@/lib/dash/weekly";
import { isMutedUnit, mutedNames } from "@/lib/alerts/collection-stall-core";

/**
 * One week of client posting for the weekly board (dash.gershon.ai). Read-only; only the board's
 * signature opens it (lib/dash-auth.ts). Active campaign clients of Gershon's workspace, ended ones left out.
 */
export async function GET(req: NextRequest) {
  const headers = { "Cache-Control": "no-store" };
  if (!(await dashAuthorized(req.headers.get("authorization"), "social"))) return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers });
  const w = weekFrom(req.url);
  if (!w) return NextResponse.json({ error: "start and end must be a Monday-to-Sunday week" }, { status: 400, headers });
  try {
    const org = await prisma.organization.findFirst({ where: { isPrimary: true }, select: { id: true } });
    if (!org) return NextResponse.json({ error: "no workspace" }, { status: 503, headers });
    const muted = mutedNames(process.env.COLLECTION_STALL_MUTE);
    const clients = (await prisma.client.findMany({
      where: { organizationId: org.id, status: ClientStatus.ACTIVE, clientType: ClientType.CAMPAIGN, archivedAt: null },
      select: { id: true, name: true, platformConnections: { where: { isEnabled: true, connectionStatus: { in: [ConnectionStatus.ERROR, ConnectionStatus.EXPIRED] } }, select: { id: true } } },
    })).filter((c) => !isMutedUnit({ client: c.name, workspace: "" }, muted));
    const count = async (from: string, to: string) => {
      const rows = await prisma.socialPost.groupBy({ by: ["clientId"], where: { clientId: { in: clients.map((c) => c.id) }, publishedDateLocal: { gte: from, lte: to } }, _count: { _all: true } });
      return new Map((rows as { clientId: string; _count: { _all: number } }[]).map((r) => [r.clientId, r._count._all]));
    };
    const [now, before] = await Promise.all([count(w.start, w.end), count(w.prevStart, w.prevEnd)]);
    const over = new Date().toISOString().slice(0, 10) > w.end;
    return NextResponse.json(postingWeekly(clients.map((c) => ({ name: c.name, posts: now.get(c.id) || 0, prev: before.get(c.id) || 0, broken: c.platformConnections.length })), over), { headers });
  } catch (e) {
    console.error("dash weekly failed", (e as Error)?.message);
    return NextResponse.json({ error: "failed" }, { status: 500, headers });
  }
}
