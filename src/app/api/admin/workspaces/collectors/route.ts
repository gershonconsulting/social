export const runtime = "edge";
/**
 * v4.93.1 — GET /api/admin/workspaces/collectors?orgId=<workspace>   (platform admin only, read-only)
 *
 * Which Chrome collectors a client workspace has (extension version, last
 * check-in, listening now), its recent collection jobs, and when each of its
 * companies was last read. /api/collect/queue only shows the signed-in
 * user's own workspace, so until now nobody at Gershon could see whether a
 * client's dedicated computer (e.g. Dmitri's Flexidesktop for VALOS) had the
 * extension running.
 *
 * v4.93.2 — GET also gives each company's post count, newest post and posts
 * saved in the last 24 h (to check a collection actually landed).
 * POST { orgId } queues a collection of every company in that workspace;
 * the workspace's own Chrome collector picks it up within a minute.
 */
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db-raw";
import { UserRole } from "@prisma/client";
import { requireRole } from "@/lib/auth";
import { adminScopeFor } from "@/lib/admin-scope";
import { queueStatus, requestCollection } from "@/lib/remote-collect";
import { EXTENSION_LATEST } from "@/lib/extension-version";

async function denied(): Promise<NextResponse | null> {
  try {
    const actor = await requireRole(UserRole.ADMIN);
    const scope = await adminScopeFor(actor);
    if (!scope.isPlatformAdmin || !scope.orgId) throw new Error("FORBIDDEN");
    return null;
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "UNAUTHORIZED") return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
    return NextResponse.json({ success: false, error: "Platform admins only" }, { status: 403 });
  }
}

export async function POST(req: NextRequest) {
  const no = await denied();
  if (no) return no;
  const body = (await req.json().catch(() => ({}))) as { orgId?: string };
  const orgId = typeof body.orgId === "string" ? body.orgId : "";
  if (!orgId) return NextResponse.json({ success: false, error: "orgId required" }, { status: 400 });
  try {
    const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { id: true } });
    if (!org) return NextResponse.json({ success: false, error: "Workspace not found" }, { status: 404 });
    const job = await requestCollection(orgId, null);
    const { listening } = await queueStatus(orgId);
    return NextResponse.json({ success: true, data: { job, listening } });
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "failed" }, { status: 500 });
  }
}

export async function GET(req: NextRequest) {
  const no = await denied();
  if (no) return no;
  const orgId = req.nextUrl.searchParams.get("orgId") || "";
  if (!orgId) return NextResponse.json({ success: false, error: "orgId required" }, { status: 400 });
  try {
    const org = await prisma.organization.findUnique({ where: { id: orgId }, select: { id: true, name: true } });
    if (!org) return NextResponse.json({ success: false, error: "Workspace not found" }, { status: 404 });
    const queue = await queueStatus(orgId);
    const connections = await prisma.platformConnection.findMany({
      where: { organizationId: orgId, platform: { in: ["LINKEDIN", "TWITTER"] } },
      select: {
        platform: true, isEnabled: true, connectionStatus: true, lastSyncAt: true, lastSyncError: true,
        client: { select: { id: true, name: true, clientType: true, status: true } },
      },
    });
    const since = new Date(Date.now() - 24 * 3600 * 1000);
    const [all, recent] = await Promise.all([
      prisma.socialPost.groupBy({ by: ["clientId", "platform"], where: { organizationId: orgId }, _count: { _all: true }, _max: { publishedAtUtc: true, createdAt: true } }),
      prisma.socialPost.groupBy({ by: ["clientId", "platform"], where: { organizationId: orgId, createdAt: { gte: since } }, _count: { _all: true } }),
    ]);
    const key = (c: string | null | undefined, p: string) => `${c}|${p}`;
    const stats = new Map(all.map((g) => [key(g.clientId, g.platform), g]));
    const fresh = new Map(recent.map((g) => [key(g.clientId, g.platform), g._count._all]));
    const companies = connections
      .map((c) => ({
        company: c.client?.name ?? null,
        clientType: c.client?.clientType ?? null,
        status: c.client?.status ?? null,
        platform: c.platform,
        enabled: c.isEnabled,
        lastSyncAt: c.lastSyncAt,
        lastSyncError: c.lastSyncError ? c.lastSyncError.slice(0, 200) : null,
        posts: stats.get(key(c.client?.id, c.platform))?._count._all ?? 0,
        newestPost: stats.get(key(c.client?.id, c.platform))?._max.publishedAtUtc ?? null,
        lastSaved: stats.get(key(c.client?.id, c.platform))?._max.createdAt ?? null,
        savedLast24h: fresh.get(key(c.client?.id, c.platform)) ?? 0,
      }))
      .sort((a, b) => String(a.company).localeCompare(String(b.company)) || a.platform.localeCompare(b.platform));
    return NextResponse.json({ success: true, data: { workspace: org, latestExtension: EXTENSION_LATEST, ...queue, companies } });
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "failed" }, { status: 500 });
  }
}
