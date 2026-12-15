"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, XCircle, MinusCircle, RefreshCw, Loader2 } from "lucide-react";
import type { Tile } from "@/lib/settings/connection-health-core";

/**
 * v4.97.0 — Settings → "Connection status": a BIG green check when a
 * connection really works, a BIG red cross when it does not (Olivier,
 * 2026-12-11). Verdicts: /api/settings/connection-health.
 */
export function ConnectionHealthCard({ reloadKey = 0 }: { reloadKey?: number }) {
  const [tiles, setTiles] = useState<Tile[] | null>(null);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const r = await fetch("/api/settings/connection-health", { cache: "no-store" });
      const j = await r.json().catch(() => null);
      if (!j?.success) throw new Error(j?.error || `HTTP ${r.status}`);
      setTiles(j.data.tiles);
      setCheckedAt(j.data.checkedAt);
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Check failed");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(); }, [load, reloadKey]);

  return (
    <div className="bg-white rounded-xl border border-gray-200 overflow-hidden mb-6">
      <div className="px-4 py-3 border-b border-gray-100 bg-gray-50 flex items-center justify-between gap-3">
        <div>
          <div className="text-sm font-semibold text-gray-900">Connection status</div>
          <div className="text-xs text-gray-500 mt-0.5">
            Green only when posts were really collected from that network in the last 48 h.
            {checkedAt && <> Checked {new Date(checkedAt).toLocaleTimeString()}.</>}
          </div>
        </div>
        <button
          onClick={() => void load()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-300 rounded-lg hover:bg-gray-50 disabled:opacity-50 shrink-0"
        >
          {loading ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
          Check now
        </button>
      </div>

      {err && <div className="px-4 py-4 text-sm text-red-700">Could not check the connections: {err}</div>}
      {!tiles && !err && (
        <div className="px-4 py-6 text-sm text-gray-500 inline-flex items-center gap-2">
          <Loader2 size={14} className="animate-spin" /> Checking…
        </div>
      )}

      {tiles && (
        <div className="grid gap-0 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-gray-100">
          {tiles.map((t) => (
            <TileView key={t.key} t={t} />
          ))}
        </div>
      )}
    </div>
  );
}

function TileView({ t }: { t: Tile }) {
  const ok = t.verdict === "ok";
  const fail = t.verdict === "fail";
  const tone = ok ? "bg-green-50" : fail ? "bg-red-50" : "bg-gray-50";
  return (
    <div className={`p-5 ${tone}`} data-testid={`conn-${t.key}`} data-verdict={t.verdict}>
      <div className="flex items-center gap-3 mb-3">
        {ok ? (
          <CheckCircle2 size={56} strokeWidth={2.5} className="text-green-600 shrink-0" aria-label="Working" />
        ) : fail ? (
          <XCircle size={56} strokeWidth={2.5} className="text-red-600 shrink-0" aria-label="Not working" />
        ) : (
          <MinusCircle size={56} strokeWidth={2} className="text-gray-400 shrink-0" aria-label="Not used" />
        )}
        <div>
          <div className="text-lg font-bold text-gray-900">{t.label}</div>
          <div className={`text-sm font-semibold ${ok ? "text-green-700" : fail ? "text-red-700" : "text-gray-500"}`}>
            {ok ? "WORKING" : fail ? "NOT WORKING" : "NOT USED"}
          </div>
        </div>
      </div>
      <div className={`text-sm mb-2 ${fail ? "text-red-800" : "text-gray-800"}`}>{t.headline}</div>
      {t.facts.length > 0 && (
        <ul className="text-xs text-gray-600 space-y-0.5 mb-2">
          {t.facts.map((f) => <li key={f}>· {f}</li>)}
        </ul>
      )}
      {fail && t.reasons.length > 0 && (
        <div className="text-xs text-red-800 mb-2">
          <div className="font-semibold">Why</div>
          <ul className="space-y-0.5">{t.reasons.map((r) => <li key={r}>✗ {r}</li>)}</ul>
        </div>
      )}
      {fail && t.fix && (
        <div className="text-xs text-gray-800 bg-white border border-red-200 rounded-lg px-2.5 py-2">
          <strong>To fix:</strong> {t.fix}
        </div>
      )}
    </div>
  );
}
