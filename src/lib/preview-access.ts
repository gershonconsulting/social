import type { NextRequest } from "next/server";
import { getSession } from "@/lib/auth";
import { primaryOrgId } from "@/lib/reports/monthly/data";
import { keyOk } from "@/lib/preview-key";

/**
 * Who may open the browser preview of a Gershon report: a signed-in user of
 * the primary workspace, or a scheduled job with its key. Same rule as
 * GET /api/digest/daily.
 */
export async function canPreview(req: NextRequest): Promise<boolean> {
  if (keyOk(req.headers.get("authorization"), [process.env.CRON_SECRET, process.env.DIGEST_SECRET])) return true;
  const s = await getSession();
  return !!s?.user?.id && s.user.organizationId === (await primaryOrgId());
}
