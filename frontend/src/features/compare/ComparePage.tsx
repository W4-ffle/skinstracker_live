import { useEffect, useMemo, useState } from "react";
import { Card } from "../../components/ui/Card";
import { Loading } from "../../components/ui/Loading";
import { ErrorState } from "../../components/ui/ErrorState";
import { LineChart, type Point } from "../../components/ui/LineChart";
import { ItemSearch } from "../items/ItemSearch";
import { historyById, type FullHistoryResponse } from "../../../lib/api";
import { Tooltip } from "../../components/ui/Tooltip";

type Range = "24h" | "7d" | "30d" | "all";

type ChartSeries = {
  key: string;
  name: string;
  points: Point[];
  stroke?: string;
  dash?: string;
};

function errToString(e: unknown) {
  if (e instanceof Error) return e.message;
  try {
    return JSON.stringify(e);
  } catch {
    return String(e);
  }
}

function fmtMoneyFromCents(cents: number) {
  const euros = cents / 100;
  return euros.toLocaleString(undefined, {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
  });
}

function toPricePoints(res: FullHistoryResponse): Point[] {
  return (res.history ?? []).map((p) => ({
    x: Date.parse(`${p.hour}:00Z`),
    y: typeof p.price === "number" ? p.price : null,
  }));
}

function normalizePct(points: Point[]): Point[] {
  const first = points.find((p) => typeof p.y === "number")?.y;
  if (typeof first !== "number" || first === 0) return points;

  return points.map((p) => ({
    x: p.x,
    y: typeof p.y === "number" ? (p.y / first - 1) * 100 : null,
  }));
}

function sliceByRange(points: Point[], range: Range, latestX: number | null) {
  if (range === "all") return points;
  if (!latestX) return points;

  const H = 60 * 60 * 1000;
  const windowMs =
    range === "24h" ? 24 * H : range === "7d" ? 24 * 7 * H : 24 * 30 * H;

  const minX = latestX - windowMs;
  return points.filter((p) => p.x >= minX);
}

function SelectedRow(props: {
  label: string;
  value: string | null;
  onClear: () => void;
}) {
  if (!props.value) {
    return (
      <div className="muted" style={{ fontSize: 12, opacity: 0.85 }}>
        {props.label}: <span style={{ fontWeight: 800 }}>-</span>
      </div>
    );
  }

  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 10,
        padding: "8px 10px",
        borderRadius: 12,
        border: "1px solid rgba(255,255,255,0.10)",
        background: "rgba(255,255,255,0.03)",
        fontSize: 12,
      }}
    >
      <div style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
        <span className="muted">{props.label}: </span>
        <span style={{ fontWeight: 850 }}>{props.value}</span>
      </div>

      <button
        onClick={props.onClear}
        style={{
          border: "1px solid rgba(255,255,255,0.10)",
          background: "rgba(255,255,255,0.02)",
          color: "rgba(231,238,252,0.90)",
          borderRadius: 10,
          padding: "6px 8px",
          cursor: "pointer",
          fontWeight: 900,
          lineHeight: 1,
        }}
        title="Clear selection"
      >
        ✕
      </button>
    </div>
  );
}

