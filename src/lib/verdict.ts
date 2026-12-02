/**
 * One verdict per company — the manager's "is this right or not" answer.
 *
 * Same rule as the Dashboard (v4.10.0), kept here so every page that shows a
 * company status agrees with it:
 *   Silent         no post in 30+ days (only for companies we have at least one post for)
 *   Not collected  LinkedIn or X failed / expired on the last run, never read yet,
 *                  or read but no post ever saved (v4.93.4)
 *   Setup          no LinkedIn or X page linked at all
 *   Slowing        last post 15–30 days ago
 *   On track       everything else
 *   Paused         company is not ACTIVE — not judged
 */
export type Verdict = "silent" | "collection" | "setup" | "slowing" | "ok" | "paused";

export const VERDICT_META: Record<Verdict, { label: string; pill: string; rank: number; needsAction: boolean }> = {
  silent: { label: "Silent", pill: "bg-red-50 text-red-700", rank: 0, needsAction: true },
  collection: { label: "Not collected", pill: "bg-amber-50 text-amber-800", rank: 1, needsAction: true },
  setup: { label: "Setup needed", pill: "bg-amber-50 text-amber-800", rank: 2, needsAction: true },
  slowing: { label: "Slowing", pill: "bg-amber-50 text-amber-800", rank: 3, needsAction: true },
  ok: { label: "On track", pill: "bg-green-50 text-green-800", rank: 4, needsAction: false },
  paused: { label: "Paused", pill: "bg-gray-100 text-gray-600", rank: 5, needsAction: false },
};

export const COLLECTED_NETWORKS: Record<string, string> = { LINKEDIN: "LinkedIn", TWITTER: "X" };

export const NEVER = 999999;

export function daysSinceDate(dateLocal: string | null | undefined): number {
  if (!dateLocal) return NEVER;
  // v4.59.0 audit: compare pure calendar days on both sides (Date.UTC of the date
  // parts) so "Today" / "Yesterday" is right in every timezone. A bare YYYY-MM-DD
  // is taken as-is; a full timestamp uses its local calendar date.
  const now = new Date();
  const todayDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / 86400000;
  let postDay: number;
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateLocal);
  if (m) {
    postDay = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000;
  } else {
    const d = new Date(dateLocal);
    if (isNaN(d.getTime())) return NEVER;
    postDay = Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 86400000;
  }
  return Math.max(0, Math.round(todayDay - postDay));
}

export function lastPostLabel(d: number): string {
  if (d >= NEVER) return "Never";
  if (d <= 0) return "Today";
  if (d === 1) return "Yesterday";
  return `${d} days ago`;
}

export function judge(input: {
  active: boolean;
  daysSince: number;
  networks: string[];        // collected networks this company has (LINKEDIN / TWITTER)
  brokenNetworks: string[];  // of those, which failed / expired
  postsThisMonth?: number;
  /** v4.93.3: true when none of the company's LinkedIn / X links has ever been read (lastSyncAt empty). */
  neverCollected?: boolean;
}): { verdict: Verdict; reason: string } {
  if (!input.active) return { verdict: "paused", reason: "Not being tracked right now." };
  if (input.networks.length === 0) {
    return { verdict: "setup", reason: "No LinkedIn or X page linked, so nothing is collected." };
  }
  // v4.93.3 — no post in our database is NOT proof the company never posted:
  // a page we have never read has no posts either. Say so instead of "Silent".
  if (input.neverCollected && input.daysSince >= NEVER) {
    return {
      verdict: "collection",
      reason: "Never collected yet — we have not read this page, so we cannot tell whether it posts.",
    };
  }
  // v4.93.4 — page read, but not one post ever saved: that is our collector (e.g. the
  // 20 Nov–2 Dec ingest budget bug that dropped CLIENT/PARTNER/COMPETITION companies),
  // not proof the company never posted. Only a company we HAVE posts for can be "Silent".
  if (input.daysSince >= NEVER) {
    return {
      verdict: "collection",
      reason: "Page read, but no post saved yet — check the collector before calling the company silent.",
    };
  }
  if (input.daysSince > 30) {
    return { verdict: "silent", reason: `No post in ${input.daysSince} days.` };
  }
  if (input.brokenNetworks.length) {
    const names = input.brokenNetworks.map((n) => COLLECTED_NETWORKS[n] ?? n).join(" and ");
    return { verdict: "collection", reason: `We could not read ${names} on the last run.` };
  }
  if (input.daysSince > 14) {
    return { verdict: "slowing", reason: `Last post was ${input.daysSince} days ago.` };
  }
  const n = input.postsThisMonth ?? 0;
  return { verdict: "ok", reason: `${n} post${n === 1 ? "" : "s"} this month.` };
}

/** What a manager should do about each verdict, in one sentence. */
export const NEXT_STEP: Record<Verdict, string | null> = {
  silent: "Check with the company whether it stopped posting, or whether the page link below is wrong.",
  collection: "Make sure the Chrome extension ran today and is signed in to LinkedIn and X.",
  setup: "Add the company's LinkedIn or X page under Details below.",
  slowing: "Posting is slowing down. A reminder may be needed.",
  ok: null,
  paused: null,
};

/** v4.93.3: true when the company has links but none of them was ever read. */
export function neverCollected(conns: Array<{ lastSyncAt?: string | Date | null }>): boolean {
  return conns.length > 0 && conns.every((c) => !c.lastSyncAt);
}
