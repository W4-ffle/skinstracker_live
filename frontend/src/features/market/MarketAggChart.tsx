import { useEffect, useMemo, useState } from "react";
import { Card } from "../../components/ui/Card";
import { Loading } from "../../components/ui/Loading";
import { ErrorState } from "../../components/ui/ErrorState";
import { LineChart, type Point } from "../../components/ui/LineChart";
import { marketAggHourly } from "../../../lib/api";

function hourKeyToMs(hourKey: string): number {
  const iso = `${hourKey}:00Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

function extent(points: Point[]): { min: number; max: number } | null {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;

  for (const p of points) {
    if (typeof p.y !== "number") continue;
    if (p.y < min) min = p.y;
    if (p.y > max) max = p.y;
  }

  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  return { min, max };
}

function padExtent(e: { min: number; max: number }, padPct = 0.08) {
  if (e.min === e.max) {
    const delta = Math.max(1, Math.abs(e.min) * padPct);
    return { min: e.min - delta, max: e.max + delta };
  }
  const range = e.max - e.min;
  const pad = range * padPct;
  return { min: e.min - pad, max: e.max + pad };
}

function fmtMoneyFromCents(cents: number) {
  const euros = cents / 100;
  return euros.toLocaleString(undefined, {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  });
}

function toErrMessage(e: unknown): string {
  if (e instanceof Error) return e.message;
  if (typeof e === "string") return e;
  try {
    return JSON.stringify(e);
  } catch {
    return "Unknown error";
  }
}

type RangeKey = "7d" | "30d" | "90d" | "all";

const RANGE_LABEL: Record<RangeKey, string> = {
  "7d": "7 days",
  "30d": "30 days",
  "90d": "90 days",
  all: "All time",
};

function rangeToHours(r: RangeKey): number {
  switch (r) {
    case "7d":
      return 24 * 7;
    case "30d":
      return 24 * 30;
    case "90d":
      return 24 * 90;
    case "all":
      return 24 * 365 * 1; // ~1 year
  }
}

export function MarketAggChart() {
  const [range, setRange] = useState<RangeKey>("30d");

  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<unknown>(null);
  const [rows, setRows] = useState<any[]>([]);

  useEffect(() => {
    let cancelled = false;

    (async () => {
      setLoading(true);
      setErr(null);

      try {
        const hours = rangeToHours(range);
        const r = await marketAggHourly(hours);
        if (!cancelled) setRows(r.series ?? []);
      } catch (e) {
        if (!cancelled) setErr(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [range]);

  const valuePoints: Point[] = useMemo(
    () =>
      rows.map((p) => ({
        x: hourKeyToMs(p.hour),
        y:
          typeof p.total_market_value_cents === "number"
            ? p.total_market_value_cents
            : null,
      })),
    [rows],
  );

  const qtyPoints: Point[] = useMemo(
    () =>
      rows.map((p) => ({
        x: hourKeyToMs(p.hour),
        y:
          typeof p.total_market_quantity === "number"
            ? p.total_market_quantity
            : null,
      })),
    [rows],
  );

  const valueExtent = useMemo(() => {
    const e = extent(valuePoints);
    return e ? padExtent(e, 0.08) : null;
  }, [valuePoints]);

  const qtyExtent = useMemo(() => {
    const e = extent(qtyPoints);
    return e ? padExtent(e, 0.08) : null;
  }, [qtyPoints]);

  return (
    <Card
      title="Market performance"
      collapsible={true}
      defaultCollapsed={true}
      right={
        <select
          value={range}
          onChange={(e) => setRange(e.target.value as RangeKey)}
          style={{
            background: "transparent",
            border: "1px solid rgba(255,255,255,0.15)",
            borderRadius: 10,
            padding: "6px 10px",
            color: "inherit",
            fontSize: 13,
          }}
        >
          {(["7d", "30d", "90d", "all"] as RangeKey[]).map((k) => (
            <option key={k} value={k}>
              {RANGE_LABEL[k]}
            </option>
          ))}
        </select>
      }
    >
      {loading && <Loading label="Loading market series..." />}

      {err != null && (
        <ErrorState
          title="Failed to load market stats"
          error={toErrMessage(err)}
        />
      )}

      {!loading && !err && (
        <div style={{ display: "grid", gap: 12 }}>
          <LineChart
            title="Total market value"
            points={valuePoints}
            yDomain={
              valueExtent ? [valueExtent.min, valueExtent.max] : undefined
            }
            formatY={(c) => fmtMoneyFromCents(c)}
            framed={false}
          />
          <LineChart
            title="Total market quantity"
            points={qtyPoints}
            yDomain={qtyExtent ? [qtyExtent.min, qtyExtent.max] : undefined}
            formatY={(n) => String(Math.round(n))}
            framed={false}
          />
        </div>
      )}
    </Card>
  );
}
