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
 */
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db-raw";
import { UserRole } from "@prisma/client";
import { requireRole } from "@/lib/auth";
import { adminScopeFor } from "@/lib/admin-scope";
import { queueStatus } from "@/lib/remote-collect";
import { EXTENSION_LATEST } from "@/lib/extension-version";

export async function GET(req: NextRequest) {
  try {
    const actor = await requireRole(UserRole.ADMIN);
    const scope = await adminScopeFor(actor);
    if (!scope.isPlatformAdmin || !scope.orgId) throw new Error("FORBIDDEN");
  } catch (e) {
    const m = e instanceof Error ? e.message : "";
    if (m === "UNAUTHORIZED") return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
    return NextResponse.json({ success: false, error: "Platform admins only" }, { status: 403 });
  }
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
    const companies = connections
      .map((c) => ({
        company: c.client?.name ?? null,
        clientType: c.client?.clientType ?? null,
        status: c.client?.status ?? null,
        platform: c.platform,
        enabled: c.isEnabled,
        lastSyncAt: c.lastSyncAt,
        lastSyncError: c.lastSyncError ? c.lastSyncError.slice(0, 200) : null,
      }))
      .sort((a, b) => String(a.company).localeCompare(String(b.company)) || a.platform.localeCompare(b.platform));
    return NextResponse.json({ success: true, data: { workspace: org, latestExtension: EXTENSION_LATEST, ...queue, companies } });
  } catch (e) {
    return NextResponse.json({ success: false, error: e instanceof Error ? e.message : "failed" }, { status: 500 });
  }
}
