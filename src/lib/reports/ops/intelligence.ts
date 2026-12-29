/**
 * Report 5 — INTELLIGENCE (v4.50.0): insights and ACTIONS from what
 * competitors and partners posted this week. Sent to sales@ (Olivier,
 * 2026-10-16: "for the competition and partners content I need insights. Use
 * intelligence to bring actions related to what they post" — "use sales@").
 *
 * Cloudflare Workers AI only (Olivier's 2026-10-04 decision) via the shared
 * provider layer. The model gets the pre-computed numbers from the
 * Competitive report plus the week's most-engaged posts — never a raw dump —
 * and our own campaign / internal companies, so every action names the
 * company it is for. The answer is cached per ET day, so the browser preview
 * and the email never pay for two calls. If the AI is unavailable the email
 * still goes out with rule-based actions, clearly labelled.
 */
import { sourceOf, sourceHtml, type ActionSource } from "@/lib/actions/source";
import prisma from "@/lib/db";
import rawDb from "@/lib/db-raw";
import { pillarOf, recordCards, type ActionCard, type NewCard } from "@/lib/actions/store";
import { getAISettings, runChat } from "@/lib/content/provider";
import type { ClientType } from "@prisma/client";

/** Our own work: campaign clients + Gershon itself (was lib/publishing, removed in v4.65.0). */
const PUBLISHING_CLIENT_TYPES = ["CAMPAIGN", "INTERNAL"] as ClientType[];
import { etMidnight } from "../et-days";
import { buildCompetitiveReport, type CompetitiveReport } from "./competitive";
import { banner, esc, fmt, kpis, page, pill, section, SITE, type Level } from "./shell";
import { socialSubject } from "@/lib/email/subject";
import { companyNameFor } from "@/lib/email/ga-subject";

export const INTEL_TO = "sales@gershonconsulting.com";
const CACHE_PREFIX = "ops_intel:v4:"; // v4.91.0: actions carry howToUse
const CLIENT_CACHE_PREFIX = "ops_intel:v6:"; // v4.100.7: own posts only on competitors, company name instead of the contact's
const INTEL_MODEL = "@cf/meta/llama-3.3-70b-instruct-fp8-fast";

type Priority = "high" | "medium" | "low";

/** A click-through next to an action (v4.68.0): the post it is based on, the competitor, our company. */
export type ActionLink = { label: string; href: string };

export type Intel = {
  headline: string;
  insights: Array<{ title: string; detail: string; companies: string[] }>;
  actions: Array<{ action: string; forCompany: string; why: string; basedOn: string; priority: Priority; links?: ActionLink[]; howToUse?: string; source?: ActionSource | null }>;
  engage: Array<{ company: string; post: string; how: string; url: string | null; source: ActionSource | null }>;
  postIdeas: Array<{ forCompany: string; hook: string; angle: string }>;
  watch: Array<{ company: string; signal: string }>;
};

export type IntelligenceReport = {
  orgId: string;
  /** The workspace's own company — "Gershon Consulting" for the primary workspace (v4.70.0). */
  ownName: string;
  isPrimary: boolean;
  /** Today's actions as cards (Promote / Network / Engage), with their current status. */
  cards: ActionCard[];
  dayKey: string;
  dayShort: string;
  competitive: CompetitiveReport;
  ours: Array<{ name: string; type: string; industry: string | null }>;
  intel: Intel;
  source: { ai: boolean; model: string | null; note: string | null };
  level: Level;
};

/**
 * What our companies do, for the AI. The Client row's industry wins when it is
 * filled in; otherwise this list (from the Campaign Content Knowledge Base,
 * Aug 2026). A company missing from both is sent without a description and the
 * model is told not to guess what it does.
 */
