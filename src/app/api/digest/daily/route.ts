export const runtime = 'edge';
import { NextRequest, NextResponse } from "next/server";
import prisma from "@/lib/db";
import { ClientStatus, Platform } from "@prisma/client";
import { sendCampaignMonthlyReport } from "@/lib/campaigns/send";
import { sendPostingAlert, dueAlerts } from "@/lib/alerts/send";
import { sendDailyReport } from "@/lib/reports/daily-report-send";
import { bundlingOn } from "@/lib/reports/bundle/mode";
import { sendDailyBrief } from "@/lib/reports/bundle/daily-brief";
import { flushFridayPack } from "@/lib/reports/bundle/friday-pack";
import { resolveFrom, resolveDigestTo } from "@/lib/email/sender";
import { reportPlan } from "@/lib/reports/settings";
import { withAuditBcc } from "@/lib/mail-bcc";
import { sendResend } from "@/lib/resend-send";
import { primaryOrgId } from "@/lib/reports/monthly/data";
import { getSession } from "@/lib/auth";
import { collectionWindow, countCollected, DIGEST_TITLE, loadCollectedPosts, reportSubject, sourceFreshnessLine } from "@/lib/reports/collection-counts";
import { siteUrl } from "@/lib/site";
import { isWeekendReportDay } from "@/lib/reports/et-days";
import { readHeartbeat } from "@/lib/extension/heartbeat";
import { digestHeadline, groupReasons, topReasons, type Reason } from "@/lib/reports/digest-headline";

/**
 * GET  /api/digest/daily            — render the digest as JSON (preview).
 * POST /api/digest/daily            — render AND send via Resend.
 *
 * Daily digest content:
 *   - posts collected YESTERDAY (America/New_York day), grouped by company with
 *     per-platform breakdown. Counted with the ONE shared definition in
 *     lib/reports/collection-counts, the same as the "Social Collection Report",
 *     so the two e-mails agree (nightly 2026-11-07; was a rolling 24h window
 *     labelled with the send date).
 *   - compliance fresh-rate change vs the prior 24h
 *   - any sync errors in last 24h
 *   - coverage snapshot
 *
 * Auth (POST): Bearer CRON_SECRET or DIGEST_SECRET.
 * Auth (GET, v4.67.1): Bearer CRON_SECRET / DIGEST_SECRET, or a signed-in user
 *   of the primary (Gershon) workspace. Before v4.67.1 the preview answered
 *   anyone on the internet (middleware lists /api/digest/ as a machine path
 *   and leaves the check to the route; GET had none).
 * Recipients: report@gershonconsulting.com + aina.rama@gershonconsulting.com
 *             (override with DIGEST_TO, comma-separated). See lib/email/sender.
 * Sender:     GC Social <social@gershon.ai> — the only VERIFIED Resend
 *             domain; anything else 403s for non-owner recipients.
 * Provider:  Resend — needs RESEND_API_KEY in env.
 */

interface DigestData {
  generatedAt: string;
  window: { from: string; to: string; dayKey: string; dayShort: string };
  totals: { newPosts: number; clientsWithActivity: number };
  perCompany: Array<{ id: string; name: string; category: string; newPosts: number; platforms: Array<{ platform: string; newPosts: number }> }>;
  quietCompanies: number;
  topPosts: Array<{ clientName: string; platform: string; snippet: string; postUrl: string; engagement: number; publishedAt: string }>;
  recentSyncErrors: Array<{ clientName: string; platform: string; error: string; lastSyncAt: string | null }>;
  coverageSummary: { tier3: number; tier2: number; tier1: number; tier0: number; totalCells: number };
  /** v4.80.2: collection health — did the collector run, why not, when it last worked. */
  health: {
    heartbeat: { runs: number; attempted: number; upserted: number; failed: number } | null;
    failureReasons: Reason[];
    missingReasons: Reason[];
    lastSuccessDay: string | null;
  };
}

