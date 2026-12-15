/**
 * v4.95.0 — per-client "data collection stopped" alert (database + send).
 * Pure rules: ./collection-stall-core.ts. Route: /api/cron/collection-stall.
 *
 * Sends ONE internal email per stalled client per New York day to
 * report@gershonconsulting.com (env COLLECTION_STALL_TO overrides; internal
 * addresses only — a non-gershonconsulting.com address is dropped).
 * Never emails a client. Weekend days (New York) send nothing.
 */
import prisma from "@/lib/db-raw";
import { ClientStatus, Platform, SyncJobType, SyncStatus } from "@prisma/client";
import { queueStatus } from "@/lib/remote-collect";
import { parseHeartbeat } from "@/lib/extension/heartbeat-core";
import { HEARTBEAT_KEY } from "@/lib/extension/heartbeat";
import { getCompetitorIds } from "@/lib/competitors/store";
import { normName } from "@/lib/workspaces/competitor-transfer-core";
import { gaSubject } from "@/lib/email/ga-subject";
import { resolveFrom } from "@/lib/email/sender";
import { withAuditBcc } from "@/lib/mail-bcc";
import { sendResend } from "@/lib/resend-send";
import { siteUrl } from "@/lib/site";
import { etDayKey, isWeekendDayKey } from "@/lib/reports/et-days";
import {
  DEFAULT_STALL_HOURS,
  alreadyAlerted,
  isMutedUnit,
  judgeUnit,
  mutedNames,
  shortDate,
  stallSubjectParts,
  type StallCompany,
  type StallUnit,
  type StallVerdict,
} from "./collection-stall-core";

export const MIRROR_SYNC_KEY = "mirror_sync_last";
const SENT_KEY = "collection_stall_alerts";
// v4.96.1: report@ like every other internal report (was tools@ by mistake).
const DEFAULT_TO = "report@gershonconsulting.com";
const COLLECTED: Platform[] = [Platform.LINKEDIN, Platform.TWITTER];
const STUCK_QUEUED_MS = 2 * 3_600_000;

function recipients(): string[] {
  const raw = (process.env.COLLECTION_STALL_TO || DEFAULT_TO).split(",").map((s) => s.trim().toLowerCase());
  const internal = raw.filter((a) => /@gershonconsulting\.com$/.test(a));
  return internal.length ? internal : [DEFAULT_TO];
}

export function stallHours(): number {
  const n = parseInt(process.env.COLLECTION_STALL_HOURS || "", 10);
  return Number.isFinite(n) && n > 0 ? n : DEFAULT_STALL_HOURS;
}

export async function readMirrorSyncAt(): Promise<string | null> {
  try {
    const row = await prisma.setting.findUnique({ where: { key: MIRROR_SYNC_KEY } });
    if (!row?.value) return null;
    const v = JSON.parse(row.value) as { at?: string };
    return typeof v.at === "string" ? v.at : null;
  } catch {
    return null;
  }
}

export async function recordMirrorSync(result: { mirrors: number; postsCopied: number; errors: string[] }): Promise<void> {
  try {
    const value = JSON.stringify({ at: new Date().toISOString(), mirrors: result.mirrors, postsCopied: result.postsCopied, errors: result.errors.length });
    await prisma.setting.upsert({ where: { key: MIRROR_SYNC_KEY }, update: { value }, create: { key: MIRROR_SYNC_KEY, value } });
  } catch {
    /* best-effort */
  }
}

