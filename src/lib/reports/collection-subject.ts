/**
 * Collection report subject (v4.92.0) — Gershon.AI standard:
 *   "Social by Gershon.AI - <Workspace> - Collection report <ET day> - <items>"
 * Problems lead the Major elements with "⚠ " (was a "⛔ NO COLLECTION — " / "⚠️ " prefix).
 * Replaces dailyReportSubject() in ./daily-report-render (kept there, unused).
 */
import type { DailyReport } from "./daily-report";
import { COLLECTION_TITLE, postsFromCompanies, reportSubject } from "./report-subject";

type SubjectInput = Pick<DailyReport, "pagesToFix" | "status" | "extension" | "metrics" | "day">;

export function collectionReportSubject(r: SubjectInput): string {
  const n = r.pagesToFix?.length ?? 0;
  const fix = n > 0 ? `${n} LinkedIn ${n === 1 ? "link" : "links"} to fix` : "";
  const day = r.day.short;
  if (r.status.level === "critical") return reportSubject(COLLECTION_TITLE, undefined, day, ["⚠ No collection", fix]);
  if (r.extension.level === "critical") return reportSubject(COLLECTION_TITLE, undefined, day, ["⚠ Extension out of date", fix]);
  if (r.status.level === "warn") return reportSubject(COLLECTION_TITLE, undefined, day, ["⚠ Collection ran short", fix]);
  const posts = r.metrics.find((m) => m.key === "posts")?.yesterday ?? 0;
  const companies = r.metrics.find((m) => m.key === "companies")?.yesterday ?? 0;
  return reportSubject(COLLECTION_TITLE, undefined, day, [postsFromCompanies(posts, companies), fix]);
}