async function buildDigest(): Promise<DigestData> {
  const now = new Date();
  // Yesterday as an America/New_York day — the shared collection window.
  const win = collectionWindow(1, now);
  const { from, to } = win;

  // v4.65.2: scope EVERYTHING to Gershon's own workspace (the primary
  // organization). Before this, the digest read every workspace in the
  // database, so client workspaces (VALOS, Altavia, PhiTech, Enzymicals,
  // Flying Secoya…) leaked in: their own company showed up a second time as
  // "Internal" and THEIR competitors (Cytel, Phastar, VML…) showed up as
  // Gershon's "Competition".
  const orgId = await primaryOrgId();

  // 1. Posts collected (created) on that ET day — used for the top-posts list
  const recentPosts = await prisma.socialPost.findMany({
    where: { createdAt: { gte: from, lt: to }, client: { organizationId: orgId } },
    select: {
      id: true,
      clientId: true,
      platform: true,
      postUrl: true,
      postTextSnippet: true,
      publishedAtUtc: true,
      likeCount: true,
      commentCount: true,
      shareCount: true,
    },
    orderBy: { publishedAtUtc: "desc" },
    take: 500,
  });

  // 2. Active clients (for name lookup)
  const clients = await prisma.client.findMany({
    where: { status: ClientStatus.ACTIVE, organizationId: orgId },
    select: { id: true, name: true, slug: true, clientType: true },
  });
  const clientName = new Map<string, string>();
  for (const c of clients) clientName.set(c.id, c.name);
  const clientCategory = new Map<string, string>();
  for (const c of clients) clientCategory.set(c.id, c.clientType);

  // 3. Per-company counts + per-platform breakdown — shared definition
  //    (countCollected in lib/reports/collection-day), identical to the
  //    Collection Report and the Competitive report (v4.77.3).
  const count = countCollected(await loadCollectedPosts(orgId, from, to), win.dayKey);
  const shared = count.perCompany;
  const companyAgg = new Map<string, { newPosts: number; perPlatform: Map<string, number> }>();
  for (const c of shared) {
    const perPlatform = new Map<string, number>();
    if (c.linkedin) perPlatform.set("LINKEDIN", c.linkedin);
    if (c.twitter) perPlatform.set("TWITTER", c.twitter);
    const other = c.n - c.linkedin - c.twitter;
    if (other > 0) perPlatform.set("OTHER", other);
    companyAgg.set(c.id, { newPosts: c.n, perPlatform });
    if (!clientName.has(c.id)) clientName.set(c.id, c.name);
    if (!clientCategory.has(c.id)) clientCategory.set(c.id, c.category);
  }
  const CATEGORY_ORDER = ["CAMPAIGN", "CLIENT", "PARTNER", "PROSPECT", "INTERNAL", "COMPANY", "COMPETITION"];
  const catRank = (cat: string) => {
    const i = CATEGORY_ORDER.indexOf(cat);
    return i === -1 ? CATEGORY_ORDER.length : i;
  };
  const perCompany = Array.from(companyAgg.entries()).map(([cid, slot]) => ({
    id: cid,
    name: clientName.get(cid) ?? cid,
    category: clientCategory.get(cid) ?? "CLIENT",
    newPosts: slot.newPosts,
    platforms: Array.from(slot.perPlatform.entries())
      .map(([platform, n]) => ({ platform, newPosts: n }))
      .sort((a, b) => b.newPosts - a.newPosts),
  })).sort((a, b) =>
    catRank(a.category) - catRank(b.category) ||
    b.newPosts - a.newPosts ||
    a.name.localeCompare(b.name)
  );
  const quietCompanies = clients.filter((c) => !companyAgg.has(c.id)).length;

  // 4. Top 5 posts by engagement (likes + comments + shares)
  const topPosts = [...recentPosts]
    .map((p) => ({
      clientName: clientName.get(p.clientId) ?? p.clientId,
      platform: p.platform,
      snippet: (p.postTextSnippet ?? "").slice(0, 140),
      postUrl: p.postUrl ?? "",
      engagement: (p.likeCount ?? 0) + (p.commentCount ?? 0) + (p.shareCount ?? 0),
      publishedAt: p.publishedAtUtc?.toISOString() ?? "",
    }))
    .sort((a, b) => b.engagement - a.engagement)
    .slice(0, 5);

  // 5. Recent sync errors
  const errorConns = await prisma.platformConnection.findMany({
    // Current connection state, so this stays a rolling 24h look-back (not the ET day).
    where: { isEnabled: true, lastSyncError: { not: null }, lastSyncAt: { gte: new Date(now.getTime() - 24 * 60 * 60 * 1000) }, client: { organizationId: orgId } },
    select: { clientId: true, platform: true, lastSyncError: true, lastSyncAt: true },
    take: 30,
  });
  const recentSyncErrors = errorConns.map((c) => ({
    clientName: clientName.get(c.clientId) ?? c.clientId,
    platform: c.platform,
    error: (c.lastSyncError ?? "").slice(0, 200),
    lastSyncAt: c.lastSyncAt?.toISOString() ?? null,
  }));

  // 6. Coverage summary across the two platforms we collect
  const COVERAGE_PLATFORMS: Platform[] = [Platform.LINKEDIN, Platform.TWITTER];
  const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
  const [conns, anyPostKeys, recentKeys] = await Promise.all([
    prisma.platformConnection.findMany({
      where: {
        isEnabled: true,
        platform: { in: COVERAGE_PLATFORMS },
        client: { status: ClientStatus.ACTIVE, organizationId: orgId },
      },
      select: { clientId: true, platform: true, externalAccountUrl: true },
    }),
    prisma.socialPost.groupBy({
      by: ["clientId", "platform"],
      where: { client: { organizationId: orgId } },
      _count: { _all: true },
    }),
    prisma.socialPost.groupBy({
      by: ["clientId", "platform"],
      where: { publishedAtUtc: { gte: fourteenDaysAgo }, client: { organizationId: orgId } },
      _count: { _all: true },
    }),
  ]);
  const hasData = new Set(anyPostKeys.map((r) => `${r.clientId}:${r.platform}`));
  const hasRecent = new Set(recentKeys.filter((r) => (r._count._all ?? 0) > 0).map((r) => `${r.clientId}:${r.platform}`));
  const cov = { tier3: 0, tier2: 0, tier1: 0, tier0: 0, totalCells: 0 };
  for (const c of clients) {
    for (const plat of COVERAGE_PLATFORMS) {
      cov.totalCells++;
      const conn = conns.find((cc) => cc.clientId === c.id && cc.platform === plat);
      const k = `${c.id}:${plat}`;
      const hasLink = !!(conn?.externalAccountUrl);
      const dataPresent = hasData.has(k);
      const recentPresent = hasRecent.has(k);
      if (!hasLink) cov.tier0++;
      else if (!dataPresent) cov.tier1++;
      else if (!recentPresent) cov.tier2++;
      else cov.tier3++;
    }
  }

  // 7. Collection health (v4.80.2): heartbeat for the day, current failure
  //    reasons, why profiles are missing, and the last day anything was stored.
  const [hb, failConns, lastPost] = await Promise.all([
    readHeartbeat(),
    prisma.platformConnection.findMany({
      where: { isEnabled: true, lastSyncError: { not: null }, platform: { in: COVERAGE_PLATFORMS }, client: { status: ClientStatus.ACTIVE, organizationId: orgId } },
      select: { lastSyncError: true },
      take: 200,
    }),
    prisma.socialPost.findFirst({
      where: { createdAt: { lt: to }, client: { organizationId: orgId } },
      orderBy: { createdAt: "desc" },
      select: { createdAt: true },
    }),
  ]);
  const missingReasons: Reason[] = [];
  for (const plat of COVERAGE_PLATFORMS) {
    let n = 0;
    for (const c of clients) {
      const conn = conns.find((cc) => cc.clientId === c.id && cc.platform === plat);
      if (!conn?.externalAccountUrl) n++;
    }
    missingReasons.push({ reason: `no ${PLATFORM_LABELS[plat] ?? plat} link set`, n });
  }
  const lastSuccessDay = lastPost?.createdAt
    ? lastPost.createdAt.toLocaleDateString("en-US", { timeZone: "America/New_York", dateStyle: "long" })
    : null;

  return {
    generatedAt: now.toISOString(),
    health: {
      heartbeat: hb.days[win.dayKey] ?? null,
      failureReasons: groupReasons(failConns.map((c) => c.lastSyncError)),
      missingReasons: topReasons(missingReasons),
      lastSuccessDay,
    },
    window: { from: from.toISOString(), to: to.toISOString(), dayKey: win.dayKey, dayShort: win.dayShort },
    totals: { newPosts: count.day.posts, clientsWithActivity: count.day.companies },
    perCompany,
    quietCompanies,
    topPosts,
    recentSyncErrors,
    coverageSummary: cov,
  };
}

