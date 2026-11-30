"use client";

/**
 * Collected and Posted pages (v4.88.0).
 *
 * Collected = did OUR collector read each company (14-day grid; striped = a
 * gap in our data, our job to fix). Posted = what each company published,
 * judged only on companies we read; the ones we could not read sit apart as
 * "unknown" and are never called silent.
 */
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { AlertTriangle, Loader2 } from "lucide-react";

type DayState = "read" | "failed" | "notread";
type Row = {
  id: string;
  name: string;
  clientType: string;
  days: Array<{ key: string; state: DayState; posts: number }>;
  readDays: number;
  currentGap: number;
  lastReadKey: string | null;
  lastError: string | null;
  collected: "ok" | "gap" | "never";
  postsInWindow: number;
  lastPostKey: string | null;
  daysSinceLastPost: number | null;
  posted: "posting" | "slowing" | "silent" | "unknown";
};
type Data = { dayKeys: string[]; rows: Row[] };

const TYPE_LABEL: Record<string, string> = {
  CAMPAIGN: "Campaign",
  INTERNAL: "Internal",
  CLIENT: "Clients",
  PARTNER: "Partners",
  PROSPECT: "Prospects",
  COMPETITION: "Competition",
  COMPANY: "Companies",
  RECYCLED: "Recycled",
};
const HATCH = "repeating-linear-gradient(45deg,#FEE4E2 0 5px,#F97066 5px 8px)";

function useGrid() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/tracking/grid")
      .then((r) => r.json())
      .then((j) => {
        if (!live) return;
        if (j?.success) setData(j.data);
        else setError(j?.error || "Could not load");
      })
      .catch(() => live && setError("Could not load"));
    return () => {
      live = false;
    };
  }, []);
  return { data, error };
}

function useCategory(rows: Row[]) {
  const [cat, setCat] = useState<string>("ALL");
  const cats = useMemo(() => {
    const seen = new Map<string, number>();
    for (const r of rows) seen.set(r.clientType, (seen.get(r.clientType) ?? 0) + 1);
    return [...seen.entries()].sort((a, b) => b[1] - a[1]);
  }, [rows]);
  const shown = cat === "ALL" ? rows : rows.filter((r) => r.clientType === cat);
  const tabs = (
    <div className="flex flex-wrap gap-2">
      {[["ALL", rows.length] as [string, number], ...cats].map(([k, n]) => (
        <button
          key={k}
          type="button"
          onClick={() => setCat(k)}
          className={`px-3 py-1.5 rounded-lg text-sm border ${cat === k ? "bg-gray-900 text-white border-gray-900" : "bg-white text-gray-700 border-gray-200 hover:border-gray-400"}`}
        >
          {k === "ALL" ? "All" : TYPE_LABEL[k] ?? k} <span className="opacity-60">{n}</span>
        </button>
      ))}
    </div>
  );
  return { shown, tabs };
}

