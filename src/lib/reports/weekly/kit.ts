/**
 * The look and the content rules shared by the two WEEKLY e-mails (v4.99.0):
 *   - the weekly client pack (./pack-email.ts, Gershon only)
 *   - each client's weekly Competitive report (./client-email.ts, reviewed, then forwarded to the client)
 *
 * Olivier, 2026-12-25: "We can do much better in term of content and design for the weekly emails."
 * Pure (no DB / network). Tables + inline CSS only, so Gmail, Outlook and phones all show the same thing.
 */
export const RED = "#FE1B04";
export const INK = "#1d1d1f";
export const TEXT = "#3f3f46";
export const MUTED = "#6b7280";
export const LINE = "#e5e7eb";
export const FONT = "Arial,Helvetica,sans-serif";

/** Posts from X are stored with "&amp;" in the text; readers must see "&". */
export const plain = (s: string | null | undefined) =>
  (s ?? "").replace(/&(amp|lt|gt|quot|#39);/g, (_, e: string) => ({ amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'" })[e]!);
export const esc = (s: string | null | undefined) =>
  plain(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const num = (n: number) => Math.round(n).toLocaleString("en-US");
export const plural = (n: number, one: string, many = `${one}s`) => `${num(n)} ${n === 1 ? one : many}`;

/** "Dec 21" for "2026-12-21". */
export function dayLabel(key: string): string {
  return new Date(`${key}T12:00:00Z`).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/** Cut at a word, with an ellipsis. */
export function clip(text: string, max: number): string {
  const t = plain(text).replace(/\s+/g, " ").trim();
  const chars = Array.from(t);
  if (chars.length <= max) return t;
  const cut = chars.slice(0, max).join("");
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:.–-]+$/, "")}…`;
}

/** Change against the week before, in words. Small numbers never become percentages ("up 9150%"). */
export function change(now: number, before: number): string {
  if (now === before) return "same as last week";
  return `${now > before ? "up" : "down"} from ${num(before)}`;
}

/**
 * Greetings, work anniversaries and "meet our people" posts: they collect likes, but there is
 * nothing in them to learn from or to answer.
 */
const COURTESY =
  /\b(happy (?:\w+ )?(?:holidays?|new year|thanksgiving|easter|hanukkah|diwali|birthday|anniversary)|merry christmas|season'?s greetings|holiday(?:s|[- ]themed)? (?:greetings?|messages?|posts?|energy|spirit|cheer|wishes|party)|out-of-office repl(?:y|ies)|welcoming [A-Z][a-z]+ [A-Z]|temps des f[eê]tes|(?:holiday|festive) season|warm(?:est)? wishes|(?:winter|happy) holidays|joyeu(?:x|ses) (?:no[eë]l|f[eê]tes)|bonnes f[eê]tes|bonne ann[eé]e|frohe (?:weihnachten|festtage)|buone feste|buon natale|felices fiestas|feliz navidad|(?:employee|team member|staff) spotlight|team (?:dinner|lunch|outing|building)|(?:work )?anniversar(?:y|ies)|years? with (?:us|the company))\b/i;
export const isCourtesy = (text: string) => COURTESY.test(text || "");

/** Actions nobody can carry out, or that nobody would. */
const VAGUE = /^(emphasi[sz]e|highlight|invest|improve|hire|develop (?:a|an|the|your) (?:\w+ )?(?:team|strategy|model)|research|monitor|analy[sz]e|study|attend|consider|explore|keep (?:an eye|track)|continue|leverage|stay)\b/i;
export const isVague = (action: string) => VAGUE.test((action || "").trim());

/** The AI's own post numbers ("(#3)") mean nothing to a reader. */
export const dropRefs = (s: string) => (s || "").replace(/\s*\((?:post )?#\d+(?:\s*,\s*#\d+)*\)/gi, "").replace(/\s+(?:post )?#\d+\b(?=[.,;]|$)/gi, "").trim();

/** True when a link opens one post; the collector sometimes only knows the company's page. */
export const isPostLink = (url: string | null | undefined) =>
  !!url && (/linkedin\.com\/(?:feed\/update|posts)\/[^/?#]+/i.test(url) || /(?:x|twitter)\.com\/[^/]+\/status\/\d+/i.test(url));

/** A link that says where it really goes. */
export function postLink(url: string | null | undefined, company: string): string {
  if (!url || !/^https?:\/\//i.test(url)) return "";
  const site = /linkedin\.com/i.test(url) ? "LinkedIn" : /(?:x|twitter)\.com/i.test(url) ? "X" : "the web";
  return link(url, isPostLink(url) ? `Read the post on ${site}` : `See ${company}'s posts on ${site}`);
}
export const link = (href: string, label: string) =>
  `<a href="${esc(href)}" style="color:${RED};font-weight:bold;text-decoration:underline;">${esc(label)}</a>`;

export function heading(title: string, intro = ""): string {
  return `<h2 style="margin:0 0 ${intro ? 4 : 14}px;font-size:19px;line-height:1.3;color:${INK};font-weight:bold;">${esc(title)}</h2>${
    intro ? `<p style="margin:0 0 14px;font-size:14px;line-height:1.5;color:${MUTED};">${esc(intro)}</p>` : ""
  }`;
}
export const block = (html: string) => `<tr><td class="pad" style="padding:28px 32px 0;">${html}</td></tr>`;

/** Two or three figures side by side. */
export function figures(items: Array<{ value: string; label: string; note?: string }>): string {
  const w = Math.floor(100 / items.length);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-top:2px solid ${INK};border-bottom:1px solid ${LINE};"><tr>${items
    .map(
      (k) => `<td width="${w}%" valign="top" style="padding:14px 10px 14px 0;">
<div style="font-size:30px;line-height:1.1;font-weight:bold;color:${INK};">${esc(k.value)}</div>
<div style="font-size:13px;line-height:1.4;color:${INK};margin-top:4px;">${esc(k.label)}</div>${
        k.note ? `<div style="font-size:12px;line-height:1.4;color:${MUTED};">${esc(k.note)}</div>` : ""
      }</td>`,
    )
    .join("")}</tr></table>`;
}

/** Horizontal bar made of table cells (Outlook ignores div widths). */
export function bar(value: number, max: number, color: string): string {
  const w = max > 0 && value > 0 ? Math.max(3, Math.round((value / max) * 100)) : 0;
  const cell = (pct: number, bg: string) => `<td width="${pct}%" style="height:8px;line-height:8px;font-size:0;background:${bg};">&nbsp;</td>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>${w ? cell(w, color) : ""}${w < 100 ? cell(100 - w, "#f1f1f3") : ""}</tr></table>`;
}

export function quote(text: string, max = 200): string {
  return `<p style="margin:6px 0 6px;font-size:14px;line-height:1.5;color:${TEXT};">“${esc(clip(text, max))}”</p>`;
}

export function weeklyPage(o: { title: string; preheader: string; product: string; week: string; headline: string; lead: string; review?: string; rows: string[]; footer: string }): string {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(o.title)}</title>
<style>@media (max-width:520px){.pad{padding-left:18px!important;padding-right:18px!important}.wide{display:none!important}.h1{font-size:23px!important}}</style></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:${FONT};color:${INK};">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;">${esc(o.preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;"><tr><td align="center" style="padding:20px 8px;">
${o.review ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;"><tr><td style="padding:12px 16px;background:#fef3c7;color:#78350f;font-size:13px;line-height:1.5;">${o.review}</td></tr><tr><td style="height:12px;line-height:12px;font-size:0;">&nbsp;</td></tr></table>` : ""}
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;">
<tr><td style="height:5px;line-height:5px;font-size:0;background:${RED};">&nbsp;</td></tr>
<tr><td class="pad" style="padding:22px 32px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="font-size:14px;font-weight:bold;color:${INK};">${esc(o.product)}</td><td align="right" style="font-size:13px;color:${MUTED};white-space:nowrap;">${esc(o.week)}</td></tr></table></td></tr>
<tr><td class="pad" style="padding:20px 32px 0;"><h1 class="h1" style="margin:0;font-size:27px;line-height:1.25;color:${INK};font-weight:bold;">${esc(o.headline)}</h1>
<p style="margin:12px 0 0;font-size:15px;line-height:1.55;color:${TEXT};">${esc(o.lead)}</p></td></tr>
${o.rows.filter(Boolean).join("\n")}
<tr><td class="pad" style="padding:30px 32px 26px;"><p style="margin:0;padding-top:14px;border-top:1px solid ${LINE};font-size:12px;line-height:1.6;color:${MUTED};">${o.footer}</p></td></tr>
</table></td></tr></table></body></html>`;
}