const PLATFORM_LABELS: Record<string, string> = {
  LINKEDIN: "LinkedIn",
  TWITTER: "X / Twitter",
};

const CATEGORY_LABELS: Record<string, string> = {
  CAMPAIGN: "Campaign",
  CLIENT: "Client",
  PARTNER: "Partner",
  PROSPECT: "Prospect",
  INTERNAL: "Internal",
  COMPANY: "Company",
  COMPETITION: "Competition",
};

function headlineOf(d: DigestData) {
  return digestHeadline({
    dayShort: d.window.dayShort,
    posts: d.totals.newPosts,
    companies: d.totals.clientsWithActivity,
    heartbeat: d.health.heartbeat,
    failureReasons: d.health.failureReasons,
  });
}

function esc(s: string) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function renderHealth(d: DigestData): string {
  const h = headlineOf(d);
  const cov = d.coverageSummary;
  const missing = d.health.missingReasons.filter((r) => r.n > 0).map((r) => `${r.n} ${esc(r.reason)}`).join(" · ");
  const fails = topReasons(d.health.failureReasons).map((r) => `<li>${r.n} × ${esc(r.reason)}</li>`).join("");
  const hb = d.health.heartbeat;
  const runs = hb ? `${hb.runs} run(s), ${hb.attempted} attempted, ${hb.upserted} stored, ${hb.failed} failed` : "no run recorded";
  return `
  <div style="padding:14px 24px;border-bottom:1px solid #e5e7eb;font-size:13px;line-height:1.55;color:#374151;">
    <div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#666;margin-bottom:6px;">Collection status</div>
    <div>Collector on ${esc(d.window.dayShort)}: ${esc(runs)}</div>
    <div>Last successful collection: <b>${esc(d.health.lastSuccessDay ?? "none on record")}</b></div>
    <div>Profiles missing: <b>${cov.tier0} of ${cov.totalCells}</b>${missing ? ` (${missing})` : ""}</div>
    ${fails ? `<div style="margin-top:6px;">Top collection errors now:</div><ul style="margin:4px 0 0 18px;padding:0;">${fails}</ul>` : ""}
    ${h.noCollection ? `<div style="margin-top:8px;"><a href="https://social.gershon.ai/extension" style="color:#FE1B04;font-weight:700;">Run a full sync →</a></div>` : ""}
  </div>`;
}

