import { useEffect, useMemo, useState } from "react";
import { Card } from "../../components/ui/Card";
import { ErrorState } from "../../components/ui/ErrorState";
import { Loading } from "../../components/ui/Loading";
import { fmtInt } from "../../../lib/fmt";
import {
  latestHourWritten,
  statsMissingHours,
  statsSummary,
  healthDeep,
  type DeepHealth,
} from "../../../lib/api";
import {
  ingestionStatusByJob,
  type IngestionRun,
} from "../../../lib/ingestion";

function errToString(e: unknown) {
  if (e instanceof Error) return e.message;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

function simplePill(kind: "ok" | "warn" | "bad", text: string) {
  const styles =
    kind === "ok"
      ? {
          border: "rgba(0,220,140,0.35)",
          bg: "rgba(0,220,140,0.12)",
          color: "rgba(140,255,215,0.95)",
        }
      : kind === "warn"
        ? {
            border: "rgba(255,180,60,0.35)",
            bg: "rgba(255,180,60,0.10)",
            color: "rgba(255,230,190,0.95)",
          }
        : {
            border: "rgba(255,80,80,0.35)",
            bg: "rgba(255,80,80,0.12)",
            color: "rgba(255,220,220,0.95)",
          };

  return (
    <span
      style={{
        padding: "4px 10px",
        borderRadius: 999,
        border: `1px solid ${styles.border}`,
        background: styles.bg,
        color: styles.color,
        fontSize: 12,
        fontWeight: 900,
        letterSpacing: 0.4,
        textTransform: "uppercase",
        whiteSpace: "nowrap",
      }}
    >
      {text}
    </span>
  );
}

function statusPill(status: IngestionRun["status"]) {
  const styles =
    status === "success"
      ? {
          border: "rgba(0,220,140,0.35)",
          bg: "rgba(0,220,140,0.12)",
          color: "rgba(140,255,215,0.95)",
          text: "OK",
        }
      : status === "running"
        ? {
            border: "rgba(255,180,60,0.35)",
            bg: "rgba(255,180,60,0.10)",
            color: "rgba(255,230,190,0.95)",
            text: "RUNNING",
          }
        : {
            border: "rgba(255,80,80,0.35)",
            bg: "rgba(255,80,80,0.12)",
            color: "rgba(255,220,220,0.95)",
            text: "FAIL",
          };

  return (
    <span
      style={{
        padding: "4px 10px",
        borderRadius: 999,
        border: `1px solid ${styles.border}`,
        background: styles.bg,
        color: styles.color,
        fontSize: 12,
        fontWeight: 900,
        letterSpacing: 0.4,
        textTransform: "uppercase",
        whiteSpace: "nowrap",
      }}
      title={`Ingestion status: ${status}`}
    >
      {styles.text}
    </span>
  );
}

function IngestionSmallCard(props: {
  title: string;
  run: IngestionRun | null;
}) {
  const r = props.run;

  return (
    <Card
      title={props.title}
      collapsible
      defaultCollapsed={false}
      right={r?.status ? statusPill(r.status) : undefined}
    >
      <div style={{ display: "grid", gap: 8 }}>
        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span className="muted">Last run</span>
          <span style={{ fontWeight: 800 }}>
            {r?.finished_at ?? r?.started_at ?? "-"}
          </span>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span className="muted">Records</span>
          <span style={{ fontWeight: 800 }}>
            {typeof r?.records_processed === "number"
              ? fmtInt(r.records_processed)
              : "-"}
          </span>
        </div>

        <div style={{ display: "flex", justifyContent: "space-between" }}>
          <span className="muted">Errors</span>
          <span style={{ fontWeight: 800 }}>
            {typeof r?.errors_count === "number" ? fmtInt(r.errors_count) : "-"}
          </span>
        </div>

        {r?.errors_sample?.length ? (
          <div style={{ marginTop: 2 }}>
            <div className="muted" style={{ fontSize: 12, marginBottom: 6 }}>
              Latest error
            </div>
            <div
              style={{
                border: "1px solid rgba(255,255,255,0.08)",
                background: "rgba(0,0,0,0.25)",
                borderRadius: 12,
                padding: 10,
                fontSize: 11,
                fontFamily:
                  "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                whiteSpace: "nowrap",
                overflow: "hidden",
                textOverflow: "ellipsis",
              }}
              title={r.errors_sample[0]?.message}
            >
              {r.errors_sample[0]?.message}
            </div>
          </div>
        ) : null}
      </div>
    </Card>
  );
}

export function StatsPage() {
  const [csfloatId, setCsfloatId] = useState("");
  const [lookback, setLookback] = useState(720);

  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<unknown>(null);
  const [data, setData] = useState<any>(null);

  const [metaLoading, setMetaLoading] = useState(true);
  const [metaErr, setMetaErr] = useState<unknown>(null);
  const [summary, setSummary] = useState<any>(null);
  const [fresh, setFresh] = useState<any>(null);

  const [deep, setDeep] = useState<DeepHealth | null>(null);
  const [deepErr, setDeepErr] = useState<unknown>(null);

  const [ingLoading, setIngLoading] = useState(true);
  const [ingErr, setIngErr] = useState<unknown>(null);
  const [ing, setIng] = useState<Record<string, IngestionRun | null>>({});

  const freshnessBadge = useMemo(() => {
    const ok = !!fresh?.ok;
    return simplePill(ok ? "ok" : "bad", ok ? "OK" : "LAGGING");
  }, [fresh]);

  useEffect(() => {
    let cancelled = false;

    async function runMeta() {
      setMetaLoading(true);
      setMetaErr(null);
      try {
        const [s, f] = await Promise.all([
          statsSummary(),
          latestHourWritten(2),
        ]);
        if (!cancelled) {
          setSummary(s);
          setFresh(f);
        }
      } catch (e) {
        if (!cancelled) setMetaErr(e);
      } finally {
        if (!cancelled) setMetaLoading(false);
      }
    }

    runMeta();
    const t = setInterval(runMeta, 30_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    async function runDeep() {
      setDeepErr(null);
      try {
        const h = await healthDeep();
        if (!cancelled) setDeep(h);
      } catch (e) {
        if (!cancelled) {
          setDeep(null);
          setDeepErr(e);
        }
      }
    }

    runDeep();
    const t = setInterval(runDeep, 30_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;

    const JOBS = [
      { key: "csfloat_current_prices_hourly", title: "Hourly ingestion" },
    ];

    async function loadIngestion() {
      setIngLoading(true);
      setIngErr(null);
      try {
        const results = await Promise.all(
          JOBS.map(async (j) => {
            const res = await ingestionStatusByJob(j.key);
            return [j.key, res.run] as const;
          }),
        );

        if (!cancelled) setIng(Object.fromEntries(results));
      } catch (e) {
        if (!cancelled) setIngErr(e);
      } finally {
        if (!cancelled) setIngLoading(false);
      }
    }

    loadIngestion();
    const t = setInterval(loadIngestion, 30_000);
    return () => {
      cancelled = true;
      clearInterval(t);
    };
  }, []);

  async function run() {
    const id = csfloatId.trim();
    if (!id) return;

    setLoading(true);
    setErr(null);
    setData(null);
    try {
      const r = await statsMissingHours(id, lookback);
      setData(r);
    } catch (e) {
      setErr(e);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="page">
      <div className="row1">
        {metaLoading && <Loading label="Loading system stats..." />}

        {metaErr != null && (
          <ErrorState
            title="Stats summary failed"
            error={errToString(metaErr)}
            hint="If this only fails on production, double-check VITE_API_URL and CORS_ORIGINS."
          />
        )}
      </div>

      {!metaLoading && !metaErr && (
        <>
          <div className="row2">
            <Card title="System" collapsible defaultCollapsed={false}>
              <div style={{ display: "grid", gap: 8 }}>
                <div
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <span className="muted">DB</span>
                  <span style={{ fontWeight: 800 }}>{summary?.db ?? "-"}</span>
                </div>

                <div
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <span className="muted">Latest fetched</span>
                  <span style={{ fontWeight: 800 }}>
                    {summary?.latest_last_fetched_at ?? "-"}
                  </span>
                </div>

                <div
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <span className="muted">Sample hours/doc</span>
                  <span style={{ fontWeight: 800 }}>
                    {fmtInt(summary?.sample_hours_in_history)}
                  </span>
                </div>

                <div
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <span className="muted">Uptime</span>
                  <span style={{ fontWeight: 800 }}>
                    {typeof deep?.uptime_seconds === "number"
                      ? `${fmtInt(deep.uptime_seconds)}s`
                      : "-"}
                  </span>
                </div>

                <div
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <span className="muted">Server time (UTC)</span>
                  <span style={{ fontWeight: 800 }}>
                    {deep?.server_time_utc ?? "-"}
                  </span>
                </div>

                {deepErr ? (
                  <div
                    className="muted"
                    style={{ fontSize: 12, opacity: 0.85 }}
                  >
                    health/deep failed: {errToString(deepErr)}
                  </div>
                ) : null}
              </div>
            </Card>

            {ingLoading && <Loading label="Loading ingestion status..." />}

            {ingErr != null && (
              <ErrorState
                title="Ingestion status failed"
                error={errToString(ingErr)}
              />
            )}

            {!ingLoading && !ingErr && (
              <IngestionSmallCard
                title="Hourly ingestion"
                run={ing["csfloat_current_prices_hourly"] ?? null}
              />
            )}

            <Card
              title="Hourly freshness"
              right={freshnessBadge}
              collapsible
              defaultCollapsed={false}
            >
              <div style={{ display: "grid", gap: 8 }}>
                <div
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <span className="muted">Now (UTC)</span>
                  <span style={{ fontWeight: 800 }}>
                    {fresh?.now_hour_utc ?? "-"}
                  </span>
                </div>

                <div
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <span className="muted">Latest in DB</span>
                  <span style={{ fontWeight: 800 }}>
                    {fresh?.latest_hour_in_db ?? "-"}
                  </span>
                </div>

                <div
                  style={{ display: "flex", justifyContent: "space-between" }}
                >
                  <span className="muted">Lag (hours)</span>
                  <span style={{ fontWeight: 800 }}>
                    {fmtInt(fresh?.lag_hours)}
                  </span>
                </div>
              </div>
            </Card>

            <div className="row1">
              <Card
                title="Collection counts"
                collapsible
                defaultCollapsed={false}
              >
                <div style={{ display: "grid", gap: 8 }}>
                  {Object.entries(summary?.counts ?? {}).map(([k, v]) => (
                    <div
                      key={k}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                      }}
                    >
                      <span className="muted">{k}</span>
                      <span style={{ fontWeight: 800 }}>
                        {fmtInt(v as any)}
                      </span>
                    </div>
                  ))}
                </div>
              </Card>
            </div>
          </div>

          <div className="row1">
            <Card
              title="Missing-hours check"
              collapsible
              defaultCollapsed={true}
            >
              <div style={{ display: "grid", gap: 10 }}>
                <input
                  className="input"
                  value={csfloatId}
                  onChange={(e) => setCsfloatId(e.target.value)}
                  placeholder="Exact csfloat_id (market_hash_name)"
                />

                <div style={{ display: "flex", gap: 10, alignItems: "center" }}>
                  <span className="muted small">Lookback (hours)</span>

                  <input
                    className="input"
                    type="number"
                    value={lookback}
                    min={1}
                    max={24 * 365 * 3}
                    onChange={(e) => setLookback(Number(e.target.value))}
                    style={{ width: 140 }}
                  />

                  <button
                    onClick={run}
                    disabled={!csfloatId.trim() || loading}
                    style={{
                      padding: "9px 12px",
                      borderRadius: 12,
                      border: "1px solid rgba(255,255,255,0.12)",
                      background: "rgba(65,105,225,0.20)",
                      cursor:
                        !csfloatId.trim() || loading
                          ? "not-allowed"
                          : "pointer",
                      opacity: !csfloatId.trim() || loading ? 0.6 : 1,
                      color: "rgba(231,238,252,0.95)",
                      fontWeight: 800,
                    }}
                  >
                    Run
                  </button>
                </div>

                {loading && <Loading label="Running missing-hours check..." />}

                {err && (
                  <ErrorState
                    title="Missing-hours failed"
                    error={errToString(err)}
                  />
                )}

                {data && (
                  <Card
                    title="Missing-hours result"
                    collapsible
                    defaultCollapsed={false}
                  >
                    <pre
                      style={{
                        margin: 0,
                        padding: 12,
                        borderRadius: 12,
                        background: "rgba(0,0,0,0.25)",
                        overflowX: "auto",
                        fontSize: 12,
                      }}
                    >
                      {JSON.stringify(data, null, 2)}
                    </pre>
                  </Card>
                )}
              </div>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
