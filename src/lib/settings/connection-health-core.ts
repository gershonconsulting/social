/**
 * v4.97.0 — Settings "Connection status": one big ✓ or ✗ per network.
 *
 * Olivier, 2026-12-11: "a big green check when it is working and a big red
 * cross when it is not, so we are clear. Especially for Twitter and LinkedIn.
 * We don't have an X account for weeks, this is why we don't get content
 * from X." A stored cookie is NOT proof that a connection works, so the
 * verdict comes from what actually happened:
 *
 *   ✓ green  = posts from that network were really read into this workspace
 *              in the last READ_WINDOW_HOURS (SocialPost rows written/updated).
 *   ✗ red    = nothing read in that window. The card then says WHY, from the
 *              evidence we have: the Chrome collector reported "Not signed in
 *              to X/LinkedIn", the LinkedIn watchdog says signed out, no X
 *              session in the workspace, X answered 429, collector offline.
 *   — grey   = this workspace tracks no account on that network.
 *
 * Pure (no database) so it is unit-tested: tests/connection-health.test.mts.
 */

export const READ_WINDOW_HOURS = 48;
const HOUR = 3_600_000;

export type NetworkFacts = {
  /** Enabled accounts with a URL/handle on this network in the workspace. */
  accounts: number;
  /** Accounts on this network with posts read in the window. */
  accountsReadInWindow: number;
  /** Newest time posts from this network were written into the workspace. */
  lastReadAt: string | null;
  /** Latest error per connection, as stored (lastSyncError). */
  errors: string[];
};

export type CollectorFacts = {
  /** Collectors (Chrome extensions) of this workspace, newest check-in first. */
  agents: { label: string; version: string; lastSeenAt: string; live: boolean }[];
  /** Latest finished collection run: when, and the errors it reported. */
  lastRun: { finishedAt: string; ok: boolean; errors: string[] } | null;
};

export type HealthInput = {
  now: number;
  linkedin: NetworkFacts;
  twitter: NetworkFacts;
  collector: CollectorFacts;
  /** LinkedIn sign-out watchdog of this workspace (extension). */
  linkedinSession: { state: "signed_in" | "signed_out"; since: string } | null;
  /** X session (auth_token + ct0) stored for this workspace. */
  xSession: { present: boolean; capturedAt: string | null; handle: string | null };
};

export type Verdict = "ok" | "fail" | "unused";

export type Tile = {
  key: "LINKEDIN" | "TWITTER" | "COLLECTOR";
  label: string;
  verdict: Verdict;
  /** One line under the big icon. */
  headline: string;
  /** Evidence lines (facts, with dates). */
  facts: string[];
  /** Why it fails (red only), most likely first. */
  reasons: string[];
  /** What a person must do to turn it green (red only). */
  fix: string | null;
};

export function ago(iso: string | null, now: number): string {
  if (!iso) return "never";
  const ms = now - Date.parse(iso);
  if (!Number.isFinite(ms)) return "never";
  const m = Math.max(0, Math.round(ms / 60000));
  if (m < 1) return "just now";
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}

const within = (iso: string | null, now: number, hours: number) =>
  !!iso && Number.isFinite(Date.parse(iso)) && now - Date.parse(iso) <= hours * HOUR;

/** "Not signed in to TWITTER" / "Not signed in to LINKEDIN" from the collector run. */
export function collectorSignedOut(run: CollectorFacts["lastRun"], platform: "LINKEDIN" | "TWITTER"): boolean {
  if (!run) return false;
  const re = new RegExp(`not signed in to ${platform}`, "i");
  return run.errors.some((e) => re.test(e));
}

const count = (errors: string[], re: RegExp) => errors.filter((e) => re.test(e)).length;

function collectorOnline(c: CollectorFacts): boolean {
  return c.agents.some((a) => a.live);
}

export function judgeLinkedIn(i: HealthInput): Tile {
  const f = i.linkedin;
  const tile: Tile = { key: "LINKEDIN", label: "LinkedIn", verdict: "fail", headline: "", facts: [], reasons: [], fix: null };
  if (f.accounts === 0) {
    return { ...tile, verdict: "unused", headline: "No LinkedIn account tracked in this workspace" };
  }
  const readOk = within(f.lastReadAt, i.now, READ_WINDOW_HOURS) && f.accountsReadInWindow > 0;
  tile.facts.push(`Posts last read: ${ago(f.lastReadAt, i.now)}`);
  tile.facts.push(`${f.accountsReadInWindow} of ${f.accounts} LinkedIn accounts read in the last ${READ_WINDOW_HOURS} h`);
  if (i.linkedinSession) {
    tile.facts.push(
      i.linkedinSession.state === "signed_in"
        ? `Collector browser: signed in to LinkedIn (since ${ago(i.linkedinSession.since, i.now)})`
        : `Collector browser: SIGNED OUT of LinkedIn (since ${ago(i.linkedinSession.since, i.now)})`,
    );
  }
  if (readOk) {
    tile.verdict = "ok";
    tile.headline = "Working: LinkedIn posts are being collected";
    return tile;
  }
  tile.headline = "Not working: no LinkedIn posts collected in the last " + READ_WINDOW_HOURS + " h";
  if (i.linkedinSession?.state === "signed_out" || collectorSignedOut(i.collector.lastRun, "LINKEDIN")) {
    tile.reasons.push("The collector browser is not signed in to LinkedIn.");
  }
  if (!collectorOnline(i.collector)) tile.reasons.push("No Chrome collector is online for this workspace.");
  const mismatch = count(f.errors, /PAGE_MISMATCH/);
  if (mismatch) tile.reasons.push(`${mismatch} LinkedIn link(s) open the wrong page.`);
  if (!tile.reasons.length) tile.reasons.push("The collector ran but read no LinkedIn posts.");
  tile.fix = "On the collector computer, open Chrome, sign in to linkedin.com, keep the Social collection tab open, then press Re-test.";
  return tile;
}

