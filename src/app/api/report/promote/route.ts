export const runtime = 'edge';
import { NextRequest, NextResponse } from "next/server";
import raw from "@/lib/db-raw";
import { primaryOrgId } from "@/lib/reports/monthly/data";
import { GET as clientsGET } from "@/app/api/clients/route";
import { GET as summaryGET } from "@/app/api/analytics/summary/route";
import { GET as followersGET } from "@/app/api/followers/route";
import { summarizePublished } from "@/lib/promote/published";

/**
 * Read-only Promote feed for client.gershoncrm.com (server-to-server).
 *
 *   GET /api/report/promote?resource=clients
 *   GET /api/report/promote?resource=summary&clientId=<id>&days=30
 *   GET /api/report/promote?resource=followers&clientId=<id>
 *   GET /api/report/promote?resource=published&clientId=<id>&from=YYYY-MM-DD&to=YYYY-MM-DD
 *       → only the posts Gershon published through Publish (ScheduledPost POSTED),
 *         per ET day, engagement taken from the matching collected post.
 *         Olivier 2026-12-01: Promote counts Publish posts only from December on.
 *
 * Auth: PROMOTE_API_KEY, sent as `Authorization: Bearer <key>` or
 * `x-promote-key: <key>`. If the secret is unset (or too short) every call is
 * refused — an unset key never means "no check" here.
 *
 * The key is generated and stored by the "Rotate Promote key" workflow in
 * gershonconsulting/client (.github/workflows/rotate-promote-key.yml), which
 * writes the same value to SOCIAL_PROMOTE_KEY on gershoncrm-client and to
 * PROMOTE_API_KEY on gershoncrm-social. Nobody types it. After a rotation this
 * project needs one redeploy to pick the new value up.
 *
 * Scope: the PRIMARY workspace only (Gershon's own). The request carries no
 * session, so the delegated handlers run on the raw client; the tenant fence
 * is therefore applied here, before delegating:
 *   - clients:            filtered to clients whose organizationId is primary
 *   - summary/followers:  404 unless clientId belongs to the primary workspace
 *
 * Response bodies are exactly those of /api/clients?light=1,
 * /api/analytics/summary and /api/followers, so the caller only changes URL
 * and header.
 */

function keyOk(req: NextRequest): boolean {
  const key = process.env.PROMOTE_API_KEY || "";
  if (key.length < 24) return false;
  const auth = req.headers.get("authorization") || "";
  const given = auth.startsWith("Bearer ")
    ? auth.slice(7).trim()
    : (req.headers.get("x-promote-key") || "").trim();
  if (given.length !== key.length) return false;
  let diff = 0;
  for (let i = 0; i < key.length; i++) diff |= given.charCodeAt(i) ^ key.charCodeAt(i);
  return diff === 0;
}

function innerRequest(origin: string, path: string, params: URLSearchParams): NextRequest {
  const u = new URL(path, origin);
  params.forEach((v, k) => {
    if (k !== "resource") u.searchParams.set(k, v);
  });
  return new NextRequest(u.toString());
}