const ABOUT: Array<{ re: RegExp; about: string }> = [
  { re: /gershon/i, about: "US market-entry consulting for foreign (mostly French/European) B2B companies: LinkedIn outbound, lead generation, commercial representation in the US" },
  { re: /\bwallix\b/i, about: "Cybersecurity — privileged access management (PAM), identity and OT security; selling to US CISOs, IAM/PAM architects, MSSPs" },
  { re: /\bvalos\b/i, about: "Clinical data management and biometrics/biostatistics services for US biotech, specialty pharma and medtech" },
  { re: /urban factory/i, about: "IT accessories, docking stations and ergonomics, sold through the US IT reseller channel" },
  { re: /phi-?tech/i, about: "AI + RNA/genomics diagnostics for geneticists, molecular pathologists and pharma R&D" },
  { re: /enzymicals/i, about: "Biocatalysis / green-chemistry CDMO for US pharma process and development chemists" },
  { re: /flying secoya/i, about: "Sustainable (eco) production consultancy + SaaS for film and TV productions — carbon measurement and ESG reporting" },
  { re: /amphasys/i, about: "Impedance flow cytometry instruments for pollen/seed quality (plant breeders), yeast analysis (breweries) and cell analysis in biopharma bioprocessing" },
  { re: /mab ?silico/i, about: "In-silico (AI/computational) antibody design and engineering for biotech and pharma biologics R&D" },
  { re: /meteor biotech/i, about: "Spatial omics technology for life-science research, including spatial cell sorting" },
  { re: /linalysis/i, about: "LinkedIn analytics SaaS (Gershon venture)" },
  { re: /altavia/i, about: "Altavia North America — retail marketing agency (Montréal): retail intelligence / tracking, modular retail design, in-store retail media, marketing execution; also sells a 'Retail Media 101' training to CPG brands and mid-size retailers" },
  { re: /american ?abroad/i, about: "AmericanAbroad.net — hub for Americans living abroad (expats): practical resources, local representatives and partner services" },
];

export function aboutOf(name: string, industry: string | null): string | null {
  const hit = ABOUT.find((a) => a.re.test(name));
  return hit?.about || industry || null;
}

type Sample = { id: number; company: string; kind: string; watchedFor: string[]; platform: string; date: string; engagement: number; text: string; url: string | null };

const GERSHON_SYSTEM = `You are the competitive-intelligence analyst of Gershon Consulting, a B2B firm that helps companies enter the US market through LinkedIn and X.
You receive (1) Gershon's own companies (campaign clients and internal brands), (2) statistics about what their competitors and partners posted on LinkedIn/X this week, and (3) the week's most-engaged competitor/partner posts, each with an id.
Your job: turn what competitors and partners post into concrete actions the Gershon sales and content team can take THIS WEEK.
Rules:
- Competitors and partners that are not linked to one of our companies ("watchedFor" empty) are part of Gershon Consulting's OWN market (organisations around foreign companies entering the US). Actions based on them are for "Gershon Consulting" unless the post is clearly about the field of another of our companies (use their "about").
- Never guess what one of our companies does: use only its "about". If it has no "about", do not give it an action.
- Only give actions to the companies in "ourCompanies". Most actions will be for Gershon Consulting — that is expected. Do not stretch an unrelated post into an action for another company.
- Rank by business value for Gershon: a partner event or program where Gershon can meet foreign companies entering the US, or a competitor move Gershon must answer, is high; a simple like/share is low.
- Every action names ONE of Gershon's own companies in "forCompany" (exact name from the list), or "Gershon Consulting" for agency-wide actions.
- "basedOn" cites the competitor/partner and what they posted (use the post ids like "#3").
- Competitors: find what works for them (topics, formats, events) and how our company should answer, counter-position or fill the gap.
- Partners: find chances to engage (comment, share, co-post, joint webinar, introductions) that help our company.
- Each action names the competitor/partner and the precise subject of their post, and says exactly what to do (post, comment, reach out to whom, propose what). No generic advice like "post more consistently" or "research the market".
- "basedOn" format: "<Company> — <what they posted> (#id)". Base every action on ONE collected post and always cite its #id; an action with no post behind it is only allowed when no post fits.
- "howToUse" says concretely how to use that original post for our company: what to quote or answer, which angle to take, where to post it (1-2 sentences).
- "headline" is the single most useful finding of the week in one sentence with a name or a number in it — never a title like "Competitor analysis".
- If the data is thin, say so in the headline instead of inventing.
Answer ONLY with a JSON object, no prose, exactly this shape:
{
  "headline": string,
  "insights": [ { "title": string, "detail": string, "companies": string[] } ],
  "actions": [ { "action": string, "forCompany": string, "why": string, "basedOn": string, "howToUse": string, "priority": "high"|"medium"|"low" } ],
  "engage": [ { "postId": number, "how": string } ],   // "how" = the exact comment to post, 1-2 sentences, in English, from Gershon's or the named company's voice
  "postIdeas": [ { "forCompany": string, "hook": string, "angle": string } ],
  "watch": [ { "company": string, "signal": string } ]
}
Give 3-5 insights, 5-8 actions (highest priority first), up to 5 engage items, 3-5 post ideas, up to 4 watch items.`;

