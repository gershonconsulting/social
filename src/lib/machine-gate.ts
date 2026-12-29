/**
 * Who may call the report, digest, cron routes (2026-12-28, Karen finding 6).
 *
 * They used to pass the front door unchecked. Several answered a plain GET to anyone (daily report, ops reports,
 * monthly campaign report, alerts), and three jobs only checked a key when one was sent, so a call without a key
 * started them. Now the front door asks for a signed-in session or one of the machine secrets. Each route's own
 * check stays in place behind it.
 */
const GATED = ["/api/cron/", "/api/digest/", "/api/report/", "/api/admin/sheets-sync", "/api/admin/streak-sync"];

/** These carry their own proof, which is not a Bearer secret of ours. */
const OWN_CHECK = [
  "/api/report/action", // signed one-click links in the report emails
  "/api/report/promote", // PROMOTE_API_KEY, called by client.gershoncrm.com
];

export function needsMachineOrSession(pathname: string): boolean {
  if (OWN_CHECK.includes(pathname)) return false;
  return GATED.some((p) => (p.endsWith("/") ? pathname.startsWith(p) : pathname === p));
}

/** True for "Authorization: Bearer <one of our secrets>". An unset secret never matches. */
export function machineSecretOk(authorization: string | null, secrets: Array<string | undefined>): boolean {
  const got = (authorization || "").startsWith("Bearer ") ? (authorization || "").slice(7).trim() : "";
  return !!got && secrets.some((s) => !!s && s === got);
}