/** Build every client unit with the facts the pure rules need. Read-only. */
export async function buildUnits(): Promise<{ units: StallUnit[]; gershonLastReadAt: string | null }> {
  const orgs = await prisma.organization.findMany({ select: { id: true, name: true, isPrimary: true } });

  const clients = await prisma.client.findMany({
    where: {
      status: ClientStatus.ACTIVE,
      archivedAt: null,
      platformConnections: { some: { platform: { in: COLLECTED }, isEnabled: true, externalAccountUrl: { not: null } } },
    },
    select: {
      id: true, name: true, clientType: true, organizationId: true,
      platformConnections: { where: { platform: { in: COLLECTED }, isEnabled: true }, select: { lastSyncError: true } },
    },
  });

  const links = await prisma.orgSetting.findMany({ where: { key: { startsWith: "mirror:" } }, select: { key: true, value: true } });
  const sourceOf = new Map(links.map((l) => [l.key.slice("mirror:".length), l.value]));

  const reads = await prisma.syncJob.groupBy({
    by: ["clientId"],
    where: { jobType: SyncJobType.POST_SYNC, clientId: { not: null }, status: { not: SyncStatus.FAILED }, itemsProcessed: { gt: 0 } },
    _max: { startedAt: true },
  });
  const lastRead = new Map(reads.map((r) => [r.clientId as string, r._max.startedAt ? r._max.startedAt.toISOString() : null]));

  const primary = orgs.find((o) => o.isPrimary) ?? null;
  let gershonLastReadAt: string | null = null;
  if (primary) {
    const g = await prisma.syncJob.findFirst({
      where: { jobType: SyncJobType.POST_SYNC, status: { not: SyncStatus.FAILED }, itemsProcessed: { gt: 0 }, organizationId: primary.id },
      orderBy: { startedAt: "desc" },
      select: { startedAt: true },
    });
    gershonLastReadAt = g?.startedAt ? g.startedAt.toISOString() : null;
  }

  const toCompany = (c: (typeof clients)[number]): StallCompany => {
    const src = sourceOf.get(c.id);
    const own = lastRead.get(c.id) ?? null;
    const viaSource = src ? lastRead.get(src) ?? null : null;
    const best = [own, viaSource].filter(Boolean).sort().pop() ?? null;
    return {
      id: c.id,
      name: c.name,
      clientType: String(c.clientType),
      lastReadAt: best,
      mirrored: !!src,
      lastError: c.platformConnections.find((p) => p.lastSyncError)?.lastSyncError ?? null,
    };
  };

  const collectorFacts = async (orgId: string): Promise<StallUnit["collector"]> => {
    const now = Date.now();
    let agents: StallUnit["collector"]["agents"] = [];
    let stuckJob: StallUnit["collector"]["stuckJob"] = null;
    let lastJobErrors: string[] = [];
    try {
      const q = await queueStatus(orgId);
      agents = q.agents.map((a) => ({ label: a.label, version: a.version, lastSeenAt: a.lastSeenAt }));
      const j = q.jobs.find((x) => x.status === "queued" && now - Date.parse(x.requestedAt) > STUCK_QUEUED_MS);
      if (j) stuckJob = { requestedAt: j.requestedAt, status: j.status, claimedAt: j.claimedAt };
      // q.jobs is newest first.
      lastJobErrors = q.jobs.find((x) => x.status === "done" || x.status === "failed")?.result?.errors ?? [];
    } catch {
      /* no queue yet */
    }
    let heartbeatLastAt: string | null = null;
    try {
      const row = await prisma.orgSetting.findUnique({ where: { organizationId_key: { organizationId: orgId, key: HEARTBEAT_KEY } } });
      heartbeatLastAt = parseHeartbeat(row?.value).lastAt || null;
    } catch {
      /* none */
    }
    return { agents, heartbeatLastAt, stuckJob, lastJobErrors };
  };

  const units: StallUnit[] = [];
  const covered = new Set<string>();

  // 1. Client workspaces (every workspace but Gershon's).
  for (const org of orgs.filter((o) => !o.isPrimary)) {
    const mine = clients.filter((c) => c.organizationId === org.id);
    if (!mine.length) continue;
    const internal = mine.find((c) => String(c.clientType) === "INTERNAL");
    const name = internal?.name || org.name;
    covered.add(normName(name));
    covered.add(normName(org.name));
    units.push({
      key: `org:${org.id}`,
      client: name,
      workspace: org.name,
      workspaceId: org.id,
      isPrimary: false,
      companies: mine.map(toCompany),
      collector: await collectorFacts(org.id),
    });
  }

  // 2. Gershon workspace: Gershon itself + each CAMPAIGN/INTERNAL client with no workspace of its own.
  if (primary) {
    const mine = clients.filter((c) => c.organizationId === primary.id);
    const byId = new Map(mine.map((c) => [c.id, c]));
    const collector = await collectorFacts(primary.id);
    for (const c of mine.filter((x) => ["INTERNAL", "CAMPAIGN"].includes(String(x.clientType)))) {
      const n = normName(c.name);
      if ([...covered].some((k) => k && (k === n || k.startsWith(n + " ") || n.startsWith(k + " ")))) continue;
      const watch = (await getCompetitorIds(primary.id, c.id)).map((id) => byId.get(id)).filter((x): x is (typeof mine)[number] => !!x);
      units.push({
        key: `co:${c.id}`,
        client: c.name,
        workspace: primary.name,
        workspaceId: primary.id,
        isPrimary: true,
        companies: [c, ...watch].map(toCompany),
        collector,
      });
    }
  }

  return { units, gershonLastReadAt };
}

export async function evaluate(now = Date.now()): Promise<{ hours: number; mirrorSyncAt: string | null; gershonLastReadAt: string | null; verdicts: StallVerdict[] }> {
  const hours = stallHours();
  const [{ units, gershonLastReadAt }, mirrorSyncAt] = await Promise.all([buildUnits(), readMirrorSyncAt()]);
  const verdicts = units.map((u) => judgeUnit(u, { now, hours, mirrorSyncAt, gershonLastReadAt }));
  return { hours, mirrorSyncAt, gershonLastReadAt, verdicts };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch] as string);

