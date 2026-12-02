/**
 * Talking Points relay subject (v4.92.0) — Gershon.AI standard:
 *   "Talking Points by Gershon.AI - <Company> - <What the email is about>"
 * talkingpoints.gershon.ai queues its own subject; this relay rewrites it when it
 * is not already in the standard. Company = first known client among the
 * recipients, else the first outside recipient's domain name, else Gershon Consulting.
 * Old "[...]" prefixes and "TEST" markers are dropped from the subject.
 */
import { gaSubject, isGaSubject, knownClientOf } from "./ga-subject";

const INTERNAL = /@(gershonconsulting\.(com|net)|gershon\.ai)$/i;

export function tpClient(to: string[]): string {
  for (const e of to) { const c = knownClientOf(e); if (c && c !== "Gershon Consulting") return c; }
  const ext = to.find((e) => !INTERNAL.test(e) && e.includes("@"));
  if (ext) {
    const label = ext.split("@")[1].split(".")[0];
    if (label && !/^(gmail|outlook|hotmail|yahoo|icloud|live|me|aol|proton|protonmail)$/i.test(label)) return label.charAt(0).toUpperCase() + label.slice(1);
  }
  return "Gershon Consulting";
}

/** Subject in the standard + the prefix it dropped (for the email footer), if any. */
export function talkingPointsRelay(original: string, to: string[]): { subject: string; footer: string | null } {
  const raw = String(original || "").replace(/\s+/g, " ").trim();
  if (isGaSubject(raw)) return { subject: raw, footer: null };
  const pre = raw.match(/^(\s*\[[^\]]*\]\s*)+/)?.[0] ?? "";
  let rest = raw.slice(pre.length);
  const test = /^\s*TEST\b/i.test(rest);
  rest = rest.replace(/^\s*TEST\b\s*[-—:]?\s*/i, "").replace(/^\s*(GC\s+)?Talking Points\s*[-—:·]\s*/i, "").trim();
  const footer = [...pre.matchAll(/\[([^\]]*)\]/g)].map((x) => x[1].trim()).filter(Boolean);
  if (test) footer.push("TEST");
  return { subject: gaSubject("Talking Points", tpClient(to), rest || "Talking points"), footer: footer.length ? footer.join(" · ") : null };
}

export function talkingPointsSubject(original: string, to: string[]): string {
  return talkingPointsRelay(original, to).subject;
}
