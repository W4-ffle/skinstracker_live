import { useEffect, useMemo, useState, type ReactNode } from "react";
import {
  historyById,
  itemIcon,
  forecastById,
  type FullHistoryResponse,
  type ItemIconResponse,
  type ForecastResponse,
  type ApiError,
} from "../../../lib/api";
import { Card } from "../../components/ui/Card";
import { Loading } from "../../components/ui/Loading";
import { ErrorState } from "../../components/ui/ErrorState";
import { LineChart, type Point } from "../../components/ui/LineChart";
import { Tooltip } from "../../components/ui/Tooltip";
import {
  sma,
  ema,
  percentChange,
  fmtPct,
  volatility,
  latestValue,
  fmtVolPct,
  rollingVariance,
  volatilityScore,
  volatilityRegime,
  priceSpikeAnomalies,
} from "../../../lib/series";
import { yDomainFor, yDomainForSeries } from "../../../lib/charts";

type Range = "24h" | "7d" | "30d" | "all";

function hourKeyToMs(hourKey: string): number {
  const iso = `${hourKey}:00Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function fmtMoneyFromCents(cents: number) {
  const euros = cents / 100;
  return euros.toLocaleString(undefined, {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
  });
}

function meanLast(points: Point[], n: number): number | null {
  if (!points.length) return null;
  let sum = 0;
  let count = 0;
  for (let i = Math.max(0, points.length - n); i < points.length; i++) {
    const y = points[i]?.y;
    if (typeof y === "number") {
      sum += y;
      count++;
    }
  }
  return count ? sum / count : null;
}

function csvEscape(v: unknown): string {
  const s = v == null ? "" : String(v);
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function downloadTextFile(filename: string, text: string, mime = "text/csv") {
  const blob = new Blob([text], { type: `${mime};charset=utf-8` });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

function historyToCsv(history: Array<any>): string {
  const headers = ["hour", "price_cents", "price_eur", "quantity"];
  const lines: string[] = [headers.join(",")];

  for (const row of history) {
    const hour = row?.hour ?? "";
    const price = typeof row?.price === "number" ? row.price : "";
    const qty = typeof row?.quantity === "number" ? row.quantity : "";
    const priceEur =
      typeof row?.price === "number" ? (row.price / 100).toFixed(2) : "";

    lines.push(
      [
        csvEscape(hour),
        csvEscape(price),
        csvEscape(priceEur),
        csvEscape(qty),
      ].join(","),
    );
  }

  return lines.join("\n");
}

function rarityColor(): { border: string; glow: string } {
  return {
    border: "rgb(11, 183, 154)",
    glow: "rgba(20, 171, 126, 0.24)",
  };
}

function isSouvenirCharm(nameOrId: string) {
  const s = (nameOrId || "").toLowerCase();
  return s.includes("souvenir charm") || s.includes("charm |");
}

function isMusicKit(nameOrId: string) {
  const s = (nameOrId || "").toLowerCase();
  return s.includes("music kit") || s.includes("music kit |");
}

const SOUVENIR_CHARM_FALLBACK_SRC = "/img/fallbacks/souvenir-charm.png";
const MUSIC_KIT_FALLBACK_SRC = "/img/fallbacks/music-kit.png";

function fallbackIconForId(id: string): string | null {
  if (isSouvenirCharm(id)) return SOUVENIR_CHARM_FALLBACK_SRC;
  if (isMusicKit(id)) return MUSIC_KIT_FALLBACK_SRC;
  return null;
}

function ChangeBadge(props: { label: string; pct: number | null }) {
  if (props.pct == null) return null;

  const up = props.pct > 0;
  const down = props.pct < 0;
  const arrow = up ? "▲" : down ? "▼" : "•";

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 999,
        border: `1px solid ${
          up
            ? "rgba(0,220,140,0.35)"
            : down
              ? "rgba(255,80,80,0.35)"
              : "rgba(255,255,255,0.12)"
        }`,
        background: up
          ? "rgba(0,220,140,0.12)"
          : down
            ? "rgba(255,80,80,0.12)"
            : "rgba(255,255,255,0.04)",
        color: up
          ? "rgba(140,255,215,0.95)"
          : down
            ? "rgba(255,220,220,0.95)"
            : "rgba(231,238,252,0.85)",
        fontSize: 12,
        fontWeight: 750,
        whiteSpace: "nowrap",
      }}
      title={`${props.label} change`}
    >
      <span style={{ fontSize: 11, opacity: 0.9 }}>{arrow}</span>
      <span style={{ opacity: 0.85 }}>{props.label}</span>
      <span>{fmtPct(props.pct, 2)}</span>
    </span>
  );
}

function VolBadge(props: { label: string; vol: number | null }) {
  if (props.vol == null) return null;

  const v = props.vol;
  const hot = v >= 0.05;
  const warm = v >= 0.025;

  const border = hot
    ? "rgba(255,80,80,0.35)"
    : warm
      ? "rgba(255,180,60,0.35)"
      : "rgba(0,220,140,0.35)";

  const bg = hot
    ? "rgba(255,80,80,0.12)"
    : warm
      ? "rgba(255,180,60,0.10)"
      : "rgba(0,220,140,0.12)";

  const color = hot
    ? "rgba(255,220,220,0.95)"
    : warm
      ? "rgba(255,230,190,0.95)"
      : "rgba(140,255,215,0.95)";

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 999,
        border: `1px solid ${border}`,
        background: bg,
        color,
        fontSize: 12,
        fontWeight: 750,
        whiteSpace: "nowrap",
      }}
      title="Volatility = rolling std dev (σ) of hourly returns"
    >
      <span style={{ opacity: 0.85 }}>{props.label} σ</span>
      <span>{fmtVolPct(props.vol, 2)}</span>
    </span>
  );
}

function ScoreBadge(props: { label: string; score: number | null }) {
  if (props.score == null) return null;

  const v = props.score;
  const hot = v >= 80;
  const warm = v >= 50;

  const border = hot
    ? "rgba(255,80,80,0.35)"
    : warm
      ? "rgba(255,180,60,0.35)"
      : "rgba(0,220,140,0.35)";

  const bg = hot
    ? "rgba(255,80,80,0.12)"
    : warm
      ? "rgba(255,180,60,0.10)"
      : "rgba(0,220,140,0.12)";

  const color = hot
    ? "rgba(255,220,220,0.95)"
    : warm
      ? "rgba(255,230,190,0.95)"
      : "rgba(140,255,215,0.95)";

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 999,
        border: `1px solid ${border}`,
        background: bg,
        color,
        fontSize: 12,
        fontWeight: 750,
        whiteSpace: "nowrap",
      }}
      title="Volatility score (normalized)"
    >
      <span style={{ opacity: 0.85 }}>{props.label} score</span>
      <span>{Math.round(v)}</span>
    </span>
  );
}

function VarBadge(props: { label: string; variance: number | null }) {
  if (props.variance == null) return null;

  const v = props.variance;
  const hot = v >= 0.0025;
  const warm = v >= 0.0006;

  const border = hot
    ? "rgba(255,80,80,0.35)"
    : warm
      ? "rgba(255,180,60,0.35)"
      : "rgba(0,220,140,0.35)";

  const bg = hot
    ? "rgba(255,80,80,0.12)"
    : warm
      ? "rgba(255,180,60,0.10)"
      : "rgba(0,220,140,0.12)";

  const color = hot
    ? "rgba(255,220,220,0.95)"
    : warm
      ? "rgba(255,230,190,0.95)"
      : "rgba(140,255,215,0.95)";

  const text = v >= 1 ? v.toFixed(2) : v.toFixed(4);

  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 999,
        border: `1px solid ${border}`,
        background: bg,
        color,
        fontSize: 12,
        fontWeight: 750,
        whiteSpace: "nowrap",
      }}
      title="Rolling variance (σ²) of hourly returns"
    >
      <span style={{ opacity: 0.85 }}>{props.label} σ²</span>
      <span>{text}</span>
    </span>
  );
}

function CollapsibleChart(props: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(props.defaultOpen ?? true);
  return (
    <div
      style={{
        border: "1px solid rgba(255,255,255,0.08)",
        background: "rgba(255,255,255,0.02)",
        borderRadius: 14,
        overflow: "hidden",
      }}
    >
      <button
        onClick={() => setOpen((v) => !v)}
        style={{
          width: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 10,
          padding: "12px 14px",
          border: "none",
          background: "transparent",
          cursor: "pointer",
          color: "rgba(231,238,252,0.95)",
          textAlign: "left",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <span style={{ fontSize: 12, opacity: 0.75 }}>
            {open ? "▼" : "▶"}
          </span>
          <span style={{ fontWeight: 750 }}>{props.title}</span>
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {props.right}
        </div>
      </button>

      {open && (
        <div style={{ padding: 14, paddingTop: 0 }}>{props.children}</div>
      )}
    </div>
  );
}

function mapSeries(points: Point[], fn: (y: number) => number | null): Point[] {
  return points.map((p) => ({
    x: p.x,
    y: typeof p.y === "number" ? fn(p.y) : null,
  }));
}

function toErrMessage(e: unknown): string {
  const anyE = e as any;
  const api = anyE as ApiError;

  if (
    api &&
    typeof api.status === "number" &&
    typeof api.message === "string"
  ) {
    return api.message;
  }
  if (anyE?.message) return String(anyE.message);
  return "Request failed";
}

function modelBtnStyle(active: boolean) {
  return {
    padding: "6px 10px",
    borderRadius: 999,
    border: `1px solid ${
      active ? "rgba(140,255,215,0.35)" : "rgba(255,255,255,0.12)"
    }`,
    background: active ? "rgba(0,220,140,0.12)" : "rgba(255,255,255,0.04)",
    color: active ? "rgba(140,255,215,0.95)" : "rgba(231,238,252,0.85)",
    fontSize: 12,
    fontWeight: 800,
    cursor: "pointer",
    userSelect: "none" as const,
  };
}

function slicePointsByRange(points: Point[], range: Range): Point[] {
  if (range === "all") return points;
  const lastX = points.length ? points[points.length - 1]!.x : null;
  if (!lastX) return points;

  const H = 60 * 60 * 1000;
  const windowMs =
    range === "24h" ? 24 * H : range === "7d" ? 24 * 7 * H : 24 * 30 * H;

  const minX = lastX - windowMs;
  return points.filter((p) => p.x >= minX);
}

export function ItemPage(props: { csfloatId: string; onClose?: () => void }) {
  const [range, setRange] = useState<Range>("all");

  const [showSma24, setShowSma24] = useState(true);
  const [showSma7d, setShowSma7d] = useState(true);
  const [showEma24, setShowEma24] = useState(false);
  const [showEma7d, setShowEma7d] = useState(false);

  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [data, setData] = useState<FullHistoryResponse | null>(null);

  const [iconUrl, setIconUrl] = useState<string | null>(null);

  const [forecastModel, setForecastModel] = useState<"ridge-lags" | "rw-drift">(
    "ridge-lags",
  );
  const [forecast, setForecast] = useState<ForecastResponse | null>(null);
  const [forecastErr, setForecastErr] = useState<string | null>(null);
  const [forecastLoading, setForecastLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      setLoading(true);
      setErr(null);
      try {
        const res = await historyById(props.csfloatId);
        if (!cancelled) setData(res);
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
  }, [props.csfloatId]);

  useEffect(() => {
    let cancelled = false;

    async function loadForecast() {
      setForecastLoading(true);
      setForecastErr(null);

      const HORIZON = 24 * 7;
      const LOOKBACK = 720;

      try {
        const r = await forecastById(
          props.csfloatId,
          HORIZON,
          LOOKBACK,
          forecastModel,
        );
        if (!cancelled) setForecast(r);
      } catch (e) {
        if (cancelled) return;
        setForecastErr(toErrMessage(e));
      } finally {
        if (!cancelled) setForecastLoading(false);
      }
    }

    loadForecast();
    return () => {
      cancelled = true;
    };
  }, [props.csfloatId, forecastModel]);

  useEffect(() => {
    let cancelled = false;

    async function loadIcon() {
      setIconUrl(null);

      try {
        const r: ItemIconResponse = await itemIcon(props.csfloatId);

        const apiUrl = r?.steam_image_360;
        const fallback = fallbackIconForId(props.csfloatId);

        const finalUrl =
          typeof apiUrl === "string" && apiUrl.length ? apiUrl : fallback;

        if (!cancelled) setIconUrl(finalUrl);
      } catch {
        const fallback = fallbackIconForId(props.csfloatId);
        if (!cancelled) setIconUrl(fallback);
      }
    }

    loadIcon();
    return () => {
      cancelled = true;
    };
  }, [props.csfloatId]);

  // Full history points (DO NOT range-slice before computing indicators)
  const allPricePoints: Point[] = useMemo(() => {
    const h = data?.history ?? [];
    return h.map((p) => ({
      x: hourKeyToMs(p.hour),
      y: typeof p.price === "number" ? p.price : null,
    }));
  }, [data]);

  const rangePricePoints: Point[] = useMemo(
    () => slicePointsByRange(allPricePoints, range),
    [allPricePoints, range],
  );

  const slicedHistory = useMemo(() => {
    if (!data?.history) return [];
    const h = data.history;

    let keep = h.length;
    if (range === "24h") keep = 24;
    if (range === "7d") keep = 24 * 7;
    if (range === "30d") keep = 24 * 30;

    return range === "all" ? h : h.slice(Math.max(0, h.length - keep));
  }, [data, range]);

  const pricePoints: Point[] = useMemo(() => {
    return slicedHistory.map((p) => ({
      x: hourKeyToMs(p.hour),
      y: typeof p.price === "number" ? p.price : null,
    }));
  }, [slicedHistory]);

  const qtyPoints: Point[] = useMemo(() => {
    return slicedHistory.map((p) => ({
      x: hourKeyToMs(p.hour),
      y: typeof p.quantity === "number" ? p.quantity : null,
    }));
  }, [slicedHistory]);

  // Indicators computed from full history, then sliced for display
  const sma24Full = useMemo(() => sma(allPricePoints, 24), [allPricePoints]);
  const sma7dFull = useMemo(
    () => sma(allPricePoints, 24 * 7),
    [allPricePoints],
  );
  const ema24Full = useMemo(() => ema(allPricePoints, 24), [allPricePoints]);
  const ema7dFull = useMemo(
    () => ema(allPricePoints, 24 * 7),
    [allPricePoints],
  );

  const sma24Series = useMemo(
    () => slicePointsByRange(sma24Full, range),
    [sma24Full, range],
  );
  const sma7dSeries = useMemo(
    () => slicePointsByRange(sma7dFull, range),
    [sma7dFull, range],
  );
  const ema24Series = useMemo(
    () => slicePointsByRange(ema24Full, range),
    [ema24Full, range],
  );
  const ema7dSeries = useMemo(
    () => slicePointsByRange(ema7dFull, range),
    [ema7dFull, range],
  );

  const pct24h = useMemo(
    () => percentChange(allPricePoints, 24),
    [allPricePoints],
  );
  const pct7d = useMemo(
    () => percentChange(allPricePoints, 24 * 7),
    [allPricePoints],
  );

  const vol24Full = useMemo(
    () => volatility(allPricePoints, 24),
    [allPricePoints],
  );
  const vol7dFull = useMemo(
    () => volatility(allPricePoints, 24 * 7),
    [allPricePoints],
  );
  const var24Full = useMemo(
    () => rollingVariance(allPricePoints, 24),
    [allPricePoints],
  );
  const var7dFull = useMemo(
    () => rollingVariance(allPricePoints, 24 * 7),
    [allPricePoints],
  );

  const vol24Series = useMemo(
    () => slicePointsByRange(vol24Full, range),
    [vol24Full, range],
  );
  const vol7dSeries = useMemo(
    () => slicePointsByRange(vol7dFull, range),
    [vol7dFull, range],
  );
  const var24Series = useMemo(
    () => slicePointsByRange(var24Full, range),
    [var24Full, range],
  );
  const var7dSeries = useMemo(
    () => slicePointsByRange(var7dFull, range),
    [var7dFull, range],
  );

  const mean24 = useMemo(() => meanLast(allPricePoints, 24), [allPricePoints]);
  const mean7d = useMemo(
    () => meanLast(allPricePoints, 24 * 7),
    [allPricePoints],
  );

  const vol24 = useMemo(() => latestValue(vol24Series), [vol24Series]);
  const vol7d = useMemo(() => latestValue(vol7dSeries), [vol7dSeries]);
  const var24 = useMemo(() => latestValue(var24Series), [var24Series]);
  const var7d = useMemo(() => latestValue(var7dSeries), [var7dSeries]);

  const score24 = useMemo(
    () => volatilityScore(vol24, mean24),
    [vol24, mean24],
  );
  const score7d = useMemo(
    () => volatilityScore(vol7d, mean7d),
    [vol7d, mean7d],
  );

  const score24Full = useMemo(
    () => mapSeries(vol24Full, (sigma) => volatilityScore(sigma, mean24)),
    [vol24Full, mean24],
  );
  const score7dFull = useMemo(
    () => mapSeries(vol7dFull, (sigma) => volatilityScore(sigma, mean7d)),
    [vol7dFull, mean7d],
  );

  const score24Series = useMemo(
    () => slicePointsByRange(score24Full, range),
    [score24Full, range],
  );
  const score7dSeries = useMemo(
    () => slicePointsByRange(score7dFull, range),
    [score7dFull, range],
  );

  const spikesFull = useMemo(
    () => priceSpikeAnomalies(allPricePoints, 24, 3),
    [allPricePoints],
  );
  const spikePoints = useMemo(
    () => slicePointsByRange(spikesFull, range),
    [spikesFull, range],
  );

  const spikeCounts = useMemo(() => {
    const lastX = allPricePoints.length
      ? allPricePoints[allPricePoints.length - 1]?.x
      : null;
    if (!lastX) return { n24: 0, n7d: 0 };

    const H = 60 * 60 * 1000;
    const t24 = lastX - 24 * H;
    const t7d = lastX - 24 * 7 * H;

    const n24 = spikesFull.filter((p) => p.x >= t24).length;
    const n7d = spikesFull.filter((p) => p.x >= t7d).length;

    return { n24, n7d };
  }, [allPricePoints, spikesFull]);

  const regime24 = useMemo(() => volatilityRegime(score24), [score24]);
  const regime7d = useMemo(() => volatilityRegime(score7d), [score7d]);

  const stats = useMemo(() => {
    if (!slicedHistory.length) return null;
    const last = slicedHistory[slicedHistory.length - 1];
    const first = slicedHistory[0];

    const p0 = typeof first.price === "number" ? first.price : null;
    const p1 = typeof last.price === "number" ? last.price : null;

    const q0 = typeof first.quantity === "number" ? first.quantity : null;
    const q1 = typeof last.quantity === "number" ? last.quantity : null;

    const priceDelta = p0 != null && p1 != null ? p1 - p0 : null;
    const qtyDelta = q0 != null && q1 != null ? q1 - q0 : null;

    return { first, last, priceDelta, qtyDelta };
  }, [slicedHistory]);

  const titleColor = useMemo(() => {
    const v = pct24h ?? pct7d;
    if (v == null) return "rgba(231,238,252,0.95)";
    if (v > 0) return "rgba(60,220,160,0.95)";
    if (v < 0) return "rgba(255,90,90,0.95)";
    return "rgba(231,238,252,0.95)";
  }, [pct24h, pct7d]);

  const current = useMemo(() => {
    const last = stats?.last;
    const price = typeof last?.price === "number" ? last.price : null;
    const qty = typeof last?.quantity === "number" ? last.quantity : null;
    return { price, qty };
  }, [stats]);

  const priceSeries = useMemo(() => {
    const s: Array<{
      key: string;
      name: string;
      points: Point[];
      stroke?: string;
      dash?: string;
      dotsOnly?: boolean;
      dotRadius?: number;
    }> = [
      {
        key: "price",
        name: "Price",
        points: pricePoints,
        stroke: "rgba(80,170,255,0.95)",
      },
    ];

    if (showSma24)
      s.push({
        key: "sma24",
        name: "SMA 24h",
        points: sma24Series,
        stroke: "rgba(180,200,255,0.85)",
        dash: "6 4",
      });

    if (showSma7d)
      s.push({
        key: "sma168",
        name: "SMA 7d",
        points: sma7dSeries,
        stroke: "rgba(180,200,255,0.65)",
        dash: "6 4",
      });

    if (spikePoints.length > 0) {
      s.push({
        key: "spikes",
        name: "AI spikes",
        points: spikePoints,
        stroke: "rgba(255,80,80,0.85)",
        dotsOnly: true,
        dotRadius: 4,
      });
    }

    if (showEma24)
      s.push({
        key: "ema24",
        name: "EMA 24h",
        points: ema24Series,
        stroke: "rgba(60,220,160,0.90)",
      });

    if (showEma7d)
      s.push({
        key: "ema168",
        name: "EMA 7d",
        points: ema7dSeries,
        stroke: "rgba(60,220,160,0.65)",
      });

    return s;
  }, [
    pricePoints,
    sma24Series,
    sma7dSeries,
    ema24Series,
    ema7dSeries,
    spikePoints,
    showSma24,
    showSma7d,
    showEma24,
    showEma7d,
  ]);

  const forecastSeries = useMemo(() => {
    if (!forecast?.forecast?.length) return null;

    const mean: Point[] = forecast.forecast.map((p) => ({
      x: hourKeyToMs(p.hour),
      y: typeof p.mean === "number" ? p.mean : null,
    }));

    const lower: Point[] = forecast.forecast.map((p) => ({
      x: hourKeyToMs(p.hour),
      y: typeof p.lower === "number" ? p.lower : null,
    }));

    const upper: Point[] = forecast.forecast.map((p) => ({
      x: hourKeyToMs(p.hour),
      y: typeof p.upper === "number" ? p.upper : null,
    }));

    return { mean, lower, upper };
  }, [forecast]);

  const forecastOnlySeries = useMemo(() => {
    if (!forecastSeries) return null;

    // Context should follow the selected range (but capped to last 7d for readability)
    const ctxWindow = slicePointsByRange(allPricePoints, range);
    const ctx = ctxWindow.slice(Math.max(0, ctxWindow.length - 24 * 7));

    return [
      {
        key: "actual_ctx",
        name: "Actual (ctx)",
        points: ctx,
        stroke: "rgba(80,170,255,0.55)",
        dash: "2 6",
      },
      {
        key: "fc_mean",
        name: "Forecast (mean)",
        points: forecastSeries.mean,
        stroke: "rgba(170,200,255,0.95)",
        dash: "8 6",
      },
      {
        key: "fc_low",
        name: "Forecast (low 95%)",
        points: forecastSeries.lower,
        stroke: "rgba(170,200,255,0.45)",
        dash: "3 7",
      },
      {
        key: "fc_high",
        name: "Forecast (high 95%)",
        points: forecastSeries.upper,
        stroke: "rgba(170,200,255,0.45)",
        dash: "3 7",
      },
    ];
  }, [forecastSeries, allPricePoints, range]);

  const pctBadges = useMemo(() => {
    return (
      <div
        style={{
          display: "flex",
          alignItems: "center",
          gap: 8,
          flexWrap: "wrap",
        }}
      >
        <ChangeBadge label="€24h" pct={pct24h} />
        <ChangeBadge label="€7d" pct={pct7d} />
      </div>
    );
  }, [pct24h, pct7d]);

  function AISpikeBadge(props: { n24: number; n7d: number }) {
    function Pill(p: { label: string; n: number }) {
      const hot = p.n >= 3;
      const border = hot ? "rgba(255,80,80,0.35)" : "rgba(255,180,60,0.35)";
      const bg = hot ? "rgba(255,80,80,0.12)" : "rgba(255,180,60,0.10)";
      const color = hot ? "rgba(255,220,220,0.95)" : "rgba(255,230,190,0.95)";

      return (
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            padding: "4px 10px",
            borderRadius: 999,
            border: `1px solid ${border}`,
            background: bg,
            color,
            fontSize: 12,
            fontWeight: 800,
            whiteSpace: "nowrap",
          }}
          title="AI anomaly detection: rolling z-score spikes (|z| >= 3)"
        >
          {p.label}: {p.n}
        </span>
      );
    }

    return (
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <Pill label="AI Mkt Price Spikes 24h" n={props.n24} />
        <Pill label="AI Mkt Price Spikes 7d" n={props.n7d} />
      </div>
    );
  }

  const rarity = rarityColor();

  function AIBadge(props: {
    label: string;
    regime: "LOW" | "NORMAL" | "HIGH" | null;
  }) {
    if (!props.regime) return null;

    const styles = {
      LOW: {
        color: "rgba(140,255,215,0.95)",
        bg: "rgba(0,220,140,0.12)",
        border: "rgba(0,220,140,0.35)",
      },
      NORMAL: {
        color: "rgba(255,230,190,0.95)",
        bg: "rgba(255,180,60,0.10)",
        border: "rgba(255,180,60,0.35)",
      },
      HIGH: {
        color: "rgba(255,220,220,0.95)",
        bg: "rgba(255,80,80,0.12)",
        border: "rgba(255,80,80,0.35)",
      },
    }[props.regime];

    return (
      <span
        style={{
          padding: "4px 10px",
          borderRadius: 999,
          border: `1px solid ${styles.border}`,
          background: styles.bg,
          color: styles.color,
          fontSize: 12,
          fontWeight: 800,
          letterSpacing: 0.3,
        }}
        title="AI volatility regime classification"
      >
        {props.label} {props.regime}
      </span>
    );
  }

  const toggleRow = (
    <div
      style={{
        display: "flex",
        gap: 10,
        alignItems: "center",
        flexWrap: "wrap",
        paddingTop: "20px",
      }}
    >
      <span className="muted" style={{ fontSize: 12 }}>
        Indicators
      </span>

      <label
        style={{
          display: "flex",
          gap: 6,
          alignItems: "center",
          fontSize: 12,
          cursor: "pointer",
        }}
      >
        <input
          type="checkbox"
          checked={showSma24}
          onChange={(e) => setShowSma24(e.target.checked)}
        />
        SMA 24h
      </label>

      <label
        style={{
          display: "flex",
          gap: 6,
          alignItems: "center",
          fontSize: 12,
          cursor: "pointer",
        }}
      >
        <input
          type="checkbox"
          checked={showSma7d}
          onChange={(e) => setShowSma7d(e.target.checked)}
        />
        SMA 7d
      </label>

      <Tooltip
        side="top"
        maxWidth={360}
        label={
          <div>
            <div style={{ fontWeight: 800, marginBottom: 6 }}>
              SMA (Simple Moving Average)
            </div>
            <div style={{ opacity: 0.95 }}>
              SMA smooths price by averaging the last <b>N</b> hourly points.
            </div>
          </div>
        }
      >
        <span
          style={{
            marginLeft: 4,
            padding: "6px 10px",
            borderRadius: 999,
            border: "1px solid rgba(255,255,255,0.10)",
            background: "rgba(255,255,255,0.02)",
            color: "rgba(231,238,252,0.9)",
            fontSize: 12,
            cursor: "help",
            userSelect: "none",
          }}
          tabIndex={0}
        >
          SMA?
        </span>
      </Tooltip>

      <label
        style={{
          display: "flex",
          gap: 6,
          alignItems: "center",
          fontSize: 12,
          cursor: "pointer",
          marginLeft: 8,
        }}
      >
        <input
          type="checkbox"
          checked={showEma24}
          onChange={(e) => setShowEma24(e.target.checked)}
        />
        EMA 24h
      </label>

      <label
        style={{
          display: "flex",
          gap: 6,
          alignItems: "center",
          fontSize: 12,
          cursor: "pointer",
        }}
      >
        <input
          type="checkbox"
          checked={showEma7d}
          onChange={(e) => setShowEma7d(e.target.checked)}
        />
        EMA 7d
      </label>

      <Tooltip
        side="top"
        maxWidth={380}
        label={
          <div>
            <div style={{ fontWeight: 800, marginBottom: 6 }}>
              EMA (Exponential Moving Average)
            </div>
            <div style={{ opacity: 0.95 }}>
              EMA weights <b>recent</b> prices more heavily (faster reaction).
            </div>
          </div>
        }
      >
        <span
          style={{
            marginLeft: 4,
            padding: "6px 10px",
            borderRadius: 999,
            border: "1px solid rgba(255,255,255,0.10)",
            background: "rgba(255,255,255,0.02)",
            color: "rgba(231,238,252,0.9)",
            fontSize: 12,
            cursor: "help",
            userSelect: "none",
          }}
          tabIndex={0}
        >
          EMA?
        </span>
      </Tooltip>
    </div>
  );

  const priceDomain = useMemo(
    () => yDomainForSeries(priceSeries, 0.06, 500), // cents; minSpan=€5
    [priceSeries],
  );

  const qtyDomain = useMemo(() => yDomainFor(qtyPoints, 0.08, 50), [qtyPoints]);

  const volDomain = useMemo(
    () =>
      yDomainForSeries(
        [{ points: vol24Series }, { points: vol7dSeries }],
        0.1,
        0.001,
      ),
    [vol24Series, vol7dSeries],
  );

  const scoreDomain = useMemo(
    () =>
      yDomainForSeries(
        [{ points: score24Series }, { points: score7dSeries }],
        0.1,
        5,
      ),
    [score24Series, score7dSeries],
  );

  const varDomain = useMemo(
    () =>
      yDomainForSeries(
        [{ points: var24Series }, { points: var7dSeries }],
        0.12,
        0.0001,
      ),
    [var24Series, var7dSeries],
  );

  const forecastDomain = useMemo(() => {
    if (!forecastOnlySeries) return undefined;
    return yDomainForSeries(forecastOnlySeries, 0.06, 500); // cents
  }, [forecastOnlySeries]);

  return (
    <Card
      title="Item history"
      collapsible={false}
      right={
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 14,
            flexWrap: "wrap",
          }}
        >
          {pctBadges}

          <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
            <span className="muted" style={{ fontSize: 12 }}>
              Range
            </span>
            <select
              value={range}
              onChange={(e) => setRange(e.target.value as Range)}
              style={{
                padding: "8px 10px",
                borderRadius: 12,
                border: "1px solid rgba(255,255,255,0.10)",
                background: "rgba(255,255,255,0.03)",
                color: "rgba(231,238,252,0.95)",
                outline: "none",
              }}
            >
              <option value="24h">24h</option>
              <option value="7d">7d</option>
              <option value="30d">30d</option>
              <option value="all">all</option>
            </select>
          </div>

          <button
            type="button"
            disabled={!data?.history?.length}
            onClick={() => {
              if (!data?.history?.length) return;
              const csv = historyToCsv(data.history);
              const safeId = props.csfloatId.replace(/[^\w.-]+/g, "_");
              downloadTextFile(`item_${safeId}_history.csv`, csv);
            }}
            style={{
              padding: "8px 10px",
              borderRadius: 12,
              border: "1px solid rgba(255,255,255,0.10)",
              background: "rgba(255,255,255,0.03)",
              color: "rgba(231,238,252,0.95)",
              fontWeight: 650,
              cursor: data?.history?.length ? "pointer" : "not-allowed",
              opacity: data?.history?.length ? 1 : 0.6,
              whiteSpace: "nowrap",
            }}
            title="Download this item’s history as CSV"
          >
            Export CSV
          </button>
        </div>
      }
    >
      <div style={{ display: "grid", gap: 12 }}>
        <div style={{ display: "grid", gap: 6 }}>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "1fr 420px",
              gap: 28,
              alignItems: "start",
            }}
          >
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontWeight: 800,
                  fontSize: 22,
                  color: titleColor,
                  lineHeight: 1.25,
                }}
              >
                {props.csfloatId}
              </div>

              {data?.last_fetched_at && (
                <div className="muted" style={{ fontSize: 13, marginTop: 6 }}>
                  Last fetched: {data.last_fetched_at}
                </div>
              )}

              {stats && (
                <div className="muted" style={{ fontSize: 13, marginTop: 10 }}>
                  {stats.first.hour} → {stats.last.hour}
                  {stats.priceDelta != null
                    ? ` • Price Δ: ${fmtMoneyFromCents(stats.priceDelta)}`
                    : ""}
                  {stats.qtyDelta != null ? ` • Qty Δ: ${stats.qtyDelta}` : ""}
                </div>
              )}

              <div
                style={{
                  marginTop: 14,
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 10,
                  maxWidth: 520,
                }}
              >
                <div
                  style={{
                    border: "1px solid rgba(255,255,255,0.08)",
                    background: "rgba(255,255,255,0.03)",
                    borderRadius: 14,
                    padding: "10px 12px",
                  }}
                >
                  <div className="muted" style={{ fontSize: 12 }}>
                    Current price
                  </div>
                  <div style={{ fontWeight: 900, fontSize: 18, marginTop: 4 }}>
                    {current.price != null
                      ? fmtMoneyFromCents(current.price)
                      : "-"}
                  </div>
                </div>

                <div
                  style={{
                    border: "1px solid rgba(255,255,255,0.08)",
                    background: "rgba(255,255,255,0.03)",
                    borderRadius: 14,
                    padding: "10px 12px",
                  }}
                >
                  <div className="muted" style={{ fontSize: 12 }}>
                    Current quantity
                  </div>
                  <div style={{ fontWeight: 900, fontSize: 18, marginTop: 4 }}>
                    {current.qty != null
                      ? String(Math.round(current.qty))
                      : "-"}
                  </div>
                </div>
              </div>
            </div>

            {iconUrl && (
              <div
                style={{
                  width: "100%",
                  height: 240,
                  borderRadius: 18,
                  border: `1px solid ${titleColor}`,
                  background:
                    "radial-gradient(circle at 70% 40%, rgba(255,255,255,0.05), rgba(255,255,255,0.02))",
                  boxShadow: `inset 0 0 0 1px rgba(255,255,255,0.03), 0 0 32px ${titleColor}`,
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  overflow: "hidden",
                  position: "relative",
                  transition: "all .25s ease",
                }}
              >
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background: `radial-gradient(circle at center, ${rarity.glow} 0%, transparent 70%)`,
                    opacity: 0.35,
                    pointerEvents: "none",
                  }}
                />
                <div
                  style={{
                    position: "absolute",
                    inset: 0,
                    background:
                      "radial-gradient(circle at 60% 40%, rgba(0,0,0,0) 0%, rgba(0,0,0,0.35) 78%, rgba(0,0,0,0.55) 100%)",
                    opacity: 0.55,
                    pointerEvents: "none",
                  }}
                />
                <img
                  src={iconUrl}
                  alt=""
                  loading="lazy"
                  style={{
                    width: "92%",
                    height: "92%",
                    objectFit: "contain",
                    objectPosition: "center",
                    transform: "translateZ(0)",
                    filter:
                      "drop-shadow(0 22px 32px rgba(0,0,0,0.55)) contrast(1.06) saturate(1.04)",
                  }}
                  onError={(e) => {
                    const img = e.currentTarget as HTMLImageElement;
                    const fallback = fallbackIconForId(props.csfloatId);

                    if (fallback && img.src !== fallback) {
                      img.src = fallback;
                      return;
                    }
                    img.style.display = "none";
                  }}
                />
              </div>
            )}
          </div>
        </div>

        {toggleRow}

        {loading && <Loading label="Loading history..." />}

        {err != null && (
          <ErrorState
            title="Failed to load history"
            error={err}
            hint="Double-check CORS and that the API domain is reachable from the browser."
          />
        )}

        {!loading && err == null && (
          <>
            <CollapsibleChart title="Price" defaultOpen={true}>
              <LineChart
                title="Price (€)"
                series={priceSeries}
                yDomain={priceDomain}
                formatY={(cents) => fmtMoneyFromCents(cents)}
                framed={false}
                right={
                  <AISpikeBadge n24={spikeCounts.n24} n7d={spikeCounts.n7d} />
                }
              />
            </CollapsibleChart>

            <CollapsibleChart
              title="Forecast (ML baseline)"
              defaultOpen={false}
            >
              <div style={{ position: "relative" }}>
                {forecastOnlySeries ? (
                  <LineChart
                    title="Forecast (mean ± 95% band)"
                    series={forecastOnlySeries}
                    yDomain={forecastDomain}
                    formatY={(cents) => fmtMoneyFromCents(cents)}
                    framed={false}
                    right={
                      <div
                        style={{
                          width: 460,
                          display: "flex",
                          justifyContent: "flex-end",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                            flexWrap: "nowrap",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              gap: 8,
                              alignItems: "center",
                              flexWrap: "nowrap",
                            }}
                          >
                            <span className="muted" style={{ fontSize: 12 }}>
                              Model
                            </span>

                            <button
                              type="button"
                              style={modelBtnStyle(
                                forecastModel === "ridge-lags",
                              )}
                              onClick={() =>
                                setForecastModel((m) =>
                                  m === "ridge-lags" ? m : "ridge-lags",
                                )
                              }
                              title="Ridge regression on lag features"
                            >
                              ridge-lags
                            </button>

                            <button
                              type="button"
                              style={modelBtnStyle(
                                forecastModel === "rw-drift",
                              )}
                              onClick={() =>
                                setForecastModel((m) =>
                                  m === "rw-drift" ? m : "rw-drift",
                                )
                              }
                              title="Random-walk with drift"
                            >
                              rw-drift
                            </button>

                            {forecastLoading && (
                              <span
                                className="muted"
                                style={{ fontSize: 12, marginLeft: 6 }}
                              >
                                Updating…
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    }
                  />
                ) : (
                  <div
                    className="muted"
                    style={{ fontSize: 13, padding: "6px 2px" }}
                  >
                    {forecastErr
                      ? `Forecast error: ${forecastErr}`
                      : "No forecast available for this item."}
                  </div>
                )}

                {forecastLoading && (
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      borderRadius: 12,
                      background: "rgba(0,0,0,0.18)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      pointerEvents: "none",
                    }}
                  >
                    <div
                      style={{
                        padding: "6px 10px",
                        borderRadius: 999,
                        border: "1px solid rgba(255,255,255,0.14)",
                        background: "rgba(10,14,20,0.55)",
                        color: "rgba(231,238,252,0.9)",
                        fontSize: 12,
                        fontWeight: 750,
                      }}
                    >
                      Loading {forecastModel}…
                    </div>
                  </div>
                )}
              </div>
            </CollapsibleChart>

            <CollapsibleChart title="Volatility (σ)" defaultOpen={false}>
              <LineChart
                title="Volatility (σ of hourly returns)"
                series={[
                  {
                    key: "vol24",
                    name: "Vol 24h",
                    points: vol24Series,
                    stroke: "rgba(255,180,60,0.90)",
                  },
                  {
                    key: "vol7d",
                    name: "Vol 7d",
                    points: vol7dSeries,
                    stroke: "rgba(255,80,80,0.75)",
                    dash: "6 4",
                  },
                ]}
                formatY={(v) => fmtVolPct(v, 2)}
                yDomain={volDomain}
                framed={false}
                right={
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      flexWrap: "wrap",
                      alignItems: "center",
                    }}
                  >
                    <VolBadge label="24h" vol={vol24} />
                    <VolBadge label="7d" vol={vol7d} />
                    <Tooltip
                      side="bottom"
                      maxWidth={320}
                      label={
                        <div>
                          <div style={{ fontWeight: 800, marginBottom: 6 }}>
                            Volatility (σ)
                          </div>
                          <div style={{ opacity: 0.95 }}>
                            Rolling standard deviation of hourly returns over
                            the selected window.
                          </div>
                        </div>
                      }
                    >
                      <span
                        style={{
                          padding: "4px 10px",
                          borderRadius: 999,
                          border: "1px solid rgba(255,255,255,0.12)",
                          background: "rgba(255,255,255,0.04)",
                          color: "rgba(231,238,252,0.85)",
                          fontSize: 12,
                          fontWeight: 750,
                          cursor: "help",
                          userSelect: "none",
                        }}
                        tabIndex={0}
                      >
                        Vol?
                      </span>
                    </Tooltip>
                    <AIBadge label="AI Mkt Vol 24h" regime={regime24} />
                    <AIBadge label="AI Mkt Vol 7d" regime={regime7d} />
                  </div>
                }
              />
            </CollapsibleChart>

            <CollapsibleChart title="Volatility score" defaultOpen={false}>
              <LineChart
                title="Volatility score (normalized)"
                series={[
                  {
                    key: "score24",
                    name: "Score 24h",
                    points: score24Series,
                    stroke: "rgba(0,220,140,0.85)",
                  },
                  {
                    key: "score7d",
                    name: "Score 7d",
                    points: score7dSeries,
                    stroke: "rgba(180,200,255,0.70)",
                    dash: "6 4",
                  },
                ]}
                formatY={(v) => String(Math.round(v))}
                framed={false}
                yDomain={scoreDomain}
                right={
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      flexWrap: "wrap",
                      alignItems: "center",
                    }}
                  >
                    <ScoreBadge label="24h" score={score24} />
                    <ScoreBadge label="7d" score={score7d} />
                  </div>
                }
              />
            </CollapsibleChart>

            <CollapsibleChart title="Rolling variance (σ²)" defaultOpen={false}>
              <LineChart
                title="Rolling variance (σ² of hourly returns)"
                series={[
                  {
                    key: "var24",
                    name: "Var 24h",
                    points: var24Series,
                    stroke: "rgba(180,200,255,0.85)",
                  },
                  {
                    key: "var7d",
                    name: "Var 7d",
                    points: var7dSeries,
                    stroke: "rgba(180,200,255,0.65)",
                    dash: "6 4",
                  },
                ]}
                formatY={(v) =>
                  Number.isFinite(v)
                    ? v >= 1
                      ? v.toFixed(2)
                      : v.toFixed(4)
                    : "-"
                }
                framed={false}
                yDomain={varDomain}
                right={
                  <div
                    style={{
                      display: "flex",
                      gap: 8,
                      flexWrap: "wrap",
                      alignItems: "center",
                    }}
                  >
                    <VarBadge label="24h" variance={var24} />
                    <VarBadge label="7d" variance={var7d} />
                  </div>
                }
              />
            </CollapsibleChart>

            <CollapsibleChart title="Quantity" defaultOpen={false}>
              <LineChart
                title="Quantity"
                points={qtyPoints}
                yDomain={qtyDomain}
                formatY={(n) => String(Math.round(n))}
                framed={false}
              />
            </CollapsibleChart>
          </>
        )}
      </div>
    </Card>
  );
}
