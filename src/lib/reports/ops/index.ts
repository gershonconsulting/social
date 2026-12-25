/**
 * The three operations reports next to the daily Collection report.
 * One entry point to build, render and send each of them.
 */
import rawDb from "@/lib/db-raw";
import { primaryOrgId } from "../monthly/data";
import { linkAltaviaCompetitors } from "@/lib/workspaces/link-altavia-competitors";
import { buildPostingReport, renderPosting, postingSubject } from "./posting";
import { buildCompetitiveReport, renderCompetitive, competitiveSubject } from "./competitive";
import { pickWorkspaceCompany, pickWorkspaceCompanyRow } from "./competitive-subject";
import { clientWeeklyHtml, weeklyHighlights, type ClientWeekly } from "../weekly/client-email";
import { clientWeeklyFrom } from "../weekly/client-data";
import { lastReads } from "@/lib/matrix/last-read-db";
import { etDayKey } from "../et-days";
import { etDate } from "@/lib/promote/published";
import { addDays } from "../friday/once";
import { buildIntelligenceReport, renderIntelligence, intelligenceSubject, INTEL_TO } from "./intelligence";
import { deliver, SITE, WORKSPACE_FROM, type DeliveryResult, type OpsKind } from "./shell";
import { cardsEmailHtml, resultsEmailHtml } from "@/lib/actions/render";
import { buildResults } from "@/lib/actions/results";
import { workspaceLabel } from "../report-subject";
import { isClientReportDay } from "./weekly";
import { companyNameFor } from "@/lib/email/ga-subject";
import { isMutedUnit, mutedNames } from "@/lib/alerts/collection-stall-core";

// v4.65.0: "content" (Content Ready — approved posts waiting to publish) left
// with publishing; Publish's own daily inventory email covers it.
export const OPS_KINDS: OpsKind[] = ["posting", "competitive", "intelligence"];

/** Who each report goes to by default: everything to report@, Intelligence to sales@. */
export function defaultTo(kind: OpsKind): string | undefined {
  return kind === "intelligence" ? process.env.INTEL_REPORT_TO || INTEL_TO : undefined;
}

export type Built = { kind: OpsKind; dayKey: string; subject: string; html: string; data: unknown };

/** The workspace's name for the subject line (v4.68.0 — social.gershon.ai now has several users). */
async function workspaceName(orgId: string): Promise<string | undefined> {
  try {
    const o = await rawDb.organization.findUnique({ where: { id: orgId }, select: { name: true } });
    return o?.name?.trim() || undefined;
  } catch {
    return undefined;
  }
}

/** v4.91.0: the client contact named in the subject — the workspace's first active admin (e.g. "Amos Lee"). */
async function workspacePerson(orgId: string): Promise<string | undefined> {
  try {
    const u = await rawDb.user.findFirst({
      where: { organizationId: orgId, isActive: true, pendingApproval: false, role: "ADMIN" },
      orderBy: { createdAt: "asc" },
      select: { name: true },
    });
    return u?.name?.trim() || undefined;
  } catch {
    return undefined;
  }
}

/** v4.94.1: a client workspace's own company name (CLIENT part of the competitive subject). */
async function workspaceCompany(orgId: string, fallback: string): Promise<{ id: string | null; name: string }> {
  try {
    const [cs, st] = await Promise.all([
      rawDb.client.findMany({
        where: { organizationId: orgId, clientType: { not: "COMPETITION" } },
        orderBy: { createdAt: "asc" },
        select: { id: true, name: true, clientType: true, status: true, archivedAt: true },
      }),
      rawDb.orgSetting.findMany({ where: { organizationId: orgId, key: { startsWith: "competitors:" } }, select: { key: true } }),
    ]);
    const keys = st.map((x) => x.key);
    return { id: pickWorkspaceCompanyRow(cs, keys)?.id || null, name: pickWorkspaceCompany(cs, keys, fallback) };
  } catch {
    return { id: null, name: pickWorkspaceCompany([], [], fallback) };
  }
}

/** The client's own week next to its competitors'. Null when its pages were not read, so we never print a false zero. */
async function ownWeek(clientId: string | null, week: { from: string; to: string }, reads: Map<string, string>): Promise<ClientWeekly["own"]> {
  if (!clientId) return null;
  const rows = await rawDb.socialPost.findMany({
    where: { clientId, publishedDateLocal: { gte: addDays(week.from, -7), lte: week.to } },
    select: { publishedDateLocal: true, likeCount: true, commentCount: true, shareCount: true },
  });
  const now = rows.filter((p) => p.publishedDateLocal >= week.from);
  if (!now.length && (reads.get(clientId) || "") < week.from) return null;
  return { posts: now.length, postsPrev: rows.length - now.length, engagement: now.reduce((n, p) => n + p.likeCount + p.commentCount + p.shareCount, 0) };
}

