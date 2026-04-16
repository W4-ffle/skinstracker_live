import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useLocation } from "react-router-dom";
import { itemSearch, healthDeep, type DeepHealth } from "../../../lib/api";
import { Loading } from "../ui/Loading";
import { ErrorState } from "../ui/ErrorState";
import { Tooltip } from "../ui/Tooltip";

type Result = { csfloat_id: string };

type DropdownPos = {
  top: number;
  left: number;
  width: number;
};

type ServiceState = "online" | "updating" | "offline";

function stateToBadgeStyle(state: ServiceState) {
  if (state === "online") {
    return {
      border: "rgba(0,220,140,0.35)",
      bg: "rgba(0,220,140,0.12)",
      color: "rgba(140,255,215,0.95)",
    };
  }
  if (state === "updating") {
    return {
      border: "rgba(255,180,60,0.35)",
      bg: "rgba(255,180,60,0.10)",
      color: "rgba(255,230,190,0.95)",
    };
  }
  return {
    border: "rgba(255,80,80,0.35)",
    bg: "rgba(255,80,80,0.12)",
    color: "rgba(255,220,220,0.95)",
  };
}

function computeState(h: DeepHealth): ServiceState {
  if (!h.ok) return "offline";
  if (h.mongo_ok && h.history_ok && h.history_has_docs) return "online";
  return "updating";
}

function stateLabel(state: ServiceState) {
  if (state === "online") return "Online";
  if (state === "updating") return "Updating";
  return "Offline";
}

