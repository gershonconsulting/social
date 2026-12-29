import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { machineSecretOk } from "@/lib/machine-gate";
import { primaryOrgId } from "@/lib/reports/monthly/data";

/**
 * Gershon's own reports in the browser: our timers, or someone signed in to Gershon's workspace.
 * The front door only checks that there IS a session; a client's session must not open these.
 */
export async function primaryViewerOk(req: NextRequest): Promise<boolean> {
  if (machineSecretOk(req.headers.get("authorization"), [process.env.CRON_SECRET, process.env.DIGEST_SECRET, process.env.HEALTH_SECRET])) return true;
  const s = await getSession().catch(() => null);
  return !!s?.user?.id && s.user.organizationId === (await primaryOrgId());
}