export function judgeTwitter(i: HealthInput): Tile {
  const f = i.twitter;
  const tile: Tile = { key: "TWITTER", label: "X / Twitter", verdict: "fail", headline: "", facts: [], reasons: [], fix: null };
  if (f.accounts === 0) {
    return { ...tile, verdict: "unused", headline: "No X account tracked in this workspace" };
  }
  const readOk = within(f.lastReadAt, i.now, READ_WINDOW_HOURS) && f.accountsReadInWindow > 0;
  tile.facts.push(`Posts last read: ${ago(f.lastReadAt, i.now)}`);
  tile.facts.push(`${f.accountsReadInWindow} of ${f.accounts} X accounts read in the last ${READ_WINDOW_HOURS} h`);
  tile.facts.push(
    i.xSession.present
      ? `X session on file${i.xSession.handle ? ` (@${i.xSession.handle})` : ""}, captured ${ago(i.xSession.capturedAt, i.now)}`
      : "No X session on file for this workspace",
  );
  if (readOk) {
    tile.verdict = "ok";
    tile.headline = "Working: X posts are being collected";
    return tile;
  }
  tile.headline = "Not working: no X posts collected in the last " + READ_WINDOW_HOURS + " h";
  if (collectorSignedOut(i.collector.lastRun, "TWITTER")) {
    tile.reasons.push("The collector browser is not signed in to X (it skips X without saying so).");
  }
  if (!i.xSession.present) tile.reasons.push("No working X account is connected to this workspace.");
  const limited = count(f.errors, /429|rate limit/i);
  if (limited) tile.reasons.push(`X refused the server backup with "rate limit (429)" on ${limited} account(s).`);
  const skipped = count(f.errors, /no working x/i);
  if (skipped && i.xSession.present) tile.reasons.push(`${skipped} account(s) skipped: X credentials not accepted.`);
  if (!collectorOnline(i.collector)) tile.reasons.push("No Chrome collector is online for this workspace.");
  if (!tile.reasons.length) tile.reasons.push("The collector ran but read no X posts.");
  tile.fix =
    "Sign in to x.com with the workspace's X account in the collector's Chrome (or paste auth_token + ct0 in \"Your X (Twitter) account\" below), then press Re-test.";
  return tile;
}

export function judgeCollector(i: HealthInput): Tile {
  const c = i.collector;
  const tile: Tile = { key: "COLLECTOR", label: "Chrome collector", verdict: "fail", headline: "", facts: [], reasons: [], fix: null };
  const newest = c.agents[0] ?? null;
  if (!newest) {
    tile.headline = "Not working: no Chrome collector has ever checked in";
    tile.reasons.push("The GershonAI extension is not installed or not connected to this workspace.");
    tile.fix = "Install the extension from the Extension page on the collector computer and sign in to Social there.";
    return tile;
  }
  for (const a of c.agents.slice(0, 3)) {
    tile.facts.push(`${a.label || "Browser"} · v${a.version} · last check-in ${ago(a.lastSeenAt, i.now)}`);
  }
  if (c.lastRun) tile.facts.push(`Last collection run finished ${ago(c.lastRun.finishedAt, i.now)}${c.lastRun.ok ? "" : " (failed)"}`);
  if (collectorOnline(c)) {
    tile.verdict = "ok";
    tile.headline = "Working: a collector is online";
    return tile;
  }
  tile.headline = `Not working: collector offline (last check-in ${ago(newest.lastSeenAt, i.now)})`;
  tile.reasons.push("The collector computer is off, Chrome is closed, or the collection tab was closed.");
  tile.fix = "Turn on the collector computer, open Chrome and keep the Social collection tab open.";
  return tile;
}

export function judgeAll(i: HealthInput): Tile[] {
  return [judgeLinkedIn(i), judgeTwitter(i), judgeCollector(i)];
}