const CLIENT_RULES = `More rules for this report, which {OWN} reads itself:
- Give 3 to 5 actions. Each opens with a verb and can be done as written next week: name the subject and the angle, or say who to contact and about what.
- Ignore greetings, holidays, work anniversaries and staff spotlights, even when they got the most reactions.
- Never suggest partnering with, congratulating or sharing a direct competitor, and never name a competitor in {OWN}'s own post.
- When the source is a competitor's post, the action is always a post {OWN} writes on the same subject from its own angle. Never comment on, answer, share, repost or quote a competitor's post, and never suggest contacting a competitor.
- Only suggest things done on LinkedIn or X. Never suggest building products, hiring, or investing.
- "action" names the subject precisely: "Write a post on the three checks before a trial database is locked", not "Create a post about our services".
- "why" says in one sentence what in the source post shows that the subject works. Never "to increase engagement" or "to attract customers".
- "howToUse" for a post to write is its opening line, ready to paste, in {OWN}'s voice: "Most database locks slip for the same three reasons." Never instructions such as "Highlight the benefits". Do not claim facts about {OWN} that are not in its "about".
- "engage" items are for partners' posts only.
- "headline" says what competitors did and why it matters to {OWN}, in at most 20 words.`;

/**
 * v4.70.0 — every workspace on social.gershon.ai gets its own Intelligence.
 * The primary (Gershon) workspace keeps the prompt above word for word; any
 * other workspace gets the same job framed around ITS own company.
 */
