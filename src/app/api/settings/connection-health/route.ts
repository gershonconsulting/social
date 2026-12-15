export const runtime = "edge";
/**
 * v4.97.0 — GET /api/settings/connection-health
 *
 * The facts behind Settings → "Connection status" (big ✓ / ✗ per network)
 * for the caller's own workspace. Read-only; never calls LinkedIn or X (a
 * server-side test from a Cloudflare IP says nothing about the real session).
 * The verdict comes from what was actually collected: see
 * src/lib/settings/connection-health-core.ts.
 */
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db-raw";
import { ClientStatus, Platform } from "@prisma/client";
import { resolveRequestOrg } from "@/lib/session-org";
import { queueStatus } from "@/lib/remote-collect";
import { getOrgCookies, getXHandle } from "@/lib/x-session";
import {
  READ_WINDOW_HOURS,
  judgeAll,
  type CollectorFacts,
  type HealthInput,
  type NetworkFacts,
} from "@/lib/settings/connection-health-core";

export const dynamic = "force-dynamic";

async function networkFacts(orgId: string, platform: Platform, since: Date): Promise<NetworkFacts> {
  const conns = await prisma.platformConnection.findMany({
    where: {
      organizationId: orgId,
      platform,
      isEnabled: true,
      externalAccountUrl: { not: null },
      client: { status: ClientStatus.ACTIVE, archivedAt: null },
    },
    select: { id: true, lastSyncError: true },
  });
  if (!conns.length) return { accounts: 0, accountsReadInWindow: 0, lastReadAt: null, errors: [] };
  const [recent, newest] = await Promise.all([
    prisma.socialPost.groupBy({
      by: ["platformConnectionId"],
      where: { organizationId: orgId, platform, updatedAt: { gte: since } },
      _count: { _all: true },
    }),
    prisma.socialPost.aggregate({ where: { organizationId: orgId, platform }, _max: { updatedAt: true } }),
  ]);
  const ids = new Set(conns.map((c) => c.id));
  return {
    accounts: conns.length,
    accountsReadInWindow: recent.filter((r) => ids.has(r.platformConnectionId)).length,
    lastReadAt: newest._max.updatedAt ? newest._max.updatedAt.toISOString() : null,
    errors: conns.map((c) => c.lastSyncError).filter((e): e is string => !!e).map((e) => e.slice(0, 300)),
  };
}

async function collectorFacts(orgId: string): Promise<CollectorFacts> {
  try {
    const q = await queueStatus(orgId);
    const run = q.jobs.find((j) => (j.status === "done" || j.status === "failed") && j.finishedAt);
    return {
      agents: q.agents.map((a) => ({ label: a.label, version: a.version, lastSeenAt: a.lastSeenAt, live: a.live })),
      lastRun: run
        ? {
            finishedAt: run.finishedAt as string,
            ok: run.status === "done",
            errors: [...(run.result?.errors ?? []), ...(run.error ? [run.error] : [])],
          }
        : null,
    };
  } catch {
    return { agents: [], lastRun: null };
  }
}

async function linkedinSession(orgId: string): Promise<HealthInput["linkedinSession"]> {
  try {
    const row = await prisma.orgSetting.findUnique({
      where: { organizationId_key: { organizationId: orgId, key: "linkedin_session" } },
    });
    if (!row?.value) return null;
    const v = JSON.parse(row.value) as { state?: string; since?: string };
    if ((v.state === "signed_in" || v.state === "signed_out") && typeof v.since === "string") {
      return { state: v.state, since: v.since };
    }
  } catch {
    /* unreadable → unknown */
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const org = await resolveRequestOrg(req);
    if (!org.ok) return NextResponse.json({ success: false, error: org.error }, { status: org.status });
    const now = Date.now();
    const since = new Date(now - READ_WINDOW_HOURS * 3_600_000);
    const [linkedin, twitter, collector, liSession, xCookies, xHandle] = await Promise.all([
      networkFacts(org.orgId, Platform.LINKEDIN, since),
      networkFacts(org.orgId, Platform.TWITTER, since),
      collectorFacts(org.orgId),
      linkedinSession(org.orgId),
      getOrgCookies(org.orgId, "TWITTER").catch(() => null),
      getXHandle(org.orgId).catch(() => null),
    ]);
    const input: HealthInput = {
      now,
      linkedin,
      twitter,
      collector,
      linkedinSession: liSession,
      xSession: {
        present: !!(xCookies?.cookies.auth_token && xCookies?.cookies.ct0),
        capturedAt: xCookies?.capturedAt ?? null,
        handle: xHandle,
      },
    };
    return NextResponse.json({ success: true, data: { checkedAt: new Date(now).toISOString(), tiles: judgeAll(input) } });
  } catch (err) {
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : "Check failed" },
      { status: 500 },
    );
  }
}
