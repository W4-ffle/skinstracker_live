import {
  Component,
  type CSSProperties,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { NavLink } from "react-router-dom";
import { alertsLatest, itemIcons } from "../../../lib/api";
import { Card } from "../../components/ui/Card";
import { Loading } from "../../components/ui/Loading";
import { ErrorState } from "../../components/ui/ErrorState";
import { fmtInt } from "../../../lib/fmt";
import { Tooltip } from "../../components/ui/Tooltip";

class AlertsErrorBoundary extends Component<
  { children: ReactNode },
  { error: unknown }
> {
  state = { error: null as unknown };

  static getDerivedStateFromError(error: unknown) {
    return { error };
  }

  componentDidCatch(error: unknown) {
    console.error("AlertsPage crashed:", error);
  }

  render() {
    if (this.state.error) {
      const msg =
        this.state.error instanceof Error
          ? this.state.error.message
          : String(this.state.error);

      return (
        <div className="page">
          <ErrorState
            title="Market Signals page crashed"
            error={msg}
            hint="Open DevTools Console for the full stack trace."
          />
        </div>
      );
    }

    return this.props.children;
  }
}

type AlertChange = {
  field: "price" | "quantity" | string;
  prev?: number | null;
  cur?: number | null;
  abs_change?: number | null;
  pct_change?: number | null;
};

type AlertItem = {
  csfloat_id: string;
  hour?: string;

  field?: string;
  prev?: number | null;
  cur?: number | null;
  abs_change?: number | null;
  pct_change?: number | null;

  q_prev?: number | null;
  q_cur?: number | null;

  detected_at?: string;
  confidence?: "high" | "med" | "low" | string;
  severity?: "high" | "med" | "low" | string;
  liquidity?: "ok" | "low" | string;
  reasons?: string[];

  changes?: AlertChange[];
};

type SortKey = "ranked" | "abs_eur_desc" | "pct_desc" | "detected_desc";

function errToString(e: unknown) {
  if (e instanceof Error) return e.message;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

function fmtPct(p: number | null | undefined) {
  if (typeof p !== "number" || !Number.isFinite(p)) return "-";
  const v = p * 100;
  const sign = v > 0 ? "+" : "";
  return `${sign}${v.toFixed(2)}%`;
}

function fmtMoneyFromCents(cents: number | null | undefined) {
  if (typeof cents !== "number" || !Number.isFinite(cents)) return "-";
  const euros = cents / 100;
  return euros.toLocaleString(undefined, {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
  });
}

function fmtMaybeInt(v: number | null | undefined) {
  if (typeof v !== "number" || !Number.isFinite(v)) return "-";
  return fmtInt(v);
}

function pillStyle(kind: "ok" | "warn" | "bad" | "neutral") {
  if (kind === "ok")
    return {
      border: "rgba(0,220,140,0.38)",
      bg: "rgba(0,220,140,0.14)",
      color: "rgba(170,255,230,0.98)",
    };
  if (kind === "warn")
    return {
      border: "rgba(255,180,60,0.40)",
      bg: "rgba(255,180,60,0.14)",
      color: "rgba(255,235,200,0.98)",
    };
  if (kind === "bad")
    return {
      border: "rgba(255,80,80,0.40)",
      bg: "rgba(255,80,80,0.14)",
      color: "rgba(255,230,230,0.98)",
    };
  return {
    border: "rgba(255,255,255,0.16)",
    bg: "rgba(255,255,255,0.07)",
    color: "rgba(231,238,252,0.95)",
  };
}

function Pill(props: {
  label: string;
  kind?: "ok" | "warn" | "bad" | "neutral";
}) {
  const k = props.kind ?? "neutral";
  const s = pillStyle(k);
  return (
    <span
      style={{
        padding: "4px 10px",
        borderRadius: 999,
        border: `1px solid ${s.border}`,
        background: s.bg,
        color: s.color,
        fontSize: 12,
        fontWeight: 900,
        letterSpacing: 0.3,
        textTransform: "uppercase",
        whiteSpace: "nowrap",
      }}
    >
      {props.label}
    </span>
  );
}

function tooltipBlock(
  title: string,
  whatSentence: string,
  interpretation: string
) {
  return (
    <div style={{ display: "grid", gap: 6, lineHeight: 1.25 }}>
      <div style={{ fontWeight: 850 }}>{title}</div>

      <div className="muted" style={{ opacity: 0.95 }}>
        <span style={{ fontStyle: "italic" }}>{whatSentence}</span>
      </div>

      <div className="muted" style={{ opacity: 0.95 }}>
        <span style={{ fontWeight: 850 }}>Interpretation:</span>{" "}
        <span>{interpretation}</span>
      </div>
    </div>
  );
}

function severityKind(sev?: string) {
  if (sev === "high") return "bad";
  if (sev === "med") return "warn";
  if (sev === "low") return "neutral";
  return "neutral";
}

function confidenceKind(c?: string) {
  if (c === "high") return "ok";
  if (c === "med") return "warn";
  if (c === "low") return "bad";
  return "neutral";
}

function liquidityKind(liq?: string) {
  if (liq === "ok") return "ok";
  if (liq === "low") return "warn";
  return "neutral";
}

function fieldKind(field: string) {
  if (field === "price") return "ok";
  if (field === "quantity") return "warn";
  return "neutral";
}

function severityTooltip(sev: string) {
  if (sev === "high")
    return tooltipBlock(
      "Severity",
      "Magnitude label for the detected move vs your thresholds.",
      "Large move → higher priority."
    );

  if (sev === "med")
    return tooltipBlock(
      "Severity",
      "Magnitude label for the detected move vs your thresholds.",
      "Notable move → worth reviewing."
    );

  if (sev === "low")
    return tooltipBlock(
      "Severity",
      "Magnitude label for the detected move vs your thresholds.",
      "Small move → mostly informational."
    );

  return tooltipBlock(
    "Severity",
    "Magnitude label for the detected move vs your thresholds.",
    "Higher severity means a bigger move."
  );
}

function confidenceTooltip(conf: string) {
  if (conf === "high")
    return tooltipBlock(
      "Confidence",
      "Reliability label for how likely this is a real market move (not noise).",
      "High confidence → fewer false positives."
    );

  if (conf === "med")
    return tooltipBlock(
      "Confidence",
      "Reliability label for how likely this is a real market move (not noise).",
      "Medium confidence → verify context."
    );

  if (conf === "low")
    return tooltipBlock(
      "Confidence",
      "Reliability label for how likely this is a real market move (not noise).",
      "Low confidence → may be noise / thin trading."
    );

  return tooltipBlock(
    "Confidence",
    "Reliability label for how likely this is a real market move (not noise).",
    "Higher confidence means fewer false positives."
  );
}

function liquidityTooltip(liq: string) {
  if (liq === "ok")
    return tooltipBlock(
      "Liquidity",
      "Market-depth label based on available quantity/listings at detection time.",
      "OK liquidity → price less likely distorted by thin supply."
    );

  if (liq === "low")
    return tooltipBlock(
      "Liquidity",
      "Market-depth label based on available quantity/listings at detection time.",
      "Low liquidity → swings easier; treat cautiously."
    );

  return tooltipBlock(
    "Liquidity",
    "Market-depth label based on available quantity/listings at detection time.",
    "Lower liquidity increases volatility risk."
  );
}

function reasonTooltip(reason: string) {
  const r = String(reason || "").toUpperCase();

  if (r === "ABS_MOVE")
    return tooltipBlock(
      "ABS_MOVE",
      "Rule triggered because the raw €-cents change exceeded the minimum.",
      "Big absolute moves matter even when % change is small."
    );

  if (r === "PCT_MOVE")
    return tooltipBlock(
      "PCT_MOVE",
      "Rule triggered because the % change exceeded the configured threshold.",
      "Most meaningful when liquidity is OK."
    );

  if (r === "PCT_MOVE_LIQUID")
    return tooltipBlock(
      "PCT_MOVE_LIQUID",
      "Percent-move rule triggered on a sufficiently liquid item.",
      "More trustworthy than thin-market % spikes."
    );

  if (r === "PCT_MOVE_THIN_EXTREME")
    return tooltipBlock(
      "PCT_MOVE_THIN_EXTREME",
      "Thin-liquidity % move required an extra-high threshold to trigger.",
      "Triggers only on extreme spikes to reduce noise."
    );

  if (r === "QTY_SPIKE")
    return tooltipBlock(
      "QTY_SPIKE",
      "Rule triggered because listings/quantity changed sharply hour-over-hour.",
      "Supply shifts can precede price movement."
    );

  if (r === "QTY_ABS_AND_PCT")
    return tooltipBlock(
      "QTY_ABS_AND_PCT",
      "Quantity rule triggered because both abs and % thresholds were exceeded.",
      "Strong supply/demand change detected."
    );

  return tooltipBlock(
    r,
    "Detection rule contributed to raising this alert.",
    "More reasons generally means stronger evidence."
  );
}

function TooltipPill(props: {
  label: string;
  kind?: "ok" | "warn" | "bad" | "neutral";
  tooltip: ReactNode;
}) {
  return (
    <Tooltip side="bottom" maxWidth={120} label={props.tooltip}>
      <span style={{ cursor: "help" }}>
        <Pill label={props.label} kind={props.kind} />
      </span>
    </Tooltip>
  );
}

function coerceChanges(a: AlertItem): AlertChange[] {
  if (Array.isArray(a.changes) && a.changes.length) return a.changes;

  if (
    a.field &&
    (a.prev != null ||
      a.cur != null ||
      a.abs_change != null ||
      a.pct_change != null)
  ) {
    return [
      {
        field: a.field,
        prev: a.prev ?? null,
        cur: a.cur ?? null,
        abs_change: a.abs_change ?? null,
        pct_change: a.pct_change ?? null,
      },
    ];
  }

  if (a.q_prev != null || a.q_cur != null) {
    const prev = a.q_prev ?? null;
    const cur = a.q_cur ?? null;
    const abs =
      typeof prev === "number" && typeof cur === "number" ? cur - prev : null;
    const pct =
      typeof prev === "number" && typeof cur === "number" && prev !== 0
        ? (cur - prev) / prev
        : null;

    return [
      {
        field: "quantity",
        prev,
        cur,
        abs_change: abs,
        pct_change: pct,
      },
    ];
  }

  return [];
}

function getPriceAbsCents(a: AlertItem): number {
  const changes = coerceChanges(a);
  const price = changes.find((c) => String(c.field) === "price");
  const v = price?.abs_change;
  return typeof v === "number" && Number.isFinite(v) ? Math.abs(v) : 0;
}

function getPricePctAbs(a: AlertItem): number {
  const changes = coerceChanges(a);
  const price = changes.find((c) => String(c.field) === "price");
  const v = price?.pct_change;
  return typeof v === "number" && Number.isFinite(v) ? Math.abs(v) : 0;
}


function toggleSet(set: Set<string>, key: string, allKey = "all") {
  const next = new Set(set);

  if (key === allKey) {
    next.clear();
    next.add(allKey);
    return next;
  }

  if (next.has(allKey)) next.delete(allKey);

  if (next.has(key)) next.delete(key);
  else next.add(key);

  if (next.size === 0) next.add(allKey);

  return next;
}

function Chip(props: {
  label: string;
  active: boolean;
  onClick: () => void;
  title?: string;
}) {
  return (
    <button
      type="button"
      onClick={props.onClick}
      title={props.title}
      style={{
        padding: "5px 8px",
        borderRadius: 999,
        border: `1px solid ${
          props.active ? "rgba(120,170,255,0.35)" : "rgba(255,255,255,0.12)"
        }`,
        background: props.active
          ? "rgba(120,170,255,0.14)"
          : "rgba(255,255,255,0.04)",
        color: "rgba(231,238,252,0.96)",
        fontSize: 11,
        fontWeight: 850,
        cursor: "pointer",
        whiteSpace: "nowrap",
        userSelect: "none",
        lineHeight: 1.05,
      }}
    >
      {props.label}
    </button>
  );
}

function ChipGroup(props: {
  label: string;
  options: Array<{ key: string; label: string; tooltip?: ReactNode }>;
  value: Set<string>;
  onChange: (next: Set<string>) => void;
  allKey?: string;
}) {
  const allKey = props.allKey ?? "all";

  return (
    <div style={{ display: "grid", gap: 4, minWidth: 0 }}>
      <div
        style={{
          fontSize: 11,
          color: "rgba(231,238,252,0.90)",
          fontWeight: 850,
          lineHeight: 1,
        }}
      >
        {props.label}
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {props.options.map((o) => {
          const active = props.value.has(o.key);
          const chip = (
            <Chip
              label={o.label}
              active={active}
              onClick={() =>
                props.onChange(toggleSet(props.value, o.key, allKey))
              }
            />
          );

          return o.tooltip ? (
            <Tooltip key={o.key} side="bottom" maxWidth={150} label={o.tooltip}>
              <span style={{ cursor: "help" }}>{chip}</span>
            </Tooltip>
          ) : (
            <span key={o.key}>{chip}</span>
          );
        })}
      </div>
    </div>
  );
}


function ChangeRow(props: { change: AlertChange }) {
  const c = props.change;
  const field = String(c.field ?? "unknown");

  const isPrice = field === "price";
  const prevStr = isPrice ? fmtMoneyFromCents(c.prev) : fmtMaybeInt(c.prev);
  const curStr = isPrice ? fmtMoneyFromCents(c.cur) : fmtMaybeInt(c.cur);

  const absStr =
    typeof c.abs_change === "number"
      ? isPrice
        ? fmtMoneyFromCents(c.abs_change)
        : fmtMaybeInt(c.abs_change)
      : "-";

  const pctStr = fmtPct(c.pct_change);

  return (
    <div
      style={{
        border: "1px solid rgba(255,255,255,0.08)",
        background: "rgba(0,0,0,0.18)",
        borderRadius: 12,
        padding: 10,
        display: "grid",
        gap: 8,
      }}
    >
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 10,
          flexWrap: "wrap",
        }}
      >
        <Pill label={field} kind={fieldKind(field) as any} />

        <span className="muted" style={{ fontSize: 12 }}>
          prev
        </span>
        <span style={{ fontWeight: 850 }}>{prevStr}</span>

        <span className="muted" style={{ fontSize: 12 }}>
          →
        </span>

        <span className="muted" style={{ fontSize: 12 }}>
          cur
        </span>
        <span style={{ fontWeight: 850 }}>{curStr}</span>
      </div>

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
          gap: 8,
          fontSize: 12,
        }}
      >
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span className="muted">Abs</span>
          <span
            style={{
              fontWeight: 850,
              color:
                typeof c.abs_change === "number"
                  ? c.abs_change > 0
                    ? "rgba(140,255,215,0.95)"
                    : c.abs_change < 0
                      ? "rgba(255,220,220,0.95)"
                      : undefined
                  : undefined,
            }}
          >
            {typeof c.abs_change === "number" && c.abs_change > 0 ? "+" : ""}
            {absStr}
          </span>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span className="muted">Pct</span>
          <span
            style={{
              fontWeight: 850,
              color:
                typeof c.pct_change === "number"
                  ? c.pct_change > 0
                    ? "rgba(140,255,215,0.95)"
                    : c.pct_change < 0
                      ? "rgba(255,220,220,0.95)"
                      : undefined
                  : undefined,
            }}
          >
            {pctStr}
          </span>
        </div>
      </div>
    </div>
  );
}