export function ComparePage() {
  const [idA, setIdA] = useState<string | null>(null);
  const [idB, setIdB] = useState<string | null>(null);

  const [histA, setHistA] = useState<FullHistoryResponse | null>(null);
  const [histB, setHistB] = useState<FullHistoryResponse | null>(null);

  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<unknown>(null);

  const [mode, setMode] = useState<"price" | "percent">("percent");
  const [range, setRange] = useState<Range>("all");

  const [showA, setShowA] = useState(true);
  const [showB, setShowB] = useState(true);

  useEffect(() => {
    if (!idA || !idB) return;

    const aId = idA;
    const bId = idB;

    let cancelled = false;

    async function load() {
      setLoading(true);
      setErr(null);

      try {
        const [a, b] = await Promise.all([historyById(aId), historyById(bId)]);
        if (!cancelled) {
          setHistA(a as FullHistoryResponse);
          setHistB(b as FullHistoryResponse);
        }
      } catch (e) {
        if (!cancelled) setErr(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    return () => {
      cancelled = true;
    };
  }, [idA, idB]);

  const { series } = useMemo(() => {
    if (!histA || !histB || !idA || !idB) {
      return { series: [] as ChartSeries[] };
    }

    const aBase = toPricePoints(histA);
    const bBase = toPricePoints(histB);

    const latestA = aBase.length ? aBase[aBase.length - 1]!.x : null;
    const latestB = bBase.length ? bBase[bBase.length - 1]!.x : null;
    const latest = Math.max(latestA ?? 0, latestB ?? 0) || null;

    const aWindow = sliceByRange(aBase, range, latest);
    const bWindow = sliceByRange(bBase, range, latest);

    const aPoints = mode === "percent" ? normalizePct(aWindow) : aWindow;
    const bPoints = mode === "percent" ? normalizePct(bWindow) : bWindow;

    const out: ChartSeries[] = [];

    if (showA) {
      out.push({
        key: "A",
        name: idA,
        points: aPoints,
        stroke: "rgba(80,170,255,0.95)",
      });
    }

    if (showB) {
      out.push({
        key: "B",
        name: idB,
        points: bPoints,
        stroke: "rgba(255,180,60,0.95)",
        dash: "6 4",
      });
    }

    return { series: out };
  }, [histA, histB, idA, idB, mode, range, showA, showB]);

  const canRenderChart = !loading && err == null && series.length >= 1;

  return (
    <div className="page">
      <div className="row1">
        <Card
          title="Compare items"
          collapsible={false}
          right={
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                flexWrap: "wrap",
              }}
            ></div>
          }
        >
          <div style={{ display: "grid", gap: 12 }}>
            <div style={{ display: "grid", gap: 8 }}>
              <div className="muted" style={{ fontSize: 12 }}>
                Item A
              </div>

              <ItemSearch
                placeholder={idA ? `A: ${idA}` : "Select item A..."}
                overlayPlaceholder='Search item A (e.g. "Asiimov")'
                onSelect={(csfloatId) => {
                  setIdA(csfloatId);
                  setShowA(true);
                }}
              />

              <SelectedRow
                label="Selected A"
                value={idA}
                onClear={() => {
                  setIdA(null);
                  setHistA(null);
                }}
              />
            </div>

            <div style={{ display: "grid", gap: 8 }}>
              <div className="muted" style={{ fontSize: 12 }}>
                Item B
              </div>

              <ItemSearch
                placeholder={idB ? `B: ${idB}` : "Select item B..."}
                overlayPlaceholder='Search item B (e.g. "Dragon Lore")'
                onSelect={(csfloatId) => {
                  setIdB(csfloatId);
                  setShowB(true);
                }}
              />

              <SelectedRow
                label="Selected B"
                value={idB}
                onClear={() => {
                  setIdB(null);
                  setHistB(null);
                }}
              />
            </div>
          </div>
        </Card>
      </div>

      {loading && <Loading label="Loading comparison..." />}

      {err != null && (
        <ErrorState title="Comparison failed" error={errToString(err)} />
      )}

      {canRenderChart && (
        <div className="row1">
          <Card
            title={
              mode === "price"
                ? "Price comparison (€)"
                : "Normalized performance (%)"
            }
            collapsible={false}
            right={
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  flexWrap: "wrap",
                }}
              >
                <Tooltip
                  side="bottom"
                  maxWidth={250}
                  label={
                    <div>
                      <div style={{ fontWeight: 800, marginBottom: 6 }}>
                        Compare price performance between two items over time.
                        right=
                        {
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              flexWrap: "wrap",
                            }}
                          >
                            <Tooltip
                              side="bottom"
                              maxWidth={250}
                              label={
                                <div>
                                  <div
                                    style={{ fontWeight: 800, marginBottom: 6 }}
                                  >
                                    Compare price performance between two items
                                    over time.
                                  </div>

                                  <div
                                    style={{
                                      opacity: 0.95,
                                      display: "grid",
                                      gap: 6,
                                    }}
                                  >
                                    <div>
                                      • € Price — shows the raw market price.
                                    </div>

                                    <div>
                                      • % Change — normalizes both items to
                                      their starting value so relative
                                      performance can be compared.
                                    </div>

                                    <div>
                                      Use Range to zoom into recent history, and
                                      Overlays to toggle items on or off.
                                    </div>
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
                                ?
                              </span>
                            </Tooltip>

                            <span className="muted" style={{ fontSize: 12 }}>
                              Overlays
                            </span>

                            <label
                              style={{
                                display: "flex",
                                gap: 6,
                                alignItems: "center",
                                fontSize: 12,
                                cursor: idA ? "pointer" : "not-allowed",
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={showA}
                                onChange={(e) => setShowA(e.target.checked)}
                                disabled={!idA}
                                style={{
                                  cursor: idA ? "pointer" : "not-allowed",
                                }}
                              />
                              Show A
                            </label>

                            <label
                              style={{
                                display: "flex",
                                gap: 6,
                                alignItems: "center",
                                fontSize: 12,
                                cursor: idB ? "pointer" : "not-allowed",
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={showB}
                                onChange={(e) => setShowB(e.target.checked)}
                                disabled={!idB}
                                style={{
                                  cursor: idB ? "pointer" : "not-allowed",
                                }}
                              />
                              Show B
                            </label>

                            <span style={{ opacity: 0.35 }}>•</span>

                            <button
                              onClick={() => setMode("price")}
                              className={
                                mode === "price" ? "pill pill-ok" : "pill"
                              }
                              style={{ cursor: "pointer" }}
                            >
                              € Price
                            </button>

                            <button
                              onClick={() => setMode("percent")}
                              className={
                                mode === "percent" ? "pill pill-ok" : "pill"
                              }
                              style={{ cursor: "pointer" }}
                            >
                              % Change
                            </button>

                            <span style={{ opacity: 0.35 }}>•</span>

                            <span className="muted" style={{ fontSize: 12 }}>
                              Range
                            </span>

                            <select
                              value={range}
                              onChange={(e) =>
                                setRange(e.target.value as Range)
                              }
                              style={{
                                padding: "8px 10px",
                                borderRadius: 12,
                                border: "1px solid rgba(255,255,255,0.10)",
                                background: "rgba(255,255,255,0.03)",
                                color: "rgba(231,238,252,0.95)",
                                outline: "none",
                                cursor: "pointer",
                              }}
                            >
                              <option value="24h">24h</option>
                              <option value="7d">7d</option>
                              <option value="30d">30d</option>
                              <option value="all">all</option>
                            </select>
                          </div>
                        }
                      </div>

                      <div style={{ opacity: 0.95, display: "grid", gap: 6 }}>
                        <div>• € Price — shows the raw market price.</div>

                        <div>
                          • % Change — normalizes both items to their starting
                          value so relative performance can be compared.
                        </div>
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
                    ?
                  </span>
                </Tooltip>

                <span className="muted" style={{ fontSize: 12 }}>
                  Overlays
                </span>

                <label
                  style={{
                    display: "flex",
                    gap: 6,
                    alignItems: "center",
                    fontSize: 12,
                    cursor: idA ? "pointer" : "not-allowed",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={showA}
                    onChange={(e) => setShowA(e.target.checked)}
                    disabled={!idA}
                    style={{ cursor: idA ? "pointer" : "not-allowed" }}
                  />
                  Show A
                </label>

                <label
                  style={{
                    display: "flex",
                    gap: 6,
                    alignItems: "center",
                    fontSize: 12,
                    cursor: idB ? "pointer" : "not-allowed",
                  }}
                >
                  <input
                    type="checkbox"
                    checked={showB}
                    onChange={(e) => setShowB(e.target.checked)}
                    disabled={!idB}
                    style={{ cursor: idB ? "pointer" : "not-allowed" }}
                  />
                  Show B
                </label>

                <span style={{ opacity: 0.35 }}>•</span>

                <button
                  onClick={() => setMode("price")}
                  className={mode === "price" ? "pill pill-ok" : "pill"}
                  style={{ cursor: "pointer" }}
                >
                  € Price
                </button>

                <button
                  onClick={() => setMode("percent")}
                  className={mode === "percent" ? "pill pill-ok" : "pill"}
                  style={{ cursor: "pointer" }}
                >
                  % Change
                </button>

                <span style={{ opacity: 0.35 }}>•</span>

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
                    cursor: "pointer",
                  }}
                >
                  <option value="24h">24h</option>
                  <option value="7d">7d</option>
                  <option value="30d">30d</option>
                  <option value="all">all</option>
                </select>
              </div>
            }
          >
            <LineChart
              title="Comparison"
              series={series}
              height={420}
              framed={false}
              formatY={(v) => {
                if (!Number.isFinite(v)) return "-";
                return mode === "price"
                  ? fmtMoneyFromCents(v)
                  : `${v.toFixed(2)}%`;
              }}
            />
          </Card>
        </div>
      )}
    </div>
  );
}
