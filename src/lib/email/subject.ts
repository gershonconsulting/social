/**
 * One subject format for every report e-mail — Gershon.AI standard (Olivier 2026-12-01, v4.92.0):
 *
 *   Social by Gershon.AI - <Company> - <What> - <el1 · el2>
 *
 * e.g. "Social by Gershon.AI - WALLIX - Company report",
 *      "Social by Gershon.AI - Valos - Client report - Week of Nov 13 – Nov 19".
 * See docs/EMAIL_SUBJECT_STANDARD.md and ./ga-subject.ts.
 */
import { gaSubject } from "./ga-subject";

export const SOCIAL_BRAND = "Social.gershon.ai";
export const SOCIAL_TOOL = "Social";

export function socialSubject(company: string | null | undefined, type: string, elements: Array<string | null | undefined | false> = []): string {
  const name = (company || "").trim() || "Gershon Consulting";
  return gaSubject(SOCIAL_TOOL, name, type, elements);
}

/** Monthly category report → its report type. */
const CATEGORY_TYPE: Record<string, string> = {
  CAMPAIGN: "Campaign report",
  CLIENT: "Client report",
  PARTNER: "Partner report",
  PROSPECT: "Prospect report",
  INTERNAL: "Internal report",
  COMPANY: "Companies report",
  COMPETITION: "Competitive report",
  RECYCLED: "Recycled report",
};
export function categoryReportType(key: string, label?: string): string {
  return CATEGORY_TYPE[key] || `${label || key} report`;
}
