/**
 * v4.91.0 — Olivier 2026-12-01: when an action comes from something we collected,
 * say WHO posted it and what they are to us ("Cradle · Competitor"), show the
 * original content, and suggest how to use it. DB-free (unit-tested).
 */
export type ActionSource = { company: string; kind: string; platform: string; date: string; text: string; url: string | null };

const KIND_LABEL: Record<string, string> = { COMPETITION: "Competitor", PARTNER: "Partner", CLIENT: "Client", INTERNAL: "Own company", CAMPAIGN: "Client", PROSPECT: "Prospect" };
export const kindLabel = (k: string) => KIND_LABEL[k] || (k ? k.charAt(0) + k.slice(1).toLowerCase() : "Other");

/** The first collected post cited as "#id" in basedOn. */
export function sourceOf(
  basedOn: string,
  samples: Array<{ id: number; company: string; kind: string; platform: string; date: string; text: string; url: string | null }>,
): ActionSource | null {
  for (const m of (basedOn || "").matchAll(/#(\d+)/g)) {
    const s = samples.find((x) => x.id === Number(m[1]));
    if (s) return { company: s.company, kind: s.kind, platform: s.platform, date: s.date, text: s.text.slice(0, 400), url: s.url };
  }
  return null;
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Source block for an e-mail: "Source: Cradle · Competitor · LinkedIn · Nov 28" + original text + how to use it. */
export function sourceHtml(src: ActionSource | null | undefined, howToUse?: string | null): string {
  if (!src) return howToUse ? `<div style="font-size:13px;margin-top:6px;"><b>How to use it:</b> ${esc(howToUse)}</div>` : "";
  const more = src.text.length >= 400 ? "…" : "";
  return `<div style="margin-top:8px;padding:8px 10px;background:#f9fafb;border-left:3px solid #9ca3af;">
    <div style="font-size:12px;color:#374151;"><b>Source: ${esc(src.company)}</b> · ${esc(kindLabel(src.kind))} · ${esc(src.platform)} · ${esc(src.date)}</div>
    <div style="font-size:13px;color:#111;margin-top:4px;line-height:1.45;font-style:italic;">“${esc(src.text)}${more}”</div>
    ${src.url ? `<a href="${esc(src.url)}" style="font-size:12px;color:#FE1B04;">Open the original post →</a>` : ""}
  </div>${howToUse ? `<div style="font-size:13px;margin-top:6px;line-height:1.45;"><b>How to use it:</b> ${esc(howToUse)}</div>` : ""}`;
}