function dayLabel(key: string) {
  return String(Number(key.slice(8, 10)));
}
function shortDate(key: string | null) {
  if (!key) return "never";
  return new Date(key + "T12:00:00Z").toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function Shell({ eyebrow, title, children }: { eyebrow: string; title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-5">
      <div>
        <div className="text-xs tracking-wide text-gray-500 uppercase">{eyebrow}</div>
        <h1 className="text-2xl font-semibold text-gray-900 mt-1">{title}</h1>
      </div>
      {children}
    </div>
  );
}

function Loading({ error }: { error: string | null }) {
  return (
    <div className="flex items-center gap-2 text-gray-500 py-10">
      {error ? <AlertTriangle size={16} className="text-red-600" /> : <Loader2 size={16} className="animate-spin" />}
      {error ?? "Loading…"}
    </div>
  );
}

// ─── Collected ────────────────────────────────────────────────────────────────

export function CollectedView() {
  const { data, error } = useGrid();
  const { shown, tabs } = useCategory(data?.rows ?? []);
  if (!data) return <Loading error={error} />;
  const gaps = shown.filter((r) => r.collected !== "ok");
  const sorted = [...gaps, ...shown.filter((r) => r.collected === "ok")];
  return (
    <Shell
      eyebrow="Collected · last 14 days · did our collector read each company?"
      title={gaps.length === 0 ? `All ${shown.length} companies read. No gaps.` : `${shown.length - gaps.length} of ${shown.length} companies read. ${gaps.length} with a gap.`}
    >
      {tabs}
      <div className="flex flex-wrap gap-5 text-sm text-gray-700">
        <span className="flex items-center gap-2"><span className="w-5 h-5 rounded bg-gray-900 text-white text-[11px] inline-flex items-center justify-center">2</span>Read, posts found</span>
        <span className="flex items-center gap-2"><span className="w-5 h-5 rounded bg-white border border-gray-300 inline-block" />Read, nothing new that day</span>
        <span className="flex items-center gap-2"><span className="w-5 h-5 rounded inline-block" style={{ background: HATCH }} />Not read: a gap in our data (our side)</span>
      </div>

      {gaps.length > 0 && (
        <div className="rounded-xl bg-gray-900 text-white px-5 py-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-semibold">Our side: {gaps.length} {gaps.length === 1 ? "company" : "companies"} not read</div>
            <div className="text-sm text-gray-400">Until it is fixed, Posted shows them as &ldquo;unknown&rdquo;, never as silent.</div>
          </div>
          <Link href="/errors" className="bg-red-600 hover:bg-red-700 text-white text-sm font-medium px-4 py-2 rounded-lg">Fix collection</Link>
        </div>
      )}

      <div className="bg-white border border-gray-200 rounded-xl p-4 overflow-x-auto">
        <table className="text-sm border-separate" style={{ borderSpacing: "4px" }}>
          <thead>
            <tr className="text-xs text-gray-500">
              <th className="text-left font-normal pr-3 min-w-[170px]">Company</th>
              {data.dayKeys.map((k) => (
                <th key={k} className="font-normal w-9">{dayLabel(k)}</th>
              ))}
              <th className="text-left font-normal pl-3 min-w-[220px]">Status</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((r) => (
              <tr key={r.id}>
                <td className="pr-3 font-medium text-gray-900 whitespace-nowrap">
                  <Link href={`/clients/${r.id}`} className="hover:text-red-600">{r.name}</Link>
                </td>
                {r.days.map((d) => (
                  <td key={d.key}>
                    {d.state === "read" ? (
                      d.posts > 0 ? (
                        <span title={`${d.key}: read, ${d.posts} post(s)`} className="w-8 h-8 rounded-md bg-gray-900 text-white text-xs font-medium inline-flex items-center justify-center">{d.posts}</span>
                      ) : (
                        <span title={`${d.key}: read, no post`} className="w-8 h-8 rounded-md bg-white border border-gray-300 inline-block" />
                      )
                    ) : (
                      <span title={`${d.key}: ${d.state === "failed" ? "collection failed" : "not read"}`} className="w-8 h-8 rounded-md inline-block" style={{ background: HATCH }} />
                    )}
                  </td>
                ))}
                <td className="pl-3 text-xs">
                  {r.collected === "ok" ? (
                    <span className="text-emerald-700 font-medium">Read · last {shortDate(r.lastReadKey)}</span>
                  ) : (
                    <div>
                      <div className="text-red-700 font-medium">
                        {r.collected === "never" ? "Not read in 14 days" : `Gap: ${r.currentGap} days`}
                      </div>
                      {r.lastError && <div className="text-gray-500 truncate max-w-[260px]" title={r.lastError}>{r.lastError}</div>}
                    </div>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Shell>
  );
}

// ─── Posted ───────────────────────────────────────────────────────────────────

const GROUPS: Array<{ key: Row["posted"]; label: string; hint: string; head: string }> = [
  { key: "posting", label: "Posting", hint: "Posted in the last 14 days", head: "bg-emerald-50 text-emerald-800" },
  { key: "slowing", label: "Slowing down", hint: "Last post 15–30 days ago", head: "bg-amber-50 text-amber-800" },
  { key: "silent", label: "Silent", hint: "No post for 30+ days — their side", head: "bg-orange-100 text-orange-900" },
];

export function PostedView() {
  const { data, error } = useGrid();
  const { shown, tabs } = useCategory(data?.rows ?? []);
  if (!data) return <Loading error={error} />;
  const known = shown.filter((r) => r.posted !== "unknown");
  const unknown = shown.filter((r) => r.posted === "unknown");
  const posts = known.reduce((s, r) => s + r.postsInWindow, 0);
  return (
    <Shell
      eyebrow="Posted · last 14 days · what the companies actually published"
      title={`${posts} posts from ${known.length} companies we read`}
    >
      {tabs}
      <p className="text-sm text-gray-600">Only companies our collector read are judged here. If a company shows as silent, they really did not post.</p>
      <div className="grid gap-4 md:grid-cols-3">
        {GROUPS.map((g) => {
          const list = known
            .filter((r) => r.posted === g.key)
            .sort((a, b) => (g.key === "posting" ? b.postsInWindow - a.postsInWindow : (a.daysSinceLastPost ?? 9999) - (b.daysSinceLastPost ?? 9999)));
          return (
            <div key={g.key} className="bg-white border border-gray-200 rounded-xl overflow-hidden">
              <div className={`px-4 py-3 flex justify-between font-semibold ${g.head}`}>
                <span>{g.label}</span>
                <span>{list.length}</span>
              </div>
              <div className="px-4 pt-1 pb-3 text-xs text-gray-500">{g.hint}</div>
              <ul className="px-4 pb-3 text-sm divide-y divide-gray-100">
                {list.length === 0 && <li className="py-2 text-gray-400">None</li>}
                {list.map((r) => (
                  <li key={r.id} className="py-2 flex justify-between gap-3">
                    <Link href={`/clients/${r.id}`} className="font-medium text-gray-900 hover:text-red-600 truncate">{r.name}</Link>
                    <span className="text-gray-500 whitespace-nowrap">
                      {g.key === "posting"
                        ? `${r.postsInWindow} post${r.postsInWindow === 1 ? "" : "s"}`
                        : r.lastPostKey
                          ? `last post ${r.daysSinceLastPost} days ago`
                          : "never posted"}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {unknown.length > 0 && (
        <div className="rounded-xl border-2 border-dashed border-red-300 bg-white px-5 py-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="font-semibold text-red-700">Unknown: {unknown.length} {unknown.length === 1 ? "company" : "companies"} we could not read</div>
              <div className="text-sm text-gray-600">We don&rsquo;t know if they posted. That is our side, not theirs.</div>
            </div>
            <Link href="/collected" className="text-sm font-medium text-red-700 hover:underline">See the gaps in Collected →</Link>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {unknown.map((r) => (
              <span key={r.id} className="text-sm px-3 py-1 rounded-lg bg-red-50 text-red-800">{r.name}</span>
            ))}
          </div>
        </div>
      )}
    </Shell>
  );
}