function renderHtml(d: DigestData): string {
  const h = headlineOf(d);
  const fmtDate = (iso: string) => {
    try { return new Date(iso).toLocaleString("en-US", { timeZone: "America/New_York", dateStyle: "medium", timeStyle: "short" }); }
    catch { return iso; }
  };
  const day = `${d.window.dayShort} (ET)`;

  let lastCategory = "";
  const companyRows = d.perCompany.map((c) => {
    const catTotal = d.perCompany.filter((x) => x.category === c.category).reduce((s, x) => s + x.newPosts, 0);
    const header = c.category !== lastCategory ? `
    <tr>
      <td colspan="3" style="padding:10px 12px 6px;background:${c.category === "CAMPAIGN" ? "#fff8f7" : "#f9fafb"};border-bottom:1px solid #e5e7eb;">
        <span style="font-size:12px;font-weight:800;text-transform:uppercase;letter-spacing:1px;color:${c.category === "CAMPAIGN" ? "#FE1B04" : "#374151"};">${CATEGORY_LABELS[c.category] ?? c.category}</span>
        <span style="font-size:11px;color:#9ca3af;margin-left:8px;">${catTotal} ${catTotal === 1 ? "post" : "posts"}</span>
      </td>
    </tr>` : "";
    lastCategory = c.category;
    return `${header}
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;font-weight:600;">
        <a href="https://social.gershon.ai/clients/${c.id}" style="color:#12211d;text-decoration:none;">${c.name}</a>
      </td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;text-align:right;font-weight:700;font-size:18px;">${c.newPosts}</td>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;font-size:13px;color:#555;">
        ${c.platforms.map((p) => `${PLATFORM_LABELS[p.platform] ?? p.platform} (${p.newPosts})`).join(" · ")}
      </td>
    </tr>`;
  }).join("");

  const topPostRows = d.topPosts.map((p) => `
    <tr>
      <td style="padding:8px 12px;border-bottom:1px solid #eee;vertical-align:top;">
        <div style="font-weight:600;font-size:13px;">${p.clientName} <span style="color:#999;font-weight:400;">· ${PLATFORM_LABELS[p.platform] ?? p.platform}</span></div>
        <div style="font-size:13px;color:#444;margin-top:4px;">${p.snippet.replace(/</g, "&lt;")}</div>
        <div style="font-size:11px;color:#999;margin-top:6px;">${fmtDate(p.publishedAt)} · ${p.engagement} engagements · <a href="${p.postUrl}" style="color:#1f6f5c;">View</a></div>
      </td>
    </tr>
  `).join("");

  const errorRows = d.recentSyncErrors.length === 0
    ? `<tr><td style="padding:12px;color:#999;font-style:italic;">No sync errors in the last 24h.</td></tr>`
    : d.recentSyncErrors.map((e) => `
      <tr>
        <td style="padding:8px 12px;border-bottom:1px solid #fde2e2;vertical-align:top;background:#fef9f9;">
          <div style="font-weight:600;font-size:13px;">${e.clientName} <span style="color:#b91c1c;font-weight:400;">· ${PLATFORM_LABELS[e.platform] ?? e.platform}</span></div>
          <div style="font-size:12px;color:#7f1d1d;margin-top:3px;">${e.error.replace(/</g, "&lt;")}</div>
        </td>
      </tr>
    `).join("");

  return `
<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head><body style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;margin:0;padding:0;background:#ffffff;color:#12211d;">
<div style="max-width:680px;margin:0 auto;background:#ffffff;">
  <div style="height:4px;background:#FE1B04;line-height:4px;font-size:0;">&nbsp;</div>
  <div style="padding:20px 24px 16px;border-bottom:1px solid #e5e7eb;">
    <div style="font-size:11px;text-transform:uppercase;letter-spacing:1.5px;color:#FE1B04;font-weight:700;">GC Social · daily digest</div>
    <div style="font-size:22px;font-weight:700;margin-top:4px;color:#12211d;">Daily digest — ${day}</div>
  </div>
  ${h.noCollection ? `
  <div style="padding:20px 24px;background:#fff5f5;border-bottom:1px solid #f3caca;border-left:4px solid #FE1B04;">
    <div style="font-size:20px;font-weight:900;color:#12211d;line-height:1.25;">⚠ No collection on ${esc(d.window.dayShort)} — 0 posts</div>
    <div style="font-size:13px;color:#7f1d1d;margin-top:6px;">${esc(h.reason.charAt(0).toUpperCase() + h.reason.slice(1))}. This is not a quiet day: nothing was captured.</div>
  </div>` : `
  <div style="padding:20px 24px;background:#fff5f5;border-bottom:1px solid #f3caca;">
    <div style="font-size:32px;font-weight:800;color:#FE1B04;line-height:1;">${d.totals.newPosts}</div>
    <div style="font-size:13px;color:#666;margin-top:4px;">posts collected on ${d.window.dayShort} (America/New_York day) across ${d.totals.clientsWithActivity} ${d.totals.clientsWithActivity === 1 ? "company" : "companies"}</div>
  </div>`}
  ${renderHealth(d)}
  <div style="padding:18px 24px;">
    <div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#666;margin-bottom:10px;">Per company</div>
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <thead><tr style="background:#f3f4f6;"><th style="text-align:left;padding:8px 12px;">Company</th><th style="text-align:right;padding:8px 12px;">New posts</th><th style="text-align:left;padding:8px 12px;">Platforms</th></tr></thead>
      <tbody>${companyRows || `<tr><td colspan="3" style="padding:12px;color:#999;font-style:italic;">No new posts in this window.</td></tr>`}</tbody>
    </table>
    ${d.quietCompanies > 0 ? `<div style="font-size:12px;color:#999;margin-top:8px;">${d.quietCompanies} active ${d.quietCompanies === 1 ? "company" : "companies"} had no new posts in this window.</div>` : ""}
  </div>
  <div style="padding:18px 24px;">
    <div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#666;margin-bottom:10px;">Top posts by engagement</div>
    <table style="width:100%;border-collapse:collapse;">
      ${topPostRows || `<tr><td style="padding:12px;color:#999;font-style:italic;">Nothing to highlight today.</td></tr>`}
    </table>
  </div>
  <div style="padding:18px 24px;">
    <div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#666;margin-bottom:10px;">Sync errors (last 24h)</div>
    <table style="width:100%;border-collapse:collapse;">
      ${errorRows}
    </table>
  </div>
  <div style="padding:18px 24px;">
    <div style="font-size:13px;font-weight:700;text-transform:uppercase;letter-spacing:1px;color:#666;margin-bottom:10px;">Coverage snapshot</div>
    <div style="font-size:13px;color:#444;margin-bottom:10px;">${d.coverageSummary.totalCells / 2} companies × 2 networks (LinkedIn, X) = ${d.coverageSummary.totalCells} profiles: ${d.coverageSummary.tier3} up to date, ${d.coverageSummary.tier2} stale, ${d.coverageSummary.tier1} link only, ${d.coverageSummary.tier0} missing</div>
    <table style="width:100%;border-collapse:collapse;font-size:14px;">
      <tr>
        <td style="padding:8px 12px;background:#d1fae5;color:#065f46;font-weight:700;text-align:center;width:25%;">${d.coverageSummary.tier3}<br><span style="font-size:11px;font-weight:500;">✓✓✓ Up to date</span></td>
        <td style="padding:8px 12px;background:#fef3c7;color:#92400e;font-weight:700;text-align:center;width:25%;">${d.coverageSummary.tier2}<br><span style="font-size:11px;font-weight:500;">✓✓ Stale</span></td>
        <td style="padding:8px 12px;background:#fee2e2;color:#991b1b;font-weight:700;text-align:center;width:25%;">${d.coverageSummary.tier1}<br><span style="font-size:11px;font-weight:500;">✓ Link only</span></td>
        <td style="padding:8px 12px;background:#f3f4f6;color:#6b7280;font-weight:700;text-align:center;width:25%;">${d.coverageSummary.tier0}<br><span style="font-size:11px;font-weight:500;">Missing</span></td>
      </tr>
    </table>
    <div style="margin-top:12px;text-align:center;">
      <a href="https://social.gershon.ai/networks" style="display:inline-block;padding:10px 18px;background:#FE1B04;color:#ffffff;font-weight:600;font-size:13px;text-decoration:none;border-radius:8px;">Open Networks page →</a>
    </div>
  </div>
  <div style="padding:14px 24px;border-top:1px solid #e5e7eb;font-size:11px;line-height:1.5;color:#6b7280;">
    ${sourceFreshnessLine({ site: siteUrl(), dayKey: d.window.dayKey, generatedAt: d.generatedAt, extra: `v${(process.env.NEXT_PUBLIC_APP_VERSION || "dev").slice(0, 7)}` }).replace(/</g, "&lt;")}
  </div>
</div>
</body></html>
  `;
}