export async function buildOps(kind: OpsKind, orgId?: string, opts: { refresh?: boolean; actionLinks?: boolean; reviewFor?: string } = {}): Promise<Built> {
  // v4.70.0 review: the public (no-session) preview must never carry signed Done/Dismiss links.
  const withLinks = opts.actionLinks !== false;
  const org = orgId || (await primaryOrgId());
  await linkAltaviaCompetitors();
  // Never drop the workspace from the subject: a failed name lookup used to
  // send "Social Intelligence Report — <date>" without "Gershon Consulting".
  const ws = workspaceLabel(await workspaceName(org));
  if (kind === "posting") {
    const r = await buildPostingReport(org);
    return { kind, dayKey: r.dayKey, subject: postingSubject(r, ws), html: renderPosting(r), data: r };
  }
  if (kind === "intelligence") {
    const r = await buildIntelligenceReport(org, opts);
    // v4.91.0 — Olivier 2026-12-01: no Draft it / Done / Dismiss buttons in report e-mails.
    void withLinks;
    return { kind, dayKey: r.dayKey, subject: intelligenceSubject(r, ws), html: renderIntelligence(r, { buttons: [] }), data: r };
  }
  // Competitive carries the week's suggested actions (same daily-cached Intelligence run),
  // as cards with one-click buttons (v4.70.0) and what happened with last week's.
  const intel = await buildIntelligenceReport(org, opts).catch(() => null);
  const r = intel?.competitive || (await buildCompetitiveReport(org));
  const isPrimary = intel?.isPrimary ?? org === (await primaryOrgId());
  if (!isPrimary) {
    // v4.99.0: a client workspace's weekly report has its own layout, written to be forwarded to the client.
    const own = await workspaceCompany(org, ws);
    const person = (await workspacePerson(org)) || (ws !== own.name ? ws : undefined);
    const week = { from: etDayKey(7), to: etDayKey(1) };
    const reads = await lastReads([...r.rows.map((c) => c.id), ...(own.id ? [own.id] : [])])
      .then((m) => new Map(Array.from(m, ([id, d]) => [id, etDate(d)])));
    const weekly = clientWeeklyFrom({ company: own.name, report: r, week, intel: intel?.intel || null, ai: !!intel?.source.ai, own: await ownWeek(own.id, week, reads).catch(() => null), reads });
    return {
      kind,
      dayKey: r.dayKey,
      subject: competitiveSubject(r, own.name, person, weeklyHighlights(weekly)),
      html: clientWeeklyHtml(weekly, opts.reviewFor ? { review: { to: opts.reviewFor } } : {}),
      data: r,
    };
  }
  // v4.91.0: no action buttons; a client workspace's e-mail links only to source posts.
  const cardsHtml = intel?.cards.length ? await cardsEmailHtml(org, intel.cards, 9, { buttons: false, sourceOnly: false }).catch(() => "") : "";
  const resultsHtml = await buildResults(org).then(resultsEmailHtml).catch(() => "");
  const html = renderCompetitive(r, {
    actions: intel?.intel.actions,
    cardsHtml: cardsHtml || undefined,
    resultsHtml: resultsHtml || undefined,
    ownName: intel?.ownName,
    isPrimary,
  });
  return { kind, dayKey: r.dayKey, subject: competitiveSubject(r, ws), html, data: r };
}

/**
 * v4.70.0 — every other workspace on social.gershon.ai that watches at least
 * one competitor or partner gets its own Competitive report (with its own
 * actions), sent to that workspace's admins. Posting and Intelligence stay
 * Gershon-only (they are about Gershon's campaign work and go to sales@).
 */
export async function competitiveWorkspaces(primaryId: string): Promise<Array<{ id: string; name: string; to: string[] }>> {
  const orgs = await rawDb.organization.findMany({ where: { isPrimary: false }, select: { id: true, name: true } });
  const out: Array<{ id: string; name: string; to: string[] }> = [];
  const ended = mutedNames(process.env.COLLECTION_STALL_MUTE);
  for (const o of orgs) {
    if (o.id === primaryId) continue;
    // v4.100.1: no weekly report for a client whose campaign has ended (same list as the stall alert and the pack).
    if (isMutedUnit({ client: companyNameFor(o.name), workspace: o.name }, ended)) continue;
    const [watched, admins] = await Promise.all([
      rawDb.client.count({ where: { organizationId: o.id, archivedAt: null, status: { not: "ARCHIVED" }, clientType: { in: ["COMPETITION", "PARTNER"] } } }),
      rawDb.user.findMany({ where: { organizationId: o.id, isActive: true, pendingApproval: false, role: "ADMIN" }, select: { email: true } }),
    ]);
    const to = admins.map((a) => a.email).filter((e) => /@/.test(e));
    if (watched > 0 && to.length) out.push({ id: o.id, name: o.name, to });
  }
  return out;
}

type SendResult = (DeliveryResult & { workspace?: string }) | { kind: OpsKind; sent: false; error: string; workspace?: string };

