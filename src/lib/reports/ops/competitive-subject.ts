/**
 * Competitive report — subject + major highlights (v4.91.0). DB-free so it is unit-tested.
 *
 * Olivier 2026-12-01:
 *   "Social by Gershon.ai — Meteor Biotech — Amos Lee — Competitive report — <Major highlights> — <date>"
 * Highlights items are separated by " · "; a problem starts with "⚠ " (email subject standard).
 */
import { companyNameFor, gaSubject } from "../../email/ga-subject";
type Row = { name: string; collectedWeek: number; publishedWeek: number; collectedPrevWeek: number };
export type HighlightInput = {
  dayKey: string;
  level: "ok" | "warn" | "critical";
  companies: { competitors: number; partners: number };
  week: { published: number; topics: Array<{ label: string; count: number }> };
  weekly: Array<{ total: number }>;
  rows: Row[];
  silent: Row[];
};

export const SOCIAL_BY = "Social by Gershon.AI";

/** "2026-12-01" → "Dec 1, 2026". */
export function subjectDate(dayKey: string): string {
  const d = new Date(`${dayKey}T12:00:00Z`);
  return d.toLocaleDateString("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Full highlights for the top of the email, most important first. */
export function majorHighlights(r: HighlightInput): string[] {
  const tracked = r.companies.competitors + r.companies.partners;
  const out: string[] = [];
  if (!tracked) return ["⚠ No competitor or partner tracked yet"];
  const posted = r.rows.filter((x) => x.publishedWeek > 0).length;
  if (r.week.published === 0) out.push(`⚠ No competitor or partner post this week`);
  else out.push(`${plural(r.week.published, "post")} from ${posted}/${tracked} competitors & partners`);
  const top = [...r.rows].sort((a, b) => b.publishedWeek - a.publishedWeek || a.name.localeCompare(b.name))[0];
  if (top && top.publishedWeek > 0) out.push(`Most active: ${top.name} (${top.publishedWeek})`);
  const topic = r.week.topics.find((t) => t.label !== "Other" && t.count > 0);
  if (topic) out.push(`Top topic: ${topic.label}`);
  const [w0, w1] = [r.weekly[0]?.total ?? 0, r.weekly[1]?.total ?? 0];
  if (w1 > 0) {
    const pct = Math.round(((w0 - w1) / w1) * 100);
    if (Math.abs(pct) >= 20) out.push(`${pct > 0 ? "Up" : "Down"} ${Math.abs(pct)}% on last week`);
  }
  if (r.silent.length) out.push(`${plural(r.silent.length, "company", "companies")} silent 2 weeks`);
  return out;
}

/** The subject keeps the first 3 highlights so it stays readable in an inbox. */
export function competitiveSubjectLine(r: HighlightInput, workspace?: string | null, person?: string | null, highlights?: string[]): string {
  const ws = (workspace || "").trim() || "Gershon Consulting";
  const who = (person || "").trim();
  // v4.94.1: never repeat the same name as CLIENT and as the person.
  const whoEl = who.toLowerCase() === ws.toLowerCase() ? "" : who;
  const hl = (highlights || majorHighlights(r)).slice(0, 3);
  if (!highlights && r.level === "critical" && !hl[0].startsWith("⚠ ")) hl[0] = `⚠ ${hl[0]}`;
  // v4.92.0 standard: TOOL - CLIENT - What - Major elements (person + date move into the elements).
  return gaSubject("Social", ws, "Competitive report", [...hl, whoEl, subjectDate(r.dayKey)]);
}

/**
 * v4.94.1 — the CLIENT part of the subject is a company, never a person. A client workspace is
 * often named after its contact ("Dr. David Liese"); its own company is the mirrored Client row
 * (the one the `competitors:<id>` setting hangs off, else the first CLIENT/COMPANY). Falls back
 * to the workspace name when the workspace has no company.
 */
export function pickWorkspaceCompany(
  companies: Array<{ id: string; name: string; clientType: string; status?: string | null; archivedAt?: Date | string | null }>,
  settingKeys: string[],
  workspaceName: string,
): string {
  // v4.100.1: a workspace, or its company row, can still be named after the contact
  // ("Steven Renata", "Alexandre Rouleau"): the client list gives the company.
  return companyNameFor(pickWorkspaceCompanyRow(companies, settingKeys)?.name.trim() || workspaceName);
}

/** The same choice, as the row itself (null when the workspace has no company of its own). */
export function pickWorkspaceCompanyRow<C extends { id: string; name: string; clientType: string; status?: string | null; archivedAt?: Date | string | null }>(
  companies: C[],
  settingKeys: string[],
): C | null {
  // v4.97.3: the `competitors:<id>` setting names the workspace's own company whatever its clientType
  // (mirrors made as INTERNAL/PROSPECT/PARTNER, or archived after the campaign ended, were skipped
  // and the subject fell back to the person-named workspace: Urban Factory, Meteor Biotech, Enzymicals AG, MAbSilico).
  const named = companies.filter((c) => c.name.trim());
  const live = (c: { status?: string | null; archivedAt?: Date | string | null }) => !c.archivedAt && c.status !== "ARCHIVED";
  const own = (c: { clientType: string }) => c.clientType === "CLIENT" || c.clientType === "COMPANY";
  const watched = (c: { clientType: string }) => c.clientType === "COMPETITION";
  const keyed = named.filter((c) => !watched(c) && settingKeys.includes(`competitors:${c.id}`));
  return (
    keyed.find((c) => live(c) && own(c)) ||
    keyed.find(live) ||
    keyed[0] ||
    named.find((c) => live(c) && own(c)) ||
    named.find(own) ||
    null
  );
}