async function sendViaResend(html: string, subject: string): Promise<{ ok: boolean; status?: number; error?: string; skipped?: string }> {
  // Settings → Reports (v4.71.0): who gets the digest and on which days.
  const plan = await reportPlan("digest", resolveDigestTo());
  if (!plan.due) return { ok: false, skipped: plan.skipReason || "not a send day" };
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return { ok: false, error: "RESEND_API_KEY not set in environment" };
  const to = plan.to;
  const from = resolveFrom();
  try {
    // v4.78.6: retries 429/5xx/network 3x with one Idempotency-Key (lib/resend-send.ts).
    const r = await sendResend(apiKey, withAuditBcc({ from, to, subject, html }), { label: "digest" });
    if (!r.ok) {
      return { ok: false, status: r.status, error: (r.error || "").slice(0, 400) };
    }
    return { ok: true, status: r.status };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

function secretOk(req: NextRequest) {
  const secret = process.env.CRON_SECRET || process.env.DIGEST_SECRET;
  return !!secret && (req.headers.get("authorization") || "") === `Bearer ${secret}`;
}
async function primaryUserOk() {
  const s = await getSession();
  if (!s?.user?.id) return false;
  return s.user.organizationId === (await primaryOrgId());
}

export async function GET(req: NextRequest) {
  if (!secretOk(req) && !(await primaryUserOk())) {
    return NextResponse.json({ success: false, error: "Not signed in" }, { status: 401 });
  }
  try {
    const d = await buildDigest();
    const html = renderHtml(d);
    const url = new URL("https://example.com");
    // Allow ?format=html for preview in a browser
    return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    void url;
  } catch (e) {
    const msg = e instanceof Error ? e.message : "digest build failed";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}

export async function POST(req: NextRequest) {
  // Auth: Bearer CRON_SECRET or DIGEST_SECRET
  const auth = req.headers.get("authorization") || "";
  const secret = process.env.CRON_SECRET || process.env.DIGEST_SECRET;
  if (secret && auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const d = await buildDigest();
    const html = renderHtml(d);
    // One subject format with the Collection Report: "<Title> — <Workspace> — <ET day> — N posts from M companies".
    // v4.80.2: a no-collection day says so first (digestHeadline); normal days unchanged.
    const subject = headlineOf(d).subject(reportSubject(DIGEST_TITLE, undefined, d.window.dayShort));
    // v4.82.0: the digest is a section of the Daily brief — no separate email unless bundling is off.
    const bundled = new URL(req.url).searchParams.get("separate") !== "1" && (await bundlingOn());
    // Olivier 2026-12-07: no daily digest for a Saturday or Sunday (ET). The 1st-of-month
    // campaign piggyback below still runs.
    const weekend = isWeekendReportDay(1) && new URL(req.url).searchParams.get("weekend") !== "1";
    const send = weekend ? { ok: false, skipped: "weekend" } as Awaited<ReturnType<typeof sendViaResend>>
      : bundled ? { ok: false, skipped: "included in the Daily brief" } as Awaited<ReturnType<typeof sendViaResend>> : await sendViaResend(html, subject);

    // Month-end campaign report piggyback.
    //
    // The deploy PAT has no GitHub `workflow` scope, so a dedicated monthly
    // workflow file can't be pushed from a session (the health-check feature
    // is still waiting on exactly that manual step). This workflow already
    // runs every morning, so on the 1st we also fire the campaign monthly
    // report for the month that just closed. sendCampaignMonthlyReport is
    // idempotent — it records the month in settings.campaign_report_sent and
    // no-ops on every later call — so a retry, a manual dispatch, or a second
    // run on the same day cannot double-send.
    //
    // Wrapped so a failure here can never fail the daily digest: the digest
    // has already gone out by this point and the HTTP status must keep
    // reflecting the digest, not this.
    let campaignReport: unknown = null;
    try {
      const dayOfMonth = new Date().getUTCDate();
      const forced = new URL(req.url).searchParams.get("campaignReport") === "1";
      if (dayOfMonth === 1 || forced) {
        campaignReport = await sendCampaignMonthlyReport({});
      }
    } catch (e) {
      campaignReport = { error: e instanceof Error ? e.message : String(e) };
    }

    // Posting-alert fallback.
    //
    // The alert has its own workflow (posting-alert.yml, Fri 21:00 UTC and the
    // 1st) but that file has to be added by hand — the deploy PAT has no
    // GitHub `workflow` scope. Until it is installed, this daily run catches
    // the same two moments: the weekend digest sends the week alert, the 1st
    // sends the month alert. sendPostingAlert is idempotent on the period key,
    // so once the dedicated workflow exists this path simply no-ops.
    //
    // Wrapped so a failure can never fail the daily digest.
    let postingAlert: unknown = null;
    try {
      const forcedAlert = new URL(req.url).searchParams.get("postingAlert");
      const kinds = forcedAlert === "week" || forcedAlert === "month" ? [forcedAlert] : dueAlerts();
      if (kinds.length > 0) {
        const out = [];
        for (const kind of kinds) out.push(await sendPostingAlert({ kind: kind as "week" | "month" }));
        postingAlert = out.map((r) => ({ kind: r.kind, periodKey: r.periodKey, sent: r.sent, skipped: r.skipped }));
      }
    } catch (e) {
      postingAlert = { error: e instanceof Error ? e.message : String(e) };
    }

    // Daily progress-report fallback.
    //
    // The report has its own workflow (daily-report.yml, 12:00 UTC) but that
    // file has to be installed by hand — the deploy PAT has no GitHub
    // `workflow` scope. Until it exists, this run sends it an hour later
    // instead of not at all. sendDailyReport is idempotent on the ET day it
    // reports, so once the dedicated workflow is installed this path finds the
    // day already sent and no-ops.
    //
    // Wrapped so a failure here can never fail the digest, which has already
    // gone out by this point.
    let dailyReport: unknown = null;
    try {
      const forcedReport = new URL(req.url).searchParams.get("dailyReport") === "1";
      if (bundled) {
        // Fallback for the Daily brief: idempotent per ET day, so it no-ops after the 08:00 run.
        const b = await sendDailyBrief({ force: forcedReport });
        dailyReport = { day: b.day, brief: true, sent: b.sent, skipped: b.skipped, to: b.to, error: b.error };
      } else {
        const r = await sendDailyReport({ force: forcedReport });
        dailyReport = { day: r.dayKey, sent: r.sent, skipped: r.skipped, to: r.to, error: r.error };
      }
    } catch (e) {
      dailyReport = { error: e instanceof Error ? e.message : String(e) };
    }

    // v4.82.0: safety net — a Friday client pack still unsent after its Friday goes out now.
    let fridayPack: unknown = null;
    if (bundled) {
      try {
        fridayPack = await flushFridayPack({ onlyIfLate: true });
      } catch (e) {
        fridayPack = { error: e instanceof Error ? e.message : String(e) };
      }
    }

    return NextResponse.json({
      success: send.ok || !!send.skipped,
      data: {
        digest: { totals: d.totals, headline: headlineOf(d).headline, lastSuccessDay: d.health.lastSuccessDay, perCompany: d.perCompany.map((c) => ({ name: c.name, newPosts: c.newPosts })) },
        send,
        campaignReport,
        postingAlert,
        dailyReport,
        fridayPack,
      },
    }, { status: send.ok || send.skipped ? 200 : 502 });
  } catch (e) {
    const msg = e instanceof Error ? e.message : "digest send failed";
    return NextResponse.json({ success: false, error: msg }, { status: 500 });
  }
}