/** Build and send the given reports (all three by default). One failure never stops the others. */
export async function sendOps(opts: { kinds?: OpsKind[]; force?: boolean; to?: string; workspaces?: boolean; primary?: boolean } = {}): Promise<SendResult[]> {
  const org = await primaryOrgId();
  const out: SendResult[] = [];
  // v4.81.0: primary:false = Gershon's own three are already in the Daily brief; only client workspaces here.
  for (const kind of opts.primary === false ? [] : opts.kinds || OPS_KINDS) {
    try {
      const b = await buildOps(kind, org);
      out.push(await deliver(kind, b.dayKey, b.subject, b.html, { force: opts.force, to: opts.to, defaultTo: defaultTo(kind) }));
    } catch (e) {
      out.push({ kind, sent: false, error: e instanceof Error ? e.message : String(e) });
    }
  }
  // v4.80.0: client workspaces get their Competitive report WEEKLY (Mondays ET), not daily.
  // A forced send (manual re-run) still goes out any day.
  if (opts.workspaces !== false && (!opts.kinds || opts.kinds.includes("competitive")) && (opts.force || isClientReportDay())) {
    let list: Array<{ id: string; name: string; to: string[] }> = [];
    try {
      list = await competitiveWorkspaces(org);
    } catch (e) {
      out.push({ kind: "competitive", sent: false, error: `workspace list: ${e instanceof Error ? e.message : String(e)}` });
    }
    // Each workspace is built in its OWN request (one call back to this route per
    // workspace), so the morning cron never runs out of Worker subrequests as
    // workspaces are added — every report needs a dozen database reads + one AI call.
    const secret = process.env.CRON_SECRET || process.env.DIGEST_SECRET || "";
    for (const w of list) {
      try {
        const q = new URLSearchParams({ kind: "competitive", workspace: w.id });
        if (opts.force) q.set("force", "1");
        if (opts.to) q.set("to", opts.to);
        const r = await fetch(`${SITE}/api/report/ops?${q}`, { method: "POST", headers: { Authorization: `Bearer ${secret}` } });
        const j = (await r.json().catch(() => null)) as { data?: SendResult[] } | null;
        if (j?.data?.length) out.push(...j.data.map((x) => ({ ...x, workspace: w.name })));
        else out.push({ kind: "competitive", sent: false, error: `HTTP ${r.status}`, workspace: w.name });
      } catch (e) {
        out.push({ kind: "competitive", sent: false, error: e instanceof Error ? e.message : String(e), workspace: w.name });
      }
    }
  }
  return out;
}

export const CLIENT_REVIEW_TO = "report@gershonconsulting.com";
const CLIENT_HOLD_KEY = "client_reports_hold";

/** Client reports are held for review unless Setting client_reports_hold = "off". */
export async function clientReportsHeld(): Promise<boolean> {
  try {
    const row = await rawDb.setting.findUnique({ where: { key: CLIENT_HOLD_KEY } });
    return (row?.value || "").trim().toLowerCase() !== "off";
  } catch {
    return true; // fail safe: never mail a client when we cannot read the switch
  }
}

/** One workspace's own Competitive report (with its actions) → its admins. Called once per workspace by sendOps. */
export async function sendWorkspaceCompetitive(orgId: string, opts: { force?: boolean; to?: string } = {}): Promise<SendResult[]> {
  const primary = await primaryOrgId();
  const w = (await competitiveWorkspaces(primary)).find((x) => x.id === orgId);
  if (!w) return [{ kind: "competitive", sent: false, error: "workspace has no competitor/partner or no admin to send to" }];
  // v4.80.0: weekly — outside Monday (ET) only a forced send goes out.
  if (!opts.force && !isClientReportDay()) {
    return [{ kind: "competitive", subject: "", to: "", sent: false, skipped: "client reports are weekly (Mondays ET)" }];
  }
  // v4.77.0 — Olivier 2026-11-10: "Do not send the reports to clients yet, we need to
  // review them". While the hold is on (default), a client workspace's report goes to
  // report@ for review, never to the client's admins.
  const held = !opts.to && (await clientReportsHeld());
  // v4.91.0: subject stays clean (standard 2026-12-01); the review note goes at the top of the body.
  const b = await buildOps("competitive", w.id, held ? { reviewFor: w.to.join(", ") } : {});
  if (held) {
    return [await deliver("competitive", b.dayKey, b.subject, b.html, { force: opts.force, to: CLIENT_REVIEW_TO, sentKey: `competitive-review:${w.id}:${b.dayKey}`, from: WORKSPACE_FROM })];
  }
  return [await deliver("competitive", b.dayKey, b.subject, b.html, { force: opts.force, to: opts.to || w.to.join(","), sentKey: `competitive:${w.id}:${b.dayKey}`, from: WORKSPACE_FROM })];
}

export function isOpsKind(v: string | null): v is OpsKind {
  return !!v && (OPS_KINDS as string[]).includes(v);
}