const sevRank: Record<string, number> = { high: 3, med: 2, low: 1 };
const confRank: Record<string, number> = { high: 3, med: 2, low: 1 };
const liqRank: Record<string, number> = { ok: 2, low: 1 };

function magnitude(a: AlertItem) {
  const abs = getPriceAbsCents(a);
  const pct = getPricePctAbs(a);
  return abs * 10_000 + pct;
}

export function AlertsPage() {
  return (
    <AlertsErrorBoundary>
      <AlertsInner />
    </AlertsErrorBoundary>
  );
}

function AlertsInner() {
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<unknown>(null);
  const [data, setData] = useState<any>(null);

  const [icons, setIcons] = useState<Record<string, string | null>>({});
  const iconsInFlight = useRef<Set<string>>(new Set());

  const [showFilters, setShowFilters] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>("ranked");
  const [sevSet, setSevSet] = useState<Set<string>>(() => new Set(["all"]));
  const [confSet, setConfSet] = useState<Set<string>>(() => new Set(["all"]));
  const [liqSet, setLiqSet] = useState<Set<string>>(() => new Set(["all"]));
  const [reasonSet, setReasonSet] = useState<Set<string>>(
    () => new Set(["all"])
  );
  const [showAllTypes, setShowAllTypes] = useState(false);

  const PAGE_SIZE = 10;
  const [page, setPage] = useState(1);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      setLoading(true);
      setErr(null);
      try {
        const r = await alertsLatest(50);
        if (!cancelled) setData(r);
      } catch (e) {
        if (!cancelled) setErr(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    run();
    return () => {
      cancelled = true;
    };
  }, []);

  const alerts: AlertItem[] = (data?.alerts ?? []) as AlertItem[];

  const reasonCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const a of alerts) {
      const rs = Array.isArray(a.reasons) ? a.reasons : [];
      for (const r of rs) {
        const k = String(r).toUpperCase();
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
    }
    return counts;
  }, [alerts]);

  const reasonOptions = useMemo(() => {
    const entries = Array.from(reasonCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([k]) => k);

    return ["all", ...entries];
  }, [reasonCounts]);

  function clearFilters() {
    setSortKey("ranked");
    setSevSet(new Set(["all"]));
    setConfSet(new Set(["all"]));
    setLiqSet(new Set(["all"]));
    setReasonSet(new Set(["all"]));
    setShowAllTypes(false);
    setPage(1);
  }

  const alertsFilteredSorted = useMemo(() => {
    const filtered = alerts.filter((a) => {
      const sev = String(a.severity ?? "");
      const conf = String(a.confidence ?? "");
      const liq = String(a.liquidity ?? "");

      if (!sevSet.has("all") && !sevSet.has(sev)) return false;
      if (!confSet.has("all") && !confSet.has(conf)) return false;
      if (!liqSet.has("all") && !liqSet.has(liq)) return false;

      if (!reasonSet.has("all")) {
        const rs = Array.isArray(a.reasons) ? a.reasons : [];
        const upper = new Set(rs.map((x) => String(x).toUpperCase()));
        let ok = false;
        for (const r of reasonSet) {
          if (upper.has(String(r).toUpperCase())) {
            ok = true;
            break;
          }
        }
        if (!ok) return false;
      }

      return true;
    });

    const cmpRanked = (a: AlertItem, b: AlertItem) => {
      const s =
        (sevRank[String(b.severity ?? "")] ?? 0) -
        (sevRank[String(a.severity ?? "")] ?? 0);
      if (s) return s;

      const c =
        (confRank[String(b.confidence ?? "")] ?? 0) -
        (confRank[String(a.confidence ?? "")] ?? 0);
      if (c) return c;

      const l =
        (liqRank[String(b.liquidity ?? "")] ?? 0) -
        (liqRank[String(a.liquidity ?? "")] ?? 0);
      if (l) return l;

      const m = magnitude(b) - magnitude(a);
      if (m) return m;

      return String(b.detected_at ?? "").localeCompare(
        String(a.detected_at ?? "")
      );
    };

    const cmpAbsEur = (a: AlertItem, b: AlertItem) =>
      getPriceAbsCents(b) - getPriceAbsCents(a);

    const cmpPct = (a: AlertItem, b: AlertItem) =>
      getPricePctAbs(b) - getPricePctAbs(a);

    const cmpDetected = (a: AlertItem, b: AlertItem) =>
      String(b.detected_at ?? "").localeCompare(String(a.detected_at ?? ""));

    return [...filtered].sort((a, b) => {
      if (sortKey === "abs_eur_desc") return cmpAbsEur(a, b);
      if (sortKey === "pct_desc") return cmpPct(a, b);
      if (sortKey === "detected_desc") return cmpDetected(a, b);
      return cmpRanked(a, b);
    });
  }, [alerts, sevSet, confSet, liqSet, reasonSet, sortKey]);

  const totalPages = useMemo(() => {
    return Math.max(1, Math.ceil(alertsFilteredSorted.length / PAGE_SIZE));
  }, [alertsFilteredSorted.length]);

  useEffect(() => {
    setPage((p) => Math.min(Math.max(1, p), totalPages));
  }, [totalPages]);

  const pageItems = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return alertsFilteredSorted.slice(start, start + PAGE_SIZE);
  }, [alertsFilteredSorted, page]);

  useEffect(() => {
    let cancelled = false;

    async function loadPageIcons() {
      const ids = Array.from(
        new Set(pageItems.map((a) => String(a.csfloat_id)).filter(Boolean))
      );

      const missing = ids.filter(
        (id) => icons[id] == null && !iconsInFlight.current.has(id)
      );
      if (missing.length === 0) return;

      missing.forEach((id) => iconsInFlight.current.add(id));

      try {
        const res = await itemIcons(missing);
        if (cancelled) return;

        const nextIcons = res?.icons ?? {};
        setIcons((prev) => ({ ...prev, ...nextIcons }));
      } catch {
      } finally {
        missing.forEach((id) => iconsInFlight.current.delete(id));
      }
    }

    loadPageIcons();
    return () => {
      cancelled = true;
    };
  }, [pageItems]);

  if (loading) return <Loading label="Loading Market Signals..." />;
  if (err) return <ErrorState title="Market Signals failed" error={errToString(err)} />;

  const sortSelectStyle: CSSProperties = {
    padding: "6px 9px",
    borderRadius: 12,
    border: "1px solid rgba(255,255,255,0.18)",
    background: "rgba(10,14,22,0.85)",
    color: "rgba(231,238,252,0.96)",
    outline: "none",
    cursor: "pointer",
    fontSize: 11,
    boxShadow: "0 0 0 1px rgba(255,255,255,0.06) inset",
  };

  const headerWrap: CSSProperties = {
    display: "grid",
    gap: 10,
    minWidth: 0,
    justifyItems: "end",
  };

  const topRow: CSSProperties = {
    display: "flex",
    gap: 8,
    alignItems: "center",
    flexWrap: "wrap",
    justifyContent: "flex-end",
  };

  const btnBase: CSSProperties = {
    padding: "6px 9px",
    borderRadius: 12,
    border: "1px solid rgba(255,255,255,0.18)",
    background: "rgba(255,255,255,0.06)",
    color: "rgba(231,238,252,0.95)",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 850,
    whiteSpace: "nowrap",
  };

  const sortLabel: CSSProperties = {
    fontSize: 12,
    color: "rgba(231,238,252,0.92)",
    fontWeight: 800,
    marginLeft: 2,
  };

  const typesToShow = showAllTypes ? reasonOptions : reasonOptions.slice(0, 8);

  return (
    <div style={{ display: "grid", gap: 14 }}>
      <Card
        collapsible={false}
        title="Market Signals list"
        right={
          <div style={headerWrap}>
            <div style={topRow}>
              <button onClick={() => setShowFilters((v) => !v)} style={btnBase}>
                {showFilters ? "Hide filters" : "Filters"}
              </button>

              <button onClick={clearFilters} style={btnBase}>
                Clear
              </button>

              <span style={sortLabel}>Sort</span>
              <select
                value={sortKey}
                onChange={(e) => {
                  setSortKey(e.target.value as SortKey);
                  setPage(1);
                }}
                style={sortSelectStyle}
              >
                <option value="ranked">ranked</option>
                <option value="abs_eur_desc">abs €</option>
                <option value="pct_desc">% move</option>
                <option value="detected_desc">latest</option>
              </select>

              <span className="muted" style={{ fontSize: 12, marginLeft: 6 }}>
                {alertsFilteredSorted.length
                  ? `${alertsFilteredSorted.length} shown`
                  : "0 shown"}
              </span>
            </div>

            {showFilters && (
              <div
                style={{
                  display: "grid",
                  gap: 8,
                  width: "min(820px, 100%)",
                  padding: 10,
                  borderRadius: 14,
                  border: "1px solid rgba(255,255,255,0.10)",
                  background: "rgba(255,255,255,0.03)",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    gap: 10,
                    alignItems: "flex-start",
                    flexWrap: "wrap",
                  }}
                >
                  <ChipGroup
                    label="Sev"
                    value={sevSet}
                    onChange={(v) => {
                      setSevSet(v);
                      setPage(1);
                    }}
                    options={[
                      { key: "all", label: "all" },
                      {
                        key: "high",
                        label: "high",
                        tooltip: severityTooltip("high"),
                      },
                      {
                        key: "med",
                        label: "med",
                        tooltip: severityTooltip("med"),
                      },
                      {
                        key: "low",
                        label: "low",
                        tooltip: severityTooltip("low"),
                      },
                    ]}
                  />

                  <ChipGroup
                    label="Conf"
                    value={confSet}
                    onChange={(v) => {
                      setConfSet(v);
                      setPage(1);
                    }}
                    options={[
                      { key: "all", label: "all" },
                      {
                        key: "high",
                        label: "high",
                        tooltip: confidenceTooltip("high"),
                      },
                      {
                        key: "med",
                        label: "med",
                        tooltip: confidenceTooltip("med"),
                      },
                      {
                        key: "low",
                        label: "low",
                        tooltip: confidenceTooltip("low"),
                      },
                    ]}
                  />

                  <ChipGroup
                    label="Liq"
                    value={liqSet}
                    onChange={(v) => {
                      setLiqSet(v);
                      setPage(1);
                    }}
                    options={[
                      { key: "all", label: "all" },
                      {
                        key: "ok",
                        label: "ok",
                        tooltip: liquidityTooltip("ok"),
                      },
                      {
                        key: "low",
                        label: "low",
                        tooltip: liquidityTooltip("low"),
                      },
                    ]}
                  />
                </div>

                <div style={{ display: "grid", gap: 6 }}>
                  <div
                    style={{
                      display: "flex",
                      alignItems: "baseline",
                      justifyContent: "space-between",
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 12,
                        color: "rgba(231,238,252,0.92)",
                        fontWeight: 800,
                      }}
                    >
                      Type
                    </div>

                    {reasonOptions.length > 8 && (
                      <button
                        type="button"
                        onClick={() => setShowAllTypes((v) => !v)}
                        style={{
                          ...btnBase,
                          padding: "5px 9px",
                          background: "rgba(255,255,255,0.04)",
                        }}
                      >
                        {showAllTypes ? "Less" : "More"}
                      </button>
                    )}
                  </div>

                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      overflowX: "auto",
                      flexWrap: "nowrap",
                      paddingBottom: 4,
                      WebkitOverflowScrolling: "touch",
                    }}
                  >
                    {typesToShow.map((r) => {
                      const active = reasonSet.has(r);
                      const label =
                        r === "all"
                          ? "all"
                          : `${r}${
                              (reasonCounts.get(r) ?? 0) > 0
                                ? ` (${reasonCounts.get(r)})`
                                : ""
                            }`;

                      const tip =
                        r === "all"
                          ? tooltipBlock(
                              "Type",
                              "Reason filters (detection rules) that contributed to Market Signals.",
                              "Selecting none behaves like “all”."
                            )
                          : reasonTooltip(r);

                      return (
                        <Tooltip
                          key={r}
                          side="bottom"
                          maxWidth={150}
                          label={tip}
                        >
                          <span style={{ cursor: "help", flex: "0 0 auto" }}>
                            <Chip
                              label={label}
                              active={active}
                              onClick={() => {
                                setReasonSet(toggleSet(reasonSet, r, "all"));
                                setPage(1);
                              }}
                            />
                          </span>
                        </Tooltip>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>
        }
      >
        {alertsFilteredSorted.length === 0 ? (
          <div className="muted">No Market Signals match the current filters.</div>
        ) : (
          <>
            <div style={{ display: "grid", gap: 10 }}>
              {pageItems.map((a, i) => {
                const changes = coerceChanges(a);
                const iconUrl = icons[String(a.csfloat_id)] ?? null;

                return (
                  <div
                    key={`${a.csfloat_id}-${a.hour ?? ""}-${(page - 1) * PAGE_SIZE + i}`}
                    style={{
                      border: "1px solid rgba(255,255,255,0.08)",
                      borderRadius: 14,
                      padding: 14,
                      background: "rgba(255,255,255,0.02)",
                      display: "grid",
                      gap: 10,
                    }}
                  >
                    <div
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        gap: 12,
                      }}
                    >
                      <div
                        style={{
                          minWidth: 0,
                          display: "flex",
                          gap: 10,
                          alignItems: "center",
                        }}
                      >
                        <span
                          style={{
                            width: 80,
                            height: 60,
                            borderRadius: 10,
                            border: "1px solid rgba(255,255,255,0.10)",
                            background: "rgba(255,255,255,0.03)",
                            display: "inline-flex",
                            alignItems: "center",
                            justifyContent: "center",
                            overflow: "hidden",
                            flex: "0 0 auto",
                          }}
                          title={iconUrl ? "Item icon" : "No icon"}
                        >
                          {iconUrl ? (
                            <img
                              src={iconUrl}
                              alt=""
                              width={80}
                              height={60}
                              loading="lazy"
                              style={{
                                display: "block",
                                width: 80,
                                height: 60,
                                objectFit: "contain",
                                filter:
                                  "drop-shadow(0 10px 16px rgba(0,0,0,0.35))",
                              }}
                              onError={(e) => {
                                (
                                  e.currentTarget as HTMLImageElement
                                ).style.display = "none";
                              }}
                            />
                          ) : null}
                        </span>

                        <div style={{ minWidth: 0 }}>
                          <NavLink
                            to={`/items/${encodeURIComponent(a.csfloat_id)}`}
                            style={{
                              fontWeight: 850,
                              fontSize: 16,
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              color: "rgba(231,238,252,0.98)",
                              textDecoration: "none",
                              cursor: "pointer",
                              display: "inline-block",
                              maxWidth: "100%",
                            }}
                            title="Open item"
                          >
                            {a.csfloat_id}
                          </NavLink>

                          <div
                            className="muted"
                            style={{ fontSize: 12, marginTop: 3 }}
                          >
                            hour: {a.hour ?? "-"}{" "}
                            {a.detected_at
                              ? `• detected: ${a.detected_at}`
                              : ""}
                          </div>
                        </div>
                      </div>

                      <div
                        style={{
                          display: "flex",
                          gap: 8,
                          alignItems: "center",
                          flexWrap: "wrap",
                          justifyContent: "flex-end",
                        }}
                      >
                        {a.severity ? (
                          <TooltipPill
                            label={`sev ${a.severity}`}
                            kind={severityKind(a.severity) as any}
                            tooltip={severityTooltip(String(a.severity))}
                          />
                        ) : null}

                        {a.confidence ? (
                          <TooltipPill
                            label={`conf ${a.confidence}`}
                            kind={confidenceKind(a.confidence) as any}
                            tooltip={confidenceTooltip(String(a.confidence))}
                          />
                        ) : null}

                        {a.liquidity ? (
                          <TooltipPill
                            label={`liq ${a.liquidity}`}
                            kind={liquidityKind(a.liquidity) as any}
                            tooltip={liquidityTooltip(String(a.liquidity))}
                          />
                        ) : null}
                      </div>
                    </div>

                    {changes.length ? (
                      <div style={{ display: "grid", gap: 10 }}>
                        {changes.map((c, idx) => (
                          <ChangeRow
                            key={`${a.csfloat_id}-${idx}`}
                            change={c}
                          />
                        ))}
                      </div>
                    ) : (
                      <div className="muted" style={{ fontSize: 12 }}>
                        No change details available for this alert.
                      </div>
                    )}

                    {Array.isArray(a.reasons) && a.reasons.length ? (
                      <div
                        style={{ display: "flex", gap: 8, flexWrap: "wrap" }}
                      >
                        {a.reasons.slice(0, 12).map((r, idx) => (
                          <Tooltip
                            key={`${a.csfloat_id}-${r}-${idx}`}
                            side="bottom"
                            maxWidth={150}
                            label={reasonTooltip(r)}
                          >
                            <span style={{ cursor: "help" }}>
                              <Pill label={String(r)} kind="neutral" />
                            </span>
                          </Tooltip>
                        ))}
                      </div>
                    ) : null}
                  </div>
                );
              })}
            </div>

            <div
              style={{
                marginTop: 12,
                display: "flex",
                justifyContent: "center",
                alignItems: "center",
                gap: 10,
              }}
            >
              <button
                type="button"
                style={{
                  ...btnBase,
                  background:
                    page <= 1 ? "rgba(255,255,255,0.03)" : btnBase.background,
                  opacity: page <= 1 ? 0.6 : 1,
                  cursor: page <= 1 ? "not-allowed" : "pointer",
                }}
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Prev
              </button>

              <div className="muted" style={{ fontSize: 12 }}>
                Page {page} / {totalPages}
              </div>

              <button
                type="button"
                style={{
                  ...btnBase,
                  background:
                    page >= totalPages
                      ? "rgba(255,255,255,0.03)"
                      : btnBase.background,
                  opacity: page >= totalPages ? 0.6 : 1,
                  cursor: page >= totalPages ? "not-allowed" : "pointer",
                }}
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Next
              </button>
            </div>
          </>
        )}
      </Card>
    </div>
  );
}
