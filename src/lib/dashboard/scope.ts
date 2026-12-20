/**
 * v4.98.0 — Which companies the Dashboard shows (2026-12-16).
 *
 * The Dashboard was hard-scoped to CAMPAIGN companies (v4.58.0). Only the
 * Gershon workspace has those: a client workspace (Valos, PhiTech, …) holds its
 * own brand as INTERNAL plus PARTNER / COMPETITION companies, so its Dashboard
 * read "0 campaign companies" and showed nothing although the posts were there
 * (Juliana, 2026-12-16: every Flexidesktop dashboard empty).
 *
 * Rule: CAMPAIGN companies when the workspace has any (Gershon, unchanged);
 * otherwise every tracked company of the workspace, its own brand first.
 */
export type DashScope = "campaign" | "workspace";

export const WORKSPACE_TYPES = ["INTERNAL", "CLIENT", "PARTNER", "COMPETITION", "COMPANY"] as const;

const ORDER: Record<string, number> = { INTERNAL: 0, CLIENT: 1, PARTNER: 2, COMPETITION: 3, COMPANY: 4 };

export function pickDashboardScope<T extends { name: string; clientType?: unknown }>(
  campaign: T[],
  workspace: T[],
): { scope: DashScope; clients: T[] } {
  if (campaign.length) return { scope: "campaign", clients: campaign };
  const rank = (c: T) => ORDER[String(c.clientType ?? "").toUpperCase()] ?? 9;
  const clients = workspace
    .filter((c) => rank(c) < 9)
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name));
  return { scope: "workspace", clients };
}
