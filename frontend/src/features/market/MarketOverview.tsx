import { useEffect, useState } from "react";
import { statsSummary } from "../../../lib/api";
import { Card } from "../../components/ui/Card";
import { Loading } from "../../components/ui/Loading";
import { ErrorState } from "../../components/ui/ErrorState";

type Summary = {
  total_market_value_cents: number;
  total_market_quantity: number;
};

function fmtMoneyFromCents(cents: number) {
  return (cents / 100).toLocaleString(undefined, {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 0,
  });
}

function StatBox(props: { label: string; value: string }) {
  return (
    <div
      style={{
        flex: 1,
        padding: "14px 16px",
        borderRadius: 14,
        border: "1px solid rgba(255,255,255,0.08)",
        background: "rgba(255,255,255,0.02)",
        display: "grid",
        gap: 6,
      }}
    >
      <div className="muted" style={{ fontSize: 12, letterSpacing: 0.3 }}>
        {props.label}
      </div>

      <div
        style={{
          fontSize: 22,
          fontWeight: 800,
          color: "rgba(231,238,252,0.95)",
        }}
      >
        {props.value}
      </div>
    </div>
  );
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

export function MarketOverview() {
  const [data, setData] = useState<Summary | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<unknown>(null);

  useEffect(() => {
    let cancelled = false;

    async function run() {
      try {
        const r = await statsSummary();

        if (!cancelled) {
          setData({
            total_market_value_cents: r.total_market_value_cents ?? 0,
            total_market_quantity: r.total_market_quantity ?? 0,
          });
        }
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

  return (
    <Card title="Market overview" collapsible={false}>
      {loading && <Loading label="Loading market stats..." />}

      {err != null && (
        <ErrorState
          title="Failed to load market stats"
          error={toErrMessage(err)}
        />
      )}

      {!loading && !err && data && (
        <div
          style={{
            display: "flex",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <StatBox
            label="Overall Market Value"
            value={fmtMoneyFromCents(data.total_market_value_cents)}
          />

          <StatBox
            label="Overall Market Quantity"
            value={data.total_market_quantity.toLocaleString()}
          />
        </div>
      )}
    </Card>
  );
}