export function stallEmailHtml(v: StallVerdict, hours: number): string {
  const rows = v.staleCompanies
    .slice(0, 40)
    .map((c) => `<tr><td style="padding:4px 8px">${esc(c.name)}${c.mirrored ? " <span style=\"color:#888\">(mirrored)</span>" : ""}</td><td style="padding:4px 8px">${esc(shortDate(c.lastReadAt))}</td><td style="padding:4px 8px;color:#a00">${esc((c.lastError || "").slice(0, 120))}</td></tr>`)
    .join("");
  return `<div style="font-family:Arial,sans-serif;font-size:14px;color:#222">
<h2 style="color:#b00020">⚠ Data collection stopped — ${esc(v.client)}</h2>
<p>Internal alert. Nothing was read for this client for more than ${hours} weekday hours.</p>
<p><b>Most likely cause:</b> ${esc(v.reason)}<br>
<b>Last read (client's own page):</b> ${esc(shortDate(v.ownLastReadAt))}<br>
<b>Last read (any of its companies):</b> ${esc(shortDate(v.lastReadAt))}<br>
<b>Workspace:</b> ${esc(v.workspace)} · ${v.staleCompanies.length} of ${v.totalCompanies} companies not read</p>
<table style="border-collapse:collapse;font-size:13px"><tr style="background:#f3f3f3"><th style="padding:4px 8px;text-align:left">Company</th><th style="padding:4px 8px;text-align:left">Last read</th><th style="padding:4px 8px;text-align:left">Last error</th></tr>${rows}</table>
<p><a href="${siteUrl()}/collected">Open Collected in Social</a> · <a href="${siteUrl()}/extension">Collector page</a></p>
<p style="color:#888;font-size:12px">One email per client per day · weekends not counted · Social collection-stall alert v4.97.1</p></div>`;
}

async function readSent(): Promise<Record<string, string>> {
  try {
    const row = await prisma.setting.findUnique({ where: { key: SENT_KEY } });
    const v = row?.value ? JSON.parse(row.value) : {};
    return v && typeof v === "object" ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

async function writeSent(sent: Record<string, string>): Promise<void> {
  const value = JSON.stringify(sent);
  await prisma.setting.upsert({ where: { key: SENT_KEY }, update: { value }, create: { key: SENT_KEY, value } });
}

export type StallRun = {
  dayKey: string;
  weekend: boolean;
  hours: number;
  mirrorSyncAt: string | null;
  stalled: Array<{ client: string; subject: string; sent: boolean; skipped?: string; error?: string }>;
  healthy: number;
  /** v4.97.1: ended clients (campaign stopped) — never alerted. */
  muted: string[];
};

export async function runStallAlerts(opts: { send: boolean }): Promise<StallRun> {
  const dayKey = etDayKey(0);
  const weekend = isWeekendDayKey(dayKey);
  const ev = await evaluate();
  const out: StallRun = { dayKey, weekend, hours: ev.hours, mirrorSyncAt: ev.mirrorSyncAt, stalled: [], healthy: 0, muted: [] };
  const sent = await readSent();
  const apiKey = process.env.RESEND_API_KEY;
  let dirty = false;

  const muted = mutedNames(process.env.COLLECTION_STALL_MUTE);

  for (const v of ev.verdicts) {
    if (isMutedUnit(v, muted)) {
      out.muted.push(v.client);
      continue;
    }
    if (!v.stalled) {
      out.healthy++;
      continue;
    }
    const p = stallSubjectParts(v);
    const subject = gaSubject("Social", p.client, p.what, p.elements);
    const row: StallRun["stalled"][number] = { client: v.client, subject, sent: false };
    out.stalled.push(row);
    if (!opts.send) { row.skipped = "preview"; continue; }
    if (weekend) { row.skipped = "weekend"; continue; }
    if (alreadyAlerted(sent, v.key, dayKey)) { row.skipped = "already alerted today"; continue; }
    if (!apiKey) { row.skipped = "RESEND_API_KEY not set"; continue; }
    const r = await sendResend(
      apiKey,
      withAuditBcc({ from: resolveFrom(), to: recipients(), subject, html: stallEmailHtml(v, ev.hours) }),
      { label: "collection-stall", idempotencyKey: `collection-stall:${v.key}:${dayKey}` },
    );
    if (r.ok) {
      row.sent = true;
      sent[v.key] = dayKey;
      dirty = true;
    } else {
      row.error = (r.error || `HTTP ${r.status}`).slice(0, 200);
    }
  }
  if (dirty) await writeSent(sent);
  return out;
}
