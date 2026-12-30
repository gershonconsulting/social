/**
 * v4.95.0 — per-client "data collection stopped" alert (pure part, unit-tested).
 *
 * Olivier, 2026-12-08: "On Social, for PhiTech Bio, Amphasys, Meteor Biotech,
 * Gershon Consulting, Urban Factory, MAbSilico, Valos and Altavia, identify
 * what is blocking data collection … and put in place an immediate alert
 * system when data is not collected."
 *
 * Why the old health-check never fired: it watched ONE platform-wide signal
 * (newest SocialPost anywhere). One company read anywhere = "healthy", so a
 * client workspace could go weeks without data and nobody was told.
 *
 * Here every client is judged on its own companies:
 *   unit = a client workspace (named by its INTERNAL company), or a CAMPAIGN /
 *          INTERNAL company of the Gershon workspace (plus its Competitor Watch)
 *          that has no workspace of its own.
 *   read = a non-FAILED POST_SYNC SyncJob that saw at least one post (v4.96.2) for the company (or, for a mirrored
 *          company, for its Gershon source) — "our collector read it".
 *   a mirrored company only reaches the client once mirror-sync has copied it,
 *   so its effective read is capped at the last mirror-sync run.
 * Stalled = the unit's own (INTERNAL/CAMPAIGN) company, or every company of the
 * unit, has gone STALL_HOURS weekday hours without a read. Saturday and Sunday
 * (New York) hours are not counted, so Monday morning does not cry wolf.
 */

export const DEFAULT_STALL_HOURS = 24;

/**
 * v4.96.2: a run only counts as a read when the collector actually saw posts.
 * A page that loads but shows none ("no posts found on the page") used to count,
 * so Amphasys could go two weeks with nothing collected and never look stalled.
 * The database queries in collection-stall.ts apply the same rule (itemsProcessed > 0).
 */
export function isRealRead(job: { status: string; itemsProcessed: number }): boolean {
  return job.status !== "FAILED" && job.itemsProcessed > 0;
}
const HOUR = 3_600_000;

/** New York offset for a UTC instant (same DST rule as reports/et-days). */
function etWeekday(ms: number): number {
  const d = new Date(ms);
  const y = d.getUTCFullYear();
  // 2nd Sunday of March 07:00 UTC → 1st Sunday of November 06:00 UTC is EDT (-4).
  const mar1 = Date.UTC(y, 2, 1);
  const dstStart = mar1 + ((7 - new Date(mar1).getUTCDay()) % 7 + 7) * 86_400_000 + 7 * HOUR;
  const nov1 = Date.UTC(y, 10, 1);
  const dstEnd = nov1 + ((7 - new Date(nov1).getUTCDay()) % 7) * 86_400_000 + 6 * HOUR;
  const offset = ms >= dstStart && ms < dstEnd ? -4 : -5;
  return new Date(ms + offset * HOUR).getUTCDay();
}

/** Hours between two instants, Saturday/Sunday (New York) hours not counted. */
export function weekdayHoursBetween(fromMs: number, toMs: number): number {
  if (!(toMs > fromMs)) return 0;
  let hours = 0;
  // Walk hour by hour (max 60 days, then it is "very stale" anyway).
  const cap = Math.min(toMs, fromMs + 60 * 24 * HOUR);
  for (let t = fromMs; t < cap; t += HOUR) {
    const slice = Math.min(HOUR, cap - t) / HOUR;
    const wd = etWeekday(t);
    if (wd !== 0 && wd !== 6) hours += slice;
  }
  if (toMs > cap) hours += ((toMs - cap) / HOUR) * (5 / 7);
  return hours;
}

export type StallCompany = {
  id: string;
  name: string;
  clientType: string;
  /** Last successful read of this company (or its Gershon source), ISO or null. */
  lastReadAt: string | null;
  /** True when its posts only arrive through mirror-sync. */
  mirrored: boolean;
  /** Last collection error on its LinkedIn/X connection, if any. */
  lastError: string | null;
};

export type StallUnit = {
  key: string; // stable id for the once-a-day throttle
  client: string; // company name for the subject
  workspace: string;
  workspaceId: string;
  isPrimary: boolean;
  companies: StallCompany[];
  /** Workspace collector facts, for the reason. */
  collector: {
    agents: Array<{ label: string; version: string; lastSeenAt: string }>;
    heartbeatLastAt: string | null;
    stuckJob: { requestedAt: string; status: string; claimedAt?: string } | null;
    /** v4.96.3: errors of the newest finished background collection, e.g. "Not signed in to TWITTER". */
    lastJobErrors?: string[];
  };
};