export async function GET(req: NextRequest) {
  if (!keyOk(req)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }

  try {
    const url = new URL(req.url);
    const resource = (url.searchParams.get("resource") || "clients").toLowerCase();
    const orgId = await primaryOrgId();

    if (resource === "clients") {
      const owned = await raw.client.findMany({
        where: { organizationId: orgId },
        select: { id: true },
      });
      const allowed = new Set(owned.map((c) => c.id));

      const params = new URLSearchParams(url.searchParams);
      params.set("light", "1");
      const res = await clientsGET(innerRequest(url.origin, "/api/clients", params));
      const body = (await res.json()) as { success?: boolean; data?: Array<{ id: string }>; error?: string };
      if (!body?.success || !Array.isArray(body.data)) {
        return NextResponse.json(body ?? { success: false, error: "clients query failed" }, { status: res.status || 500 });
      }
      return NextResponse.json(
        { success: true, data: body.data.filter((c) => allowed.has(c.id)) },
        { headers: { "Cache-Control": "private, max-age=60" } },
      );
    }

    if (resource === "summary" || resource === "followers") {
      const clientId = url.searchParams.get("clientId");
      if (!clientId) {
        return NextResponse.json({ success: false, error: "clientId is required" }, { status: 400 });
      }
      const owned = await raw.client.findFirst({
        where: { id: clientId, organizationId: orgId },
        select: { id: true },
      });
      if (!owned) {
        return NextResponse.json({ success: false, error: "Unknown client" }, { status: 404 });
      }
      if (resource === "summary") {
        return summaryGET(innerRequest(url.origin, "/api/analytics/summary", url.searchParams));
      }
      return followersGET(innerRequest(url.origin, "/api/followers", url.searchParams));
    }

    if (resource === "published") {
      const clientId = url.searchParams.get("clientId");
      const day = /^\d{4}-\d{2}-\d{2}$/;
      const from = url.searchParams.get("from") || "";
      const to = url.searchParams.get("to") || "";
      if (!clientId || !day.test(from) || !day.test(to) || from > to) {
        return NextResponse.json({ success: false, error: "clientId, from and to (YYYY-MM-DD) are required" }, { status: 400 });
      }
      const owned = await raw.client.findFirst({ where: { id: clientId, organizationId: orgId }, select: { id: true } });
      if (!owned) return NextResponse.json({ success: false, error: "Unknown client" }, { status: 404 });
      // ±1 day of slack around the ET window; the pure summary cuts on the ET date.
      const gte = new Date(`${from}T00:00:00Z`); gte.setUTCDate(gte.getUTCDate() - 1);
      const lt = new Date(`${to}T00:00:00Z`); lt.setUTCDate(lt.getUTCDate() + 2);
      const deliveries = await raw.scheduledPost.findMany({
        where: { clientId, status: "POSTED", postedAt: { gte, lt } },
        select: { platform: true, postedAt: true, postUrl: true, externalPostId: true, text: true },
      });
      const collected = deliveries.length
        ? await raw.socialPost.findMany({
            where: { clientId, publishedAtUtc: { gte, lt: new Date(lt.getTime() + 2 * 86400000) } },
            select: { platform: true, externalPostId: true, postUrl: true, likeCount: true, commentCount: true, shareCount: true },
          })
        : [];
      return NextResponse.json(
        { success: true, data: summarizePublished(deliveries, collected.map((c) => ({ ...c, platform: String(c.platform) })), from, to) },
        { headers: { "Cache-Control": "private, max-age=60" } },
      );
    }

    return NextResponse.json(
      { success: false, error: "resource must be clients, summary, followers or published" },
      { status: 400 },
    );
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "promote feed failed" },
      { status: 500 },
    );
  }
}

/**
 * POST /api/report/promote?resource=recipients  (same key as GET)
 *
 * client.gershon.ai is the single place where each client's report recipients
 * are kept (Settings → "Targets & recipients"). It pushes them here so the
 * monthly company reports of Social and Social Tracking (shared database) go to
 * exactly the same people. Body: { recipients: [{ clientId, emails: string[] }] }.
 * Writes OrgSetting `report_email:<clientId>` (read by loadCompanyExtras) for
 * clients of the PRIMARY workspace only; unknown ids are skipped. An empty list
 * leaves the existing value untouched (never wipes a recipient by accident).
 */
export async function POST(req: NextRequest) {
  if (!keyOk(req)) {
    return NextResponse.json({ success: false, error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(req.url);
  if ((url.searchParams.get("resource") || "").toLowerCase() !== "recipients") {
    return NextResponse.json({ success: false, error: "resource must be recipients" }, { status: 400 });
  }
  try {
    const body = (await req.json().catch(() => ({}))) as { recipients?: Array<{ clientId?: string; emails?: unknown }> };
    const list = Array.isArray(body.recipients) ? body.recipients.slice(0, 200) : [];
    const orgId = await primaryOrgId();
    const ids = list.map((r) => String(r.clientId || "")).filter(Boolean);
    const owned = await raw.client.findMany({ where: { organizationId: orgId, id: { in: ids } }, select: { id: true, name: true } });
    const byId = new Map(owned.map((c) => [c.id, c.name]));
    const results: Array<{ clientId: string; name?: string; saved?: string[]; skipped?: string }> = [];
    for (const r of list) {
      const clientId = String(r.clientId || "");
      const emails = (Array.isArray(r.emails) ? r.emails : [])
        .map((e) => String(e).trim().toLowerCase())
        .filter((e) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e) && !/@(gershonconsulting\.(com|net)|gershon\.ai|gershoncrm\.com)$/.test(e));
      if (!byId.has(clientId)) { results.push({ clientId, skipped: "not a Gershon client" }); continue; }
      if (!emails.length) { results.push({ clientId, name: byId.get(clientId), skipped: "no client email" }); continue; }
      const value = [...new Set(emails)].join(", ");
      const key = `report_email:${clientId}`;
      await raw.orgSetting.upsert({
        where: { organizationId_key: { organizationId: orgId, key } },
        create: { organizationId: orgId, key, value },
        update: { value },
      });
      results.push({ clientId, name: byId.get(clientId), saved: value.split(", ") });
    }
    return NextResponse.json({ success: true, saved: results.filter((r) => r.saved).length, results });
  } catch (e) {
    return NextResponse.json(
      { success: false, error: e instanceof Error ? e.message : "recipients sync failed" },
      { status: 500 },
    );
  }
}