export function systemFor(isPrimary: boolean, ownName: string): string {
  if (isPrimary) return GERSHON_SYSTEM;
  return GERSHON_SYSTEM.replace(
    /^You are the competitive-intelligence analyst of Gershon Consulting[^\n]*\n/,
    `You are the competitive-intelligence analyst of ${ownName}. ${ownName} uses LinkedIn and X to win customers in the US market.\n`,
  )
    .replace(/\(1\) Gershon's own companies \(campaign clients and internal brands\)/, `(1) ${ownName}'s own companies (the company itself and, when listed, its clients)`)
    .replace(/the Gershon sales and content team/g, `the ${ownName} sales and marketing team`)
    .replace(/are part of Gershon Consulting's OWN market \(organisations around foreign companies entering the US\)\. Actions based on them are for "Gershon Consulting"/, `are part of ${ownName}'s OWN market. Actions based on them are for "${ownName}"`)
    .replace(/Most actions will be for Gershon Consulting/g, `Most actions will be for ${ownName}`)
    .replace(/Rank by business value for Gershon: a partner event or program where Gershon can meet foreign companies entering the US, or a competitor move Gershon must answer, is high/, `Rank by business value for ${ownName}: a partner event or program where ${ownName} can meet buyers, or a competitor move ${ownName} must answer, is high`)
    .replace(/Every action names ONE of Gershon's own companies in "forCompany" \(exact name from the list\), or "Gershon Consulting" for agency-wide actions/, `Every action names ONE company from "ourCompanies" in "forCompany" (exact name from the list), usually "${ownName}"`)
    .replace(/from Gershon's or the named company's voice/g, `from ${ownName}'s or the named company's voice`)
    .concat("\n", CLIENT_RULES.replaceAll("{OWN}", ownName));
}

function str(v: unknown, max = 400): string {
  return typeof v === "string" ? v.trim().slice(0, max) : "";
}
function arr(v: unknown): unknown[] {
  return Array.isArray(v) ? v : [];
}
function prio(v: unknown): Priority {
  return v === "high" || v === "low" ? v : "medium";
}

function parseIntel(text: string, samples: Sample[]): Intel | null {
  const a = text.indexOf("{");
  const b = text.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  let raw: Record<string, unknown>;
  try {
    raw = JSON.parse(text.slice(a, b + 1));
  } catch {
    return null;
  }
  const byId = new Map(samples.map((s) => [s.id, s]));
  const intel: Intel = {
    headline: str(raw.headline, 240),
    insights: arr(raw.insights)
      .map((x) => x as Record<string, unknown>)
      .map((x) => ({ title: str(x.title, 120), detail: str(x.detail, 500), companies: arr(x.companies).map((c) => str(c, 80)).filter(Boolean) }))
      .filter((x) => x.title)
      .slice(0, 6),
    actions: arr(raw.actions)
      .map((x) => x as Record<string, unknown>)
      .map((x) => ({ action: str(x.action, 300), forCompany: str(x.forCompany, 80), why: str(x.why, 300), basedOn: str(x.basedOn, 200), howToUse: str(x.howToUse, 300), priority: prio(x.priority) }))
      .filter((x) => x.action)
      .slice(0, 10),
    engage: arr(raw.engage)
      .map((x) => x as Record<string, unknown>)
      .map((x) => {
        const s = byId.get(Number(x.postId));
        return s ? { company: s.company, post: s.text.slice(0, 160), how: str(x.how, 300), url: s.url, source: sourceOf(`#${s.id}`, samples) } : null;
      })
      .filter((x): x is Intel["engage"][number] => !!x && !!x.how)
      .slice(0, 5),
    postIdeas: arr(raw.postIdeas)
      .map((x) => x as Record<string, unknown>)
      .map((x) => ({ forCompany: str(x.forCompany, 80), hook: str(x.hook, 200), angle: str(x.angle, 300) }))
      .filter((x) => x.hook)
      .slice(0, 6),
    watch: arr(raw.watch)
      .map((x) => x as Record<string, unknown>)
      .map((x) => ({ company: str(x.company, 80), signal: str(x.signal, 300) }))
      .filter((x) => x.company && x.signal)
      .slice(0, 5),
  };
  const rank = { high: 0, medium: 1, low: 2 } as const;
  intel.actions.sort((p, q) => rank[p.priority] - rank[q.priority]);
  return intel.headline || intel.actions.length ? intel : null;
}

/** Rule-based stand-in when the AI cannot be reached, so the email still carries actions. */
function fallbackIntel(r: CompetitiveReport, samples: Sample[], ownName = "Gershon Consulting"): Intel {
  const topTopic = r.week.topics.find((t) => t.label !== "Other");
  const actions: Intel["actions"] = [];
  for (const s of samples.slice(0, 3)) {
    const forCompany = s.watchedFor[0] || ownName;
    actions.push(
      s.kind === "PARTNER"
        ? { action: `Comment on and share ${s.company}'s post from ${s.date}`, forCompany, why: `It is the partner post with the most engagement this week (${s.engagement}).`, basedOn: `#${s.id} ${s.company}`, howToUse: `Add a comment that adds one fact from our side, then share it with a line on why it matters to our audience.`, priority: "medium" }
        : { action: `Publish an answer to ${s.company}'s top post of the week, on the same subject, from our angle`, forCompany, why: `${s.engagement} engagements — the subject clearly works with this audience.`, basedOn: `#${s.id} ${s.company}`, howToUse: `Take the same subject and give our own answer or data point — do not name ${s.company}.`, priority: "high" },
    );
  }
  if (topTopic) actions.push({ action: `Plan at least one "${topTopic.label}" post this week`, forCompany: ownName, why: `${topTopic.share}% of competitor/partner posts this week were about it.`, basedOn: "topic mix", priority: "medium" });
  return {
    headline: topTopic ? `Competitors and partners focused on ${topTopic.label.toLowerCase()} this week` : "Not enough competitor or partner posts this week for insights",
    insights: [],
    actions,
    engage: samples.filter((s) => s.kind === "PARTNER").slice(0, 3).map((s) => ({ company: s.company, post: s.text.slice(0, 160), how: "Like, comment with a point of view, and share it to the client's page.", url: s.url, source: sourceOf(`#${s.id}`, samples) })),
    postIdeas: [],
    watch: r.silent.slice(0, 4).map((c) => ({ company: c.name, signal: "Nothing collected for 2 weeks — check the page link or whether they stopped posting." })),
  };
}

/** Primary workspace keeps the v3 key; other workspaces get their own (v4.70.0 — was one cache for everyone). */
function cacheKey(orgId: string, isPrimary: boolean, dayKey: string): string {
  return isPrimary ? CACHE_PREFIX + dayKey : `${CLIENT_CACHE_PREFIX}${orgId}:${dayKey}`;
}

async function readCache(key: string): Promise<{ intel: Intel; model: string } | null> {
  const row = await rawDb.setting.findUnique({ where: { key } });
  if (!row?.value) return null;
  try {
    return JSON.parse(row.value);
  } catch {
    return null;
  }
}
async function writeCache(key: string, v: { intel: Intel; model: string }): Promise<void> {
  const value = JSON.stringify(v);
  await rawDb.setting.upsert({ where: { key }, update: { value }, create: { key, value } });
}

export async function buildIntelligenceReport(orgId: string, opts: { refresh?: boolean } = {}, now = new Date()): Promise<IntelligenceReport> {
  const orgRow = await rawDb.organization.findUnique({ where: { id: orgId }, select: { name: true, isPrimary: true } });
  const isPrimary = !!orgRow?.isPrimary;
  const competitive = await buildCompetitiveReport(orgId, now);
  const ids = competitive.rows.map((c) => c.id);
  const meta = new Map(competitive.rows.map((c) => [c.id, c]));

  const [oursRows, posts] = await Promise.all([
    prisma.client.findMany({
      where: { organizationId: orgId, archivedAt: null, status: { not: "ARCHIVED" }, clientType: { in: isPrimary ? PUBLISHING_CLIENT_TYPES : (["INTERNAL", "CAMPAIGN", "CLIENT"] as ClientType[]) } },
      select: { id: true, name: true, clientType: true, industry: true },
      orderBy: { name: "asc" },
    }),
    ids.length
      ? prisma.socialPost.findMany({
          where: { clientId: { in: ids }, publishedAtUtc: { gte: etMidnight(7, now), lt: etMidnight(0, now) } },
          select: { clientId: true, platform: true, publishedDateLocal: true, postTextSnippet: true, postTextFull: true, likeCount: true, commentCount: true, shareCount: true, postUrl: true },
          take: 600,
        })
      : Promise.resolve([]),
  ]);
  // Only companies a tracked competitor/partner is linked to (Competitor Watch)
  // can receive actions, plus Gershon Consulting itself, whose market the
  // unlinked ones belong to. Otherwise the model invents links (a travel post
  // turned into a biocatalysis action).
  const linked = new Set(competitive.rows.flatMap((c) => c.watchedFor.map((n) => n.trim().toLowerCase())));
  // The workspace's own company: Gershon Consulting for the primary workspace,
  // otherwise its first INTERNAL company (else the workspace name).
  const rawName = isPrimary
    ? "Gershon Consulting"
    : (oursRows.find((c) => c.clientType === "INTERNAL")?.name.trim() || orgRow?.name?.trim() || "Our company");
  // A workspace or its company can be named after the contact ("Amos Lee"): write about the company.
  const nameFor = (n: string) => (isPrimary ? n.trim() : companyNameFor(n));
  const ownName = nameFor(rawName);
  const isOwn = (n: string) => (isPrimary ? /gershon/i.test(n) : nameFor(n).toLowerCase() === ownName.toLowerCase());
  const ours = oursRows
    .filter((c) => isOwn(c.name) || linked.has(c.name.trim().toLowerCase()))
    .map((c) => ({ name: nameFor(c.name), type: c.clientType === "INTERNAL" ? "internal brand" : c.clientType === "CLIENT" ? "client" : "campaign client", industry: aboutOf(nameFor(c.name), c.industry) }));
  if (!ours.some((o) => isOwn(o.name))) ours.unshift({ name: ownName, type: "internal brand", industry: aboutOf(ownName, null) });

  const samples: Sample[] = posts
    .map((p) => ({ p, e: p.likeCount + p.commentCount + p.shareCount }))
    .sort((a, b) => b.e - a.e)
    .slice(0, 25)
    .map(({ p, e }, i) => {
      const m = meta.get(p.clientId);
      return {
        id: i + 1,
        company: m?.name || "?",
        kind: m?.kind || "COMPETITION",
        watchedFor: m?.watchedFor || [],
        platform: p.platform === "TWITTER" ? "X" : "LinkedIn",
        date: p.publishedDateLocal,
        engagement: e,
        text: (p.postTextFull || p.postTextSnippet || "").replace(/\s+/g, " ").slice(0, 400),
        url: p.postUrl,
      };
    });

  let intel: Intel | null = null;
  let model: string | null = null;
  let note: string | null = null;

  const ck = cacheKey(orgId, isPrimary, competitive.dayKey);
  const cached = opts.refresh ? null : await readCache(ck);
  if (cached) {
    intel = cached.intel;
    model = cached.model;
  } else if (samples.length === 0) {
    note = "No competitor or partner post was published this week, so there is nothing for Intelligence to analyse.";
  } else {
    try {
      const settings = await getAISettings();
      if (!settings.available) throw new Error("Cloudflare Workers AI is not available on this deployment");
      const payload = {
        ourCompanies: ours.map((o) => ({ name: o.name, type: o.type, about: o.industry || undefined })),
        week: {
          collectedThisWeek: competitive.weekly[0].total,
          collectedLastWeek: competitive.weekly[1].total,
          publishedThisWeek: competitive.week.published,
          topicMix: competitive.week.topics,
          format: { withMedia: competitive.week.withMedia, withLink: competitive.week.withLink, textOnly: competitive.week.textOnly },
          topHashtags: competitive.week.hashtags,
          topWords: competitive.week.keywords,
        },
        competitorsAndPartners: competitive.rows.map((c) => ({
          name: c.name,
          role: c.kind === "PARTNER" ? "partner" : "competitor",
          watchedFor: c.watchedFor,
          publishedThisWeek: c.publishedWeek,
          mainTopic: c.mainTopic,
          engagementThisWeek: c.engagementWeek,
          lastPost: c.lastPostKey,
        })),
        topPosts: samples.map((s) => ({ id: s.id, company: s.company, role: s.kind === "PARTNER" ? "partner" : "competitor", watchedFor: s.watchedFor, platform: s.platform, date: s.date, engagement: s.engagement, text: s.text })),
      };
      // The 70B model reasons noticeably better on this task; runChat falls back down the chain if it is unavailable.
      const out = await runChat({ ...settings, model: INTEL_MODEL }, systemFor(isPrimary, ownName), JSON.stringify(payload), 3500);
      intel = parseIntel(out.text, samples);
      model = out.model;
      if (!intel) throw new Error("Intelligence answered in an unreadable format");
      try {
        await writeCache(ck, { intel, model });
      } catch {
        /* cache is an optimisation */
      }
    } catch (e) {
      note = `Intelligence could not run (${e instanceof Error ? e.message.slice(0, 160) : "error"}) — the actions below are rule-based.`;
      intel = null;
    }
  }

  const final = intel || fallbackIntel(competitive, samples, ownName);
  // Links are resolved on every build (never cached), so cached actions get them too.
  const ourId = new Map(oursRows.flatMap((c): Array<[string, string]> => [[nameFor(c.name).toLowerCase(), c.id], [c.name.trim().toLowerCase(), c.id]]));
  final.actions = final.actions.map((a) => ({ ...a, links: actionLinks(a, samples, competitive, ourId), source: sourceOf(a.basedOn, samples) }));
  const level: Level = !intel ? "warn" : final.actions.some((a) => a.priority === "high") ? "critical" : "ok";

  // v4.70.0 — the day's actions become cards with a status (Promote / Network / Engage).
  let cards: ActionCard[] = [];
  try {
    cards = await recordCards(orgId, intelToCards(final, competitive.dayKey, ownName, ourId));
  } catch {
    /* cards are an extra; the report still goes out */
  }
  return {
    orgId,
    ownName,
    isPrimary,
    cards,
    dayKey: competitive.dayKey,
    dayShort: competitive.dayShort,
    competitive,
    ours,
    intel: final,
    source: { ai: !!intel, model, note },
    level,
  };
}

/** Today's Intelligence as cards: actions (classified by pillar), posts to engage with, post ideas. */
export function intelToCards(i: Intel, dayKey: string, ownName: string, ourId: Map<string, string>): NewCard[] {
  const idOf = (n: string) => ourId.get((n || "").trim().toLowerCase()) || null;
  const out: NewCard[] = [];
  for (const a of i.actions) {
    const forCompany = a.forCompany || ownName;
    out.push({
      dayKey, pillar: pillarOf(a.action), priority: a.priority, forCompany, forCompanyId: idOf(forCompany),
      action: a.action, why: a.why, basedOn: a.basedOn, links: a.links || [], draft: null,
      source: a.source || null, howToUse: a.howToUse || null,
      postUrl: a.links?.find((l) => /^https?:\/\/(www\.)?(linkedin\.com|x\.com|twitter\.com)/.test(l.href))?.href || null,
    });
  }
  for (const e of i.engage) {
    out.push({
      dayKey, pillar: "ENGAGE", priority: "medium", forCompany: ownName, forCompanyId: idOf(ownName),
      action: `Comment on ${e.company}'s post`, why: e.source ? "" : `“${e.post}${e.post.length >= 160 ? "…" : ""}”`, basedOn: e.company,
      source: e.source || null, howToUse: e.how ? "Post the comment below under the original post." : null,
      links: e.url ? [{ label: `Open ${e.company}'s post`, href: e.url }] : [], draft: e.how || null, postUrl: e.url,
    });
  }
  for (const p of i.postIdeas) {
    const forCompany = p.forCompany || ownName;
    out.push({
      dayKey, pillar: "PROMOTE", priority: "medium", forCompany, forCompanyId: idOf(forCompany),
      action: `Post: “${p.hook}”`, why: p.angle, basedOn: "Post idea from this week's competitor & partner posts",
      links: [], draft: null, postUrl: null,
    });
  }
  return out;
}

/** Post + competitor page + our company page for one action. */
export function actionLinks(
  a: { action: string; forCompany: string; basedOn: string },
  samples: Array<{ id: number; company: string; url: string | null }>,
  competitive: CompetitiveReport,
  ourId: Map<string, string>,
): ActionLink[] {
  const out: ActionLink[] = [];
  const text = `${a.basedOn} ${a.action}`;
  const seen = new Set<string>();
  for (const m of a.basedOn.matchAll(/#(\d+)/g)) {
    const s = samples.find((x) => x.id === Number(m[1]));
    if (s?.url && !seen.has(s.url)) {
      seen.add(s.url);
      out.push({ label: `Open ${s.company}'s post`, href: s.url });
    }
  }
  const lower = text.toLowerCase();
  const comp = competitive.rows.filter((r) => lower.includes(r.name.toLowerCase().split(/\s[|·-]\s/)[0].trim())).slice(0, 2);
  for (const c of comp) out.push({ label: `${c.name} on Social`, href: `${SITE}/clients/${c.id}` });
  const mine = ourId.get((a.forCompany || "").trim().toLowerCase());
  if (mine) out.push({ label: `${a.forCompany} on Social`, href: `${SITE}/clients/${mine}` });
  return out.slice(0, 4);
}

export function linksHtml(links: ActionLink[] | undefined): string {
  if (!links?.length) return "";
  return `<div style="font-size:12px;margin-top:6px;">${links
    .map((l) => `<a href="${esc(l.href)}" style="color:#FE1B04;margin-right:12px;white-space:nowrap;">${esc(l.label)} →</a>`)
    .join("")}</div>`;
}

const PRIO_LEVEL: Record<Priority, Level> = { high: "critical", medium: "warn", low: "ok" };
const PRIO_LABEL: Record<Priority, string> = { high: "HIGH", medium: "MEDIUM", low: "LOW" };

export function renderIntelligence(r: IntelligenceReport, extra: { buttons?: string[] } = {}): string {
  const i = r.intel;
  const c = r.competitive;
  const high = i.actions.filter((a) => a.priority === "high").length;

  const head = banner(
    r.source.ai ? (high ? "critical" : "ok") : "warn",
    i.headline || "This week's competitor and partner intelligence",
    `${i.actions.length} actions for our companies${high ? `, <b>${high} high priority</b>` : ""}. Based on ${c.week.published} posts published this week by ${c.companies.competitors} competitors and ${c.companies.partners} partners.` +
      (r.source.note ? `<br><span style="font-size:12px;">${esc(r.source.note)}</span>` : ""),
  );

  const actions = i.actions.length
    ? i.actions
        .map(
          (a, n) => `<div style="padding:12px 0;border-bottom:1px solid #f1f1f1;">
        <div style="font-size:12px;color:#6b7280;">${pill(PRIO_LABEL[a.priority], PRIO_LEVEL[a.priority])} &nbsp;<b style="color:#111;">For ${esc(a.forCompany || r.ownName)}</b></div>
        <div style="font-size:15px;font-weight:700;margin-top:6px;line-height:1.4;">${n + 1}. ${esc(a.action)}</div>
        ${a.why ? `<div style="font-size:13px;color:#374151;margin-top:4px;line-height:1.45;">${esc(a.why)}</div>` : ""}
        ${a.source || a.howToUse ? sourceHtml(a.source, a.howToUse) : a.basedOn ? `<div style="font-size:12px;color:#9ca3af;margin-top:4px;">Based on: ${esc(a.basedOn)}</div>` : ""}
        ${linksHtml(a.links)}
        ${extra.buttons?.[n] || ""}
      </div>`,
        )
        .join("")
    : `<span style="color:#9ca3af;font-size:13px;">No action this week.</span>`;

  const insights = i.insights.length
    ? i.insights
        .map(
          (x) => `<div style="padding:10px 0;border-bottom:1px solid #f1f1f1;">
        <div style="font-size:14px;font-weight:700;">${esc(x.title)}</div>
        <div style="font-size:13px;color:#374151;margin-top:3px;line-height:1.45;">${esc(x.detail)}</div>
        ${x.companies.length ? `<div style="font-size:12px;color:#9ca3af;margin-top:3px;">${esc(x.companies.join(" · "))}</div>` : ""}
      </div>`,
        )
        .join("")
    : "";

  const engage = i.engage.length
    ? i.engage
        .map(
          (e) => `<div style="padding:10px 0;border-bottom:1px solid #f1f1f1;">
        <div style="font-size:13px;"><b>${esc(e.company)}</b> — <span style="color:#6b7280;">“${esc(e.post)}${e.post.length >= 160 ? "…" : ""}”</span></div>
        <div style="font-size:13px;margin-top:4px;">→ ${esc(e.how)}</div>
        ${e.url ? `<a href="${esc(e.url)}" style="font-size:12px;color:#FE1B04;">Open the post</a>` : ""}
      </div>`,
        )
        .join("")
    : "";

  const ideas = i.postIdeas.length
    ? i.postIdeas
        .map(
          (p) => `<div style="padding:10px 0;border-bottom:1px solid #f1f1f1;">
        <div style="font-size:12px;color:#6b7280;">For <b style="color:#111;">${esc(p.forCompany)}</b></div>
        <div style="font-size:14px;font-weight:700;margin-top:3px;">“${esc(p.hook)}”</div>
        <div style="font-size:13px;color:#374151;margin-top:3px;">${esc(p.angle)}</div>
      </div>`,
        )
        .join("")
    : "";

  const watch = i.watch.length
    ? i.watch.map((w) => `<div style="padding:6px 0;font-size:13px;"><b>${esc(w.company)}</b> — ${esc(w.signal)}</div>`).join("")
    : "";

  const body =
    head +
    kpis([
      { label: "Actions", value: String(i.actions.length), hint: `${high} high priority`, level: high ? "critical" : "ok" },
      { label: "Posts analysed", value: fmt(c.week.published), hint: "published this week" },
      { label: "Competitors", value: String(c.companies.competitors) },
      { label: "Partners", value: String(c.companies.partners) },
    ]) +
    section("Actions for this week", actions) +
    (insights ? section("What they are doing", insights) : "") +
    (engage ? section("Partner & competitor posts to engage with", engage) : "") +
    (ideas ? section("Post ideas for our companies", ideas) : "") +
    (watch ? section("Keep an eye on", watch) : "") +
    `<div style="padding:12px 24px;font-size:11px;color:#9ca3af;border-bottom:1px solid #eee;">${r.source.ai ? `Written by Intelligence (Cloudflare Workers AI · ${esc(r.source.model || "")}) from the numbers in the Competitive report. Check before acting.` : "Rule-based actions — Intelligence was not available for this run."}</div>`;

  return page({
    kind: "intelligence",
    title: "Social Intelligence Report",
    subtitle: `Insights and actions from competitors & partners — week to ${r.dayShort}`,
    body,
    cta: { href: `${SITE}/api/report/ops?kind=competitive`, label: "See the full Competitive report" },
  });
}

export function intelligenceSubject(_r: IntelligenceReport, workspace?: string): string {
  return socialSubject(workspace, "Intelligence report");
}
