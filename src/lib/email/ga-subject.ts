// Gershon.AI email subject standard (Olivier, 2026-12-01; applied to Social 2026-12-02):
//   TOOL by Gershon.AI - CLIENT - What the email is about - Major elements
// See docs/EMAIL_SUBJECT_STANDARD.md. TS port of ga-subject.js (gershonconsulting/radar).

const CLIENTS: Array<[string, string[]]> = [
  ["Altavia", ["anne bougel", "abougel@altavia.co", "alexandre rouleau", "arouleau@altavia.co", "altavia.co", "hhrpkvfuao"]],
  ["Flying Secoya", ["charles gachet-dieuzeide", "cgd.tournage@gmail.com", "charles@flyingsecoya.io", "flyingsecoya.io"]],
  ["Meteor Biotech", ["amos lee", "amos.lee@meteorbiotech.com", "amoslee89@gmail.com", "rqmcgf1vcv", "meteorbiotech.com"]],
  ["MAbSilico", ["vincent puard", "vincent@mabsilico.com", "vincent.puard@gmail.com", "cjzjzhqxqy", "mabsilico.com"]],
  ["Valos", ["dmitri petratchenko", "dmitri.petratchenko@valos.it", "ogsazfvhru", "mikhaela miliotti", "brone lenkeviciute", "valos.it", "valosboston.com"]],
  ["PhiTech", ["tunahan cakir", "tcakir@gmail.com", "ozge.guney@phitech.bio", "phitech.bio"]],
  ["Amphasys", ["markus bernasconi", "markus.bernasconi@amphasys.com", "amphasys.com"]],
  ["Enzymicals AG", ["david liese", "dr. david liese", "david.liese@enzymicals.com", "david.liese12@gmail.com", "mdjbnvgzwj", "enzymicals.com"]],
  ["Kiwa Digital", ["steven renata", "steven@kiwadigital.com", "kiwadigital.com"]],
  ["Urban Factory", ["thierry zeitoun", "urban-factory.com"]],
  ["Finance Montréal", ["steve gauthier", "noza mutalova", "steve.gauthier@finance-montreal.com", "finance-montreal.com"]],
  ["Gershon Consulting", ["olivier attia", "oattia@gmail.com", "olivier@gershonconsulting.com", "gershonconsulting.com", "gershon.ai"]],
  ["Talent Within Reach", ["olivier dirdarian"]],
  ["WALLIX", ["wallix.com"]],
];

const clean = (s: unknown) => String(s ?? "").replace(/[\r\n]+/g, " ").replace(/\s+/g, " ").trim();

/** Known company for a person name, email, key or domain; null when unknown. */
export function knownClientOf(...keys: Array<string | null | undefined>): string | null {
  for (const k of keys) {
    const v = clean(k).toLowerCase();
    if (!v) continue;
    const dom = v.includes("@") ? v.split("@")[1] : v;
    for (const [company, ids] of CLIENTS) if (ids.includes(v) || ids.includes(dom) || company.toLowerCase() === v) return company;
  }
  return null;
}

/** A company name for the CLIENT part: a contact's name becomes his company; a company name is kept as written. */
export function companyNameFor(name: string): string {
  const n = clean(name);
  const known = knownClientOf(n, n.replace(/^(dr|prof|mr|mrs|ms)\.?\s+/i, ""));
  return known && known.toLowerCase() !== n.toLowerCase() ? known : n;
}

/** TOOL by Gershon.AI - CLIENT - What - el1 · el2 */
export function gaSubject(tool: string, client: string | null | undefined, what: string, elements: string | Array<string | null | undefined | false> = []): string {
  const els = (Array.isArray(elements) ? elements : [elements]).filter((x) => x !== false && x != null).map(clean).filter(Boolean).join(" · ");
  return [`${clean(tool)} by Gershon.AI`, clean(client) || "Gershon Consulting", clean(what), els].filter(Boolean).join(" - ");
}

/** True when a subject already follows the standard. */
export function isGaSubject(s: string): boolean {
  return / by Gershon\.AI - /.test(s);
}

const escText = (t: string) => t.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c] as string);

/** Small grey footer line that carries what used to be a subject prefix (task numbers, codes, "held"). */
export function subjectFooterHtml(text: string): string {
  return `<div style="margin-top:18px;padding-top:8px;border-top:1px solid #e5e7eb;font-size:11px;color:#6b7280;font-family:Arial,Helvetica,sans-serif;">${escText(text)}</div>`;
}

/** Insert a footer line just before </body> (or append). */
export function withSubjectFooter(html: string, text: string): string {
  const f = subjectFooterHtml(text);
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${f}</body>`) : html + f;
}