export function Navbar() {
  const navigate = useNavigate();
  const location = useLocation();

  const [q, setQ] = useState("");

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [results, setResults] = useState<Result[]>([]);

  const canSearch = useMemo(() => q.trim().length >= 2, [q]);
  const errMsg = err instanceof Error ? err.message : err ? String(err) : null;

  const anchorRef = useRef<HTMLDivElement | null>(null);
  const [pos, setPos] = useState<DropdownPos | null>(null);

  const [svcState, setSvcState] = useState<ServiceState>("offline");
  const [svcDetail, setSvcDetail] = useState<string>("");

  function computePos() {
    const el = anchorRef.current;
    if (!el) return;

    const r = el.getBoundingClientRect();
    setPos({
      top: r.bottom + window.scrollY + 8,
      left: r.left + window.scrollX,
      width: r.width,
    });
  }

  async function runSearch(nextQ: string) {
    const query = nextQ.trim();
    setQ(nextQ);

    if (query.length < 2) {
      setResults([]);
      setErr(null);
      setOpen(false);
      return;
    }

    setOpen(true);
    setLoading(true);
    setErr(null);

    computePos();

    try {
      const r = await itemSearch(query, 6);
      setResults(r.results ?? []);
    } catch (e) {
      setErr(e);
      setResults([]);
    } finally {
      setLoading(false);
    }
  }

  function onPick(id: string) {
    setOpen(false);
    setResults([]);
    setErr(null);
    navigate(`/items/${encodeURIComponent(id)}`);
  }

  useEffect(() => {
    setOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!open) return;

    computePos();

    const onScroll = () => computePos();
    const onResize = () => computePos();

    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);

    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;

    function onDocDown(e: MouseEvent) {
      const target = e.target as Node | null;
      const anchor = anchorRef.current;
      const dropdown = document.getElementById("st-search-dropdown");

      if (anchor && target && anchor.contains(target)) return;
      if (dropdown && target && dropdown.contains(target)) return;

      setOpen(false);
    }

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", onDocDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDocDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const debounceRef = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    let timer: number | null = null;

    async function poll() {
      try {
        const h = await healthDeep();
        const next = computeState(h);

        if (!cancelled) {
          setSvcState(next);
          setSvcDetail(
            next === "online"
              ? "All systems nominal."
              : next === "updating"
                ? "API is up; data is syncing / ingesting."
                : "Service reported not OK.",
          );
        }
      } catch (e) {
        if (!cancelled) {
          setSvcState("offline");
          setSvcDetail(e instanceof Error ? e.message : String(e));
        }
      } finally {
        if (!cancelled) timer = window.setTimeout(poll, 15_000);
      }
    }

    poll();

    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, []);

  const dropdown =
    open && pos
      ? createPortal(
          <div
            id="st-search-dropdown"
            style={{
              position: "absolute",
              top: pos.top,
              left: pos.left,
              width: pos.width,
              zIndex: 999999,
              borderRadius: 14,
              border: "1px solid rgba(255,255,255,0.10)",
              background: "rgba(10,14,22,0.98)",
              boxShadow: "0 12px 40px rgba(0,0,0,0.45)",
              overflow: "hidden",
            }}
          >
            <div style={{ maxHeight: 360, overflowY: "auto", padding: 10 }}>
              {loading && <Loading label="Searching..." />}
              {errMsg && <ErrorState title="Search failed" error={errMsg} />}

              {!loading && !err && results.length === 0 && (
                <div className="muted" style={{ fontSize: 12, padding: 6 }}>
                  {canSearch ? "No results" : "Type 2+ characters"}
                </div>
              )}

              {!loading && !err && results.length > 0 && (
                <div style={{ display: "grid", gap: 8 }}>
                  {results.map((r) => (
                    <button
                      key={r.csfloat_id}
                      onClick={() => onPick(r.csfloat_id)}
                      style={{
                        textAlign: "left",
                        padding: "10px 12px",
                        borderRadius: 12,
                        border: "1px solid rgba(255,255,255,0.08)",
                        background: "rgba(255,255,255,0.02)",
                        cursor: "pointer",
                        color: "rgba(231,238,252,0.95)",
                      }}
                    >
                      {r.csfloat_id}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  const badge = stateToBadgeStyle(svcState);
  const tooltip = (
    <div style={{ display: "grid", gap: 6 }}>
      <div style={{ fontWeight: 850 }}>skinstracker.live</div>
      <div className="muted" style={{ opacity: 0.95 }}>
        Status: <span style={{ fontWeight: 850 }}>{stateLabel(svcState)}</span>
        {svcDetail ? (
          <>
            <div style={{ marginTop: 6, opacity: 0.9 }}>{svcDetail}</div>
          </>
        ) : null}
      </div>
    </div>
  );

  const disclaimerTooltip = (
    <div style={{ display: "grid", gap: 8, zIndex: 999999 }}>
      <div style={{ fontWeight: 850, fontSize: 14 }}>Disclaimer</div>

      <div
        className="muted"
        style={{ opacity: 0.95, fontSize: 13, lineHeight: 1.45 }}
      >
        Forecasts and analytics are for research/educational use only, not
        financial advice. Market behaviour is uncertain and predictions may be
        inaccurate.
      </div>
    </div>
  );

  return (
    <div className="navbar">
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div style={{ fontWeight: 800 }}></div>

        <div
          ref={anchorRef}
          style={{
            position: "relative",
            minWidth: 420,
            maxWidth: 640,
            width: "45vw",
          }}
        >
          <input
            value={q}
            onChange={(e) => {
              const v = e.target.value;
              setQ(v);

              if (debounceRef.current) window.clearTimeout(debounceRef.current);
              debounceRef.current = window.setTimeout(() => runSearch(v), 250);
            }}
            onFocus={() => {
              if (canSearch) {
                setOpen(true);
                computePos();
              }
            }}
            placeholder='Search items… e.g. "Asiimov"'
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

          {dropdown}
        </div>
      </div>

      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
        }}
      >
        <Tooltip side="bottom" maxWidth={260} label={disclaimerTooltip}>
          <span
            style={{
              cursor: "help",
              padding: "4px 8px",
              borderRadius: 999,
              border: "1px solid rgba(255,255,255,0.12)",
              background: "rgba(255,255,255,0.04)",
              color: "rgba(231,238,252,0.85)",
              fontSize: 16,
              fontWeight: 800,
              userSelect: "none",
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 32,
              height: 32,
            }}
          >
            ?
          </span>
        </Tooltip>

        <Tooltip side="bottom" maxWidth={140} label={tooltip}>
          <span style={{ cursor: "help" }}>
            <span
              style={{
                padding: "6px 10px",
                borderRadius: 999,
                border: `1px solid ${badge.border}`,
                background: badge.bg,
                color: badge.color,
                fontSize: 12,
                fontWeight: 400,
                letterSpacing: 0.2,
                userSelect: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: 8,
              }}
            >
              skinstracker.live
            </span>
          </span>
        </Tooltip>
      </div>
    </div>
  );
}