/**
 * v4.97.2 — clients whose campaign has ended get no "Data collection stopped"
 * alert. Enzymicals AG (client 246): David Liese asked on 2026-12-01 to stop
 * all activities and the campaign officially ended that day, yet the hourly
 * alert kept emailing report@ about it. Nothing is deleted: the client and its
 * data stay as they are; only this internal email is skipped.
 * PhiTech (client 245): ended, confirmed by Olivier on 2026-12-25.
 * Flying Secoya (client 247): mission ended 2026-12-24, confirmed by Olivier on 2026-12-26.
 * Extra names can be added with env COLLECTION_STALL_MUTE (comma-separated).
 */
export const ENDED_CLIENTS: readonly string[] = ["Enzymicals", "PhiTech", "Flying Secoya"];

function norm(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function mutedNames(env?: string | null): string[] {
  const extra = (env || "").split(",").map((x) => x.trim()).filter(Boolean);
  return [...ENDED_CLIENTS, ...extra].map(norm).filter(Boolean);
}

/** True when the unit's client or workspace name is, or starts with, a muted name ("Enzymicals" mutes "Enzymicals AG"). */
export function isMutedUnit(u: { client: string; workspace: string }, muted: string[]): boolean {
  const names = [norm(u.client), norm(u.workspace)];
  return muted.some((m) => names.some((n) => n === m || n.startsWith(m + " ")));
}

export type StallVerdict = {
  key: string;
  client: string;
  workspace: string;
  stalled: boolean;
  lastReadAt: string | null; // newest effective read across the unit
  ownLastReadAt: string | null; // newest read of the client's own company
  staleCompanies: Array<{ name: string; lastReadAt: string | null; mirrored: boolean; lastError: string | null }>;
  totalCompanies: number;
  reason: string;
};

const OWN_TYPES = new Set(["INTERNAL", "CAMPAIGN"]);

function maxIso(values: Array<string | null | undefined>): string | null {
  let best: number | null = null;
  for (const v of values) {
    if (!v) continue;
    const t = Date.parse(v);
    if (Number.isFinite(t) && (best === null || t > best)) best = t;
  }
  return best === null ? null : new Date(best).toISOString();
}

/** Effective read of a mirrored company: it reached the client only when mirror-sync last ran. */
export function effectiveRead(c: StallCompany, mirrorSyncAt: string | null): string | null {
  if (!c.mirrored) return c.lastReadAt;
  if (!c.lastReadAt || !mirrorSyncAt) return null;
  return Date.parse(c.lastReadAt) <= Date.parse(mirrorSyncAt) ? c.lastReadAt : mirrorSyncAt;
}

export function shortDate(iso: string | null): string {
  if (!iso) return "never";
  return new Date(iso).toISOString().slice(0, 16).replace("T", " ") + " UTC";
}

/** Plain-words reason, most likely cause first. */
export function stallReason(
  unit: StallUnit,
  stale: StallCompany[],
  ctx: { now: number; hours: number; mirrorSyncAt: string | null; gershonLastReadAt: string | null },
): string {
  const stale24 = (iso: string | null) => !iso || weekdayHoursBetween(Date.parse(iso), ctx.now) >= ctx.hours;
  const mirroredStale = stale.filter((c) => c.mirrored);
  const ownStale = stale.filter((c) => !c.mirrored);

  if (mirroredStale.length && mirroredStale.length >= ownStale.length) {
    if (stale24(ctx.mirrorSyncAt)) {
      return `mirror copy from the Gershon workspace not run since ${shortDate(ctx.mirrorSyncAt)}`;
    }
    if (stale24(ctx.gershonLastReadAt)) {
      return `Gershon Chrome collector has not read anything since ${shortDate(ctx.gershonLastReadAt)}`;
    }
    return `Gershon Chrome collector skips ${mirroredStale.length} of this client's companies`;
  }

  const { agents, heartbeatLastAt, stuckJob } = unit.collector;
  if (stuckJob) return `collection job stuck (${stuckJob.status} since ${shortDate(stuckJob.claimedAt || stuckJob.requestedAt)})`;
  const lastAgent = agents.slice().sort((a, b) => Date.parse(b.lastSeenAt) - Date.parse(a.lastSeenAt))[0];
  const lastRun = maxIso([heartbeatLastAt, lastAgent?.lastSeenAt]);
  if (!lastRun) return "no Chrome collector has ever run in this workspace";
  if (stale24(lastRun)) {
    const v = lastAgent?.version ? ` (extension ${lastAgent.version})` : "";
    return `Chrome collector offline since ${shortDate(lastRun)}${v}`;
  }
  // v4.98.1: "Skipped — no working X / Twitter credentials" is a deliberate skip, not a
  // failed read. VALOS (2026-12-16) was blamed on it while 9 of its companies failed on
  // LinkedIn's layout: name a real read error first.
  const errs = ownStale.map((c) => c.lastError).filter((e): e is string => !!e);
  // v4.100.8: when that skip is the only message, it explains nothing (VALOS and Altavia,
  // 2026-12-29): fall through to "online but sent nothing, check LinkedIn is signed in".
  const err = errs.find((e) => !isSkippedX(e));
  // v4.96.3: an X 429 here comes from the server-side backup (Daily Sync), never from the
  // Chrome collector: any collector read of that X page (posts or error) overwrites it. So
  // it still standing means the collector did not open the X page at all, which in practice
  // is the collector browser not signed in to X (the extension then skips X silently).
  if (err && isServerXRateLimit(err)) {
    const notSignedIn = (unit.collector.lastJobErrors || []).some((e) => /not signed in to (twitter|x)\b/i.test(e));
    return notSignedIn
      ? "collector browser not signed in to X, X pages skipped (server backup: X 429)"
      : "collector skipped the X page: check X sign-in on the collector browser (server backup: X 429)";
  }
  if (err) return `collector runs but reads fail: ${err.slice(0, 90)}`;
  // v4.96.1: a browser that polls the queue but never sends posts (typically: not signed in
  // to LinkedIn, so the run stops at "all cookie captures failed" before any upload).
  const who = lastAgent ? ` (${lastAgent.label || "browser"}${lastAgent.version ? `, extension ${lastAgent.version}` : ""})` : "";
  return `collector online${who} but sent nothing for ${ownStale.length} companies — check LinkedIn is signed in on that browser`;
}

/** The deliberate skip when a workspace has no X session (not a failed read). */
export function isSkippedX(error: string): boolean {
  return /^Skipped\b.*\b(X|Twitter)\b/i.test(error);
}

/** The server-side X fetch's rate-limit text (adapters/twitter.ts). */
export function isServerXRateLimit(error: string): boolean {
  return /^X \/ Twitter rate limit \(429\)/.test(error);
}

export function judgeUnit(
  unit: StallUnit,
  ctx: { now: number; hours: number; mirrorSyncAt: string | null; gershonLastReadAt: string | null },
): StallVerdict {
  const isStale = (iso: string | null) => !iso || weekdayHoursBetween(Date.parse(iso), ctx.now) >= ctx.hours;
  const withRead = unit.companies.map((c) => ({ c, read: effectiveRead(c, ctx.mirrorSyncAt) }));
  const own = withRead.filter((x) => OWN_TYPES.has(x.c.clientType));
  const stale = withRead.filter((x) => isStale(x.read));
  const lastReadAt = maxIso(withRead.map((x) => x.read));
  const ownLastReadAt = maxIso(own.map((x) => x.read));

  const nothingAtAll = withRead.length > 0 && isStale(lastReadAt);
  const ownStopped = own.length > 0 && isStale(ownLastReadAt);
  const stalled = nothingAtAll || ownStopped;

  const staleCompanies = stale.map((x) => ({ name: x.c.name, lastReadAt: x.read, mirrored: x.c.mirrored, lastError: x.c.lastError }));
  const reasonOver = ownStopped && !nothingAtAll ? own.filter((x) => isStale(x.read)).map((x) => x.c) : stale.map((x) => x.c);
  return {
    key: unit.key,
    client: unit.client,
    workspace: unit.workspace,
    stalled,
    lastReadAt,
    ownLastReadAt,
    staleCompanies,
    totalCompanies: withRead.length,
    reason: stalled ? stallReason(unit, reasonOver, ctx) : "",
  };
}

/** Subject per the Gershon.AI standard (TOOL by Gershon.AI - CLIENT - What - el1 · el2). */
export function stallSubjectParts(v: StallVerdict): { client: string; what: string; elements: string[] } {
  const last = v.ownLastReadAt ?? v.lastReadAt;
  const day = last ? new Date(last).toISOString().slice(0, 10) : "never";
  return { client: v.client, what: "Data collection stopped", elements: [`⚠ last read ${day}`, v.reason] };
}

/** True when this unit was already alerted on this ET day. */
export function alreadyAlerted(sent: Record<string, string>, key: string, dayKey: string): boolean {
  return sent[key] === dayKey;
}
