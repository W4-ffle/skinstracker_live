import { useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { itemSearch } from "../../../lib/api";
import { Loading } from "../../components/ui/Loading";
import { ErrorState } from "../../components/ui/ErrorState";

export function ItemSearch(props: {
  onSelect: (csfloatId: string) => void;
  placeholder?: string;
  overlayPlaceholder?: string;
}) {
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(20);
  const [open, setOpen] = useState(false);

  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [results, setResults] = useState<Array<{ csfloat_id: string }>>([]);

  const canSearch = useMemo(() => q.trim().length >= 2, [q]);

  const inputPlaceholder = props.placeholder ?? "Search items...";
  const overlayInputPlaceholder =
    props.overlayPlaceholder ?? 'Search: "2020 RMR Legends" or "Avalanche"';

  useEffect(() => {
    let cancelled = false;

    async function run() {
      if (!open) return;

      if (!canSearch) {
        setResults([]);
        setErr(null);
        return;
      }

      setLoading(true);
      setErr(null);
      try {
        const r = await itemSearch(q.trim(), limit);
        if (!cancelled) setResults(r.results ?? []);
      } catch (e) {
        if (!cancelled) setErr(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    const t = setTimeout(run, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [q, limit, canSearch, open]);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open]);

  const overlay = open
    ? createPortal(
        <div className="search-overlay" role="dialog" aria-modal="true">
          <div className="search-backdrop" onClick={() => setOpen(false)} />

          <div className="search-panel">
            <div style={{ display: "grid", gap: 10 }}>
              <input
                autoFocus
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder={overlayInputPlaceholder}
                style={{
                  width: "100%",
                  padding: "10px 12px",
                  borderRadius: 12,
                  border: "1px solid rgba(255,255,255,0.10)",
                  outline: "none",
                  background: "rgba(255,255,255,0.03)",
                  color: "rgba(231,238,252,0.95)",
                }}
              />

              <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                <span className="muted" style={{ fontSize: 12 }}>
                  Limit
                </span>
                <input
                  type="number"
                  value={limit}
                  min={1}
                  max={200}
                  onChange={(e) => setLimit(Number(e.target.value))}
                  style={{
                    width: 90,
                    padding: "8px 10px",
                    borderRadius: 12,
                    border: "1px solid rgba(255,255,255,0.10)",
                    outline: "none",
                    background: "rgba(255,255,255,0.03)",
                    color: "rgba(231,238,252,0.95)",
                  }}
                />
                <span className="muted" style={{ fontSize: 12 }}>
                  (type ≥ 2 chars)
                </span>

                <button
                  onClick={() => setOpen(false)}
                  style={{
                    marginLeft: "auto",
                    padding: "8px 10px",
                    borderRadius: 12,
                    border: "1px solid rgba(255,255,255,0.10)",
                    background: "rgba(255,255,255,0.02)",
                    color: "rgba(231,238,252,0.95)",
                    cursor: "pointer",
                  }}
                >
                  close
                </button>
              </div>

              {loading && <Loading label="Searching..." />}
              {err != null && (
                <ErrorState
                  title="Search failed"
                  error={err}
                  hint="Check CORS + API availability."
                />
              )}

              {!loading && !err && results.length > 0 && (
                <div className="search-results">
                  {results.map((r) => (
                    <button
                      key={r.csfloat_id}
                      onClick={() => {
                        props.onSelect(r.csfloat_id);
                        setOpen(false);
                      }}
                      style={{
                        textAlign: "left",
                        padding: "10px 12px",
                        borderRadius: 12,
                        border: "1px solid rgba(255,255,255,0.08)",
                        background: "rgba(255,255,255,0.02)",
                        cursor: "pointer",
                        color: "rgba(231,238,252,0.95)",
                        width: "100%",
                      }}
                    >
                      {r.csfloat_id}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>,
        document.body
      )
    : null;

  return (
    <>
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => setOpen(true)}
        placeholder={inputPlaceholder}
        style={{
          width: "100%",
          padding: "10px 12px",
          borderRadius: 12,
          border: "1px solid rgba(255,255,255,0.10)",
          outline: "none",
          background: "rgba(255,255,255,0.03)",
          color: "rgba(231,238,252,0.95)",
        }}
      />

      {overlay}
    </>
  );
}
