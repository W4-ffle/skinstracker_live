import { useEffect, useMemo, useState } from "react";
import { itemIcons, marketTopMovers } from "../../../lib/api";
import { Card } from "../../components/ui/Card";
import { Loading } from "../../components/ui/Loading";
import { ErrorState } from "../../components/ui/ErrorState";
import { fmtInt, fmtPct } from "../../../lib/fmt";

function fmtMoneyFromCents(cents: number) {
  const euros = cents / 100;
  return euros.toLocaleString(undefined, {
    style: "currency",
    currency: "EUR",
    maximumFractionDigits: 2,
  });
}

function PctBadge(props: { pct: number }) {
  const up = props.pct > 0;
  const down = props.pct < 0;
  const arrow = up ? "▲" : down ? "▼" : "•";
  const pctAsPercent = props.pct * 100;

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
        fontWeight: 800,
        whiteSpace: "nowrap",
        justifyContent: "center",
        minWidth: 86,
        maxWidth: 110,
      }}
      title="Hourly price % change"
    >
      <span style={{ fontSize: 11, opacity: 0.9 }}>{arrow}</span>
      <span>{fmtPct(pctAsPercent, 2)}</span>
    </span>
  );
}

function SortPill(props: { dir: "pos" | "neg"; onToggle: () => void }) {
  const label = props.dir === "pos" ? "Price movers ▲" : "Price movers ▼";
  const title =
    props.dir === "pos"
      ? "Sorting: highest positive % first. Click to switch to most negative first."
      : "Sorting: most negative % first. Click to switch to highest positive first.";

  return (
    <button
      type="button"
      onClick={props.onToggle}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 6,
        padding: "4px 10px",
        borderRadius: 999,
        border: "1px solid rgba(255,180,60,0.35)",
        background: "rgba(255,180,60,0.10)",
        color: "rgba(255,230,190,0.95)",
        fontSize: 12,
        fontWeight: 800,
        whiteSpace: "nowrap",
        cursor: "pointer",
      }}
      title={title}
    >
      {label}
    </button>
  );
}

function getCurQty(m: any): number | null {
  const candidates = [
    m.cur_quantity,
    m.cur_qty,
    m.quantity,
    m.curQuantity,
    m.curQty,
  ];
  for (const v of candidates) {
    const n = typeof v === "number" ? v : Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

function isSouvenirCharm(nameOrId: string) {
  const s = (nameOrId || "").toLowerCase();
  return s.includes("souvenir charm") || s.includes("charm |");
}

function isMusicKit(nameOrId: string) {
  const s = (nameOrId || "").toLowerCase();
  return s.includes("music kit") || s.includes("music kit |");
}

const MUSIC_KIT_FALLBACK_SRC = "/img/fallbacks/music-kit.png";
const SOUVENIR_CHARM_FALLBACK_SRC = "/img/fallbacks/souvenir-charm.png";

function getIconSrcForRow(id: string, iconFromApi: string | null) {
  if (iconFromApi) return iconFromApi;

  if (isSouvenirCharm(id)) return SOUVENIR_CHARM_FALLBACK_SRC;
  if (isMusicKit(id)) return MUSIC_KIT_FALLBACK_SRC;

  return null;
}

function parseMaybeNumber(s: string): number | null {
  const t = s.trim();
  if (!t) return null;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

export function TopMovers(props: { onSelect?: (csfloatId: string) => void }) {
  const FETCH_LIMIT = 200;
  const PAGE_SIZE = 10;

  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<unknown>(null);
  const [data, setData] = useState<any>(null);

  const [icons, setIcons] = useState<Record<string, string | null>>({});

  const [qtyMinText, setQtyMinText] = useState("");
  const [qtyMaxText, setQtyMaxText] = useState("");

  const qtyMin = useMemo(() => parseMaybeNumber(qtyMinText), [qtyMinText]);
  const qtyMax = useMemo(() => parseMaybeNumber(qtyMaxText), [qtyMaxText]);

  const [page, setPage] = useState(1);
  const [sortDir, setSortDir] = useState<"pos" | "neg">("pos");

  useEffect(() => {
    let cancelled = false;

    async function run() {
      setLoading(true);
      setErr(null);
      try {
        const r = await marketTopMovers(FETCH_LIMIT);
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

  const moversRaw = useMemo(() => (data?.movers ?? []) as any[], [data]);

  const moversSorted = useMemo(() => {
    const arr = [...moversRaw];

    arr.sort((a, b) => {
      const pa = Number(a?.pct_change);
      const pb = Number(b?.pct_change);

      const aOk = Number.isFinite(pa);
      const bOk = Number.isFinite(pb);
      if (!aOk && !bOk) return 0;
      if (!aOk) return 1;
      if (!bOk) return -1;

      return sortDir === "pos" ? pb - pa : pa - pb;
    });

    return arr;
  }, [moversRaw, sortDir]);

  const moversFiltered = useMemo(() => {
    if (qtyMin == null && qtyMax == null) return moversSorted;

    return moversSorted.filter((m) => {
      const q = getCurQty(m);
      if (q == null) return false;
      if (qtyMin != null && q < qtyMin) return false;
      if (qtyMax != null && q > qtyMax) return false;
      return true;
    });
  }, [moversSorted, qtyMin, qtyMax]);

  useEffect(() => {
    setPage(1);
  }, [qtyMin, qtyMax, sortDir, moversRaw.length]);

  const totalPages = useMemo(() => {
    return Math.max(1, Math.ceil(moversFiltered.length / PAGE_SIZE));
  }, [moversFiltered.length]);

  useEffect(() => {
    setPage((p) => Math.min(Math.max(1, p), totalPages));
  }, [totalPages]);

  const moversPage = useMemo(() => {
    const start = (page - 1) * PAGE_SIZE;
    return moversFiltered.slice(start, start + PAGE_SIZE);
  }, [moversFiltered, page]);

  const errMsg = err instanceof Error ? err.message : err ? String(err) : "";

  useEffect(() => {
    let cancelled = false;

    async function loadIcons() {
      const ids = Array.from(
        new Set(moversPage.map((m) => String(m.csfloat_id)).filter(Boolean))
      );
      if (ids.length === 0) return;

      const missing = ids.filter((id) => icons[id] == null);
      if (missing.length === 0) return;

      try {
        const res = await itemIcons(missing);
        if (cancelled) return;
        setIcons((prev) => ({ ...prev, ...(res.icons ?? {}) }));
      } catch {}
    }

    loadIcons();
    return () => {
      cancelled = true;
    };
  }, [moversPage]);

  const filterUI = (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        flexWrap: "wrap",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="muted" style={{ fontSize: 12 }}>
          Qty
        </span>

        <input
          value={qtyMinText}
          onChange={(e) => setQtyMinText(e.target.value)}
          placeholder="min"
          inputMode="numeric"
          style={{
            width: 76,
            padding: "6px 8px",
            borderRadius: 12,
            border: "1px solid rgba(255,255,255,0.16)",
            background: "rgba(255,255,255,0.04)",
            color: "rgba(231,238,252,0.95)",
            outline: "none",
            fontSize: 12,
          }}
          title="Minimum current quantity"
        />

        <span className="muted" style={{ fontSize: 12 }}>
          –
        </span>

        <input
          value={qtyMaxText}
          onChange={(e) => setQtyMaxText(e.target.value)}
          placeholder="max"
          inputMode="numeric"
          style={{
            width: 76,
            padding: "6px 8px",
            borderRadius: 12,
            border: "1px solid rgba(255,255,255,0.16)",
            background: "rgba(255,255,255,0.04)",
            color: "rgba(231,238,252,0.95)",
            outline: "none",
            fontSize: 12,
          }}
          title="Maximum current quantity"
        />

        <button
          type="button"
          onClick={() => {
            setQtyMinText("");
            setQtyMaxText("");
          }}
          style={{
            padding: "6px 9px",
            borderRadius: 12,
            border: "1px solid rgba(255,255,255,0.16)",
            background: "rgba(255,255,255,0.04)",
            color: "rgba(231,238,252,0.92)",
            cursor: "pointer",
            fontSize: 12,
            fontWeight: 800,
          }}
          title="Clear quantity filter"
        >
          Clear
        </button>
        <SortPill
          dir={sortDir}
          onToggle={() => setSortDir((d) => (d === "pos" ? "neg" : "pos"))}
        />
      </div>
    </div>
  );

  const btnBase: React.CSSProperties = {
    padding: "6px 9px",
    borderRadius: 12,
    border: "1px solid rgba(255,255,255,0.16)",
    background: "rgba(255,255,255,0.04)",
    color: "rgba(231,238,252,0.92)",
    cursor: "pointer",
    fontSize: 12,
    fontWeight: 800,
    whiteSpace: "nowrap",
  };

  return (
    <Card title="Top Movers (hourly)" right={filterUI}>
      <div className="muted" style={{ fontSize: 12, marginBottom: 10 }}>
        {data?.prev_hour && data?.cur_hour ? (
          <>
            {data.prev_hour} → {data.cur_hour} • fetched{" "}
            {fmtInt(moversRaw.length)} • showing {fmtInt(moversFiltered.length)}{" "}
            • ranked by <b>price %</b> (
            {sortDir === "pos" ? "positive" : "negative"})
            {(qtyMin != null || qtyMax != null) && (
              <>
                {" "}
                • qty:{" "}
                <b>
                  {qtyMin != null ? `≥ ${fmtInt(qtyMin)}` : "any"}{" "}
                  {qtyMax != null ? `≤ ${fmtInt(qtyMax)}` : ""}
                </b>
              </>
            )}
          </>
        ) : (
          <span>&nbsp;</span>
        )}
      </div>

      {loading ? (
        <Loading label="Loading top movers..." />
      ) : err ? (
        <ErrorState title="Top movers failed" error={errMsg} />
      ) : (
        <>
          <div style={{ width: "100%", overflowX: "hidden" }}>
            <table
              style={{
                width: "100%",
                borderCollapse: "collapse",
                fontSize: 13,
                tableLayout: "fixed",
              }}
            >
              <thead>
                <tr className="muted" style={{ textAlign: "left" }}>
                  <th style={{ padding: "8px 10px", width: "52%" }}>Item</th>
                  <th style={{ padding: "8px 10px", width: 120 }}>Prev</th>
                  <th style={{ padding: "8px 10px", width: 120 }}>Cur</th>
                  <th style={{ padding: "8px 10px", width: 110 }}>Qty</th>
                  <th
                    style={{
                      padding: "8px 10px",
                      width: 120,
                      textAlign: "right",
                    }}
                  >
                    %
                  </th>
                </tr>
              </thead>

              <tbody>
                {moversPage.map((m: any) => {
                  const id = String(m.csfloat_id);
                  const prev = Number(m.prev_price);
                  const cur = Number(m.cur_price);
                  const pct = Number(m.pct_change);

                  const icon = getIconSrcForRow(id, icons[id] ?? null);
                  const qty = getCurQty(m);

                  return (
                    <tr key={id}>
                      <td
                        style={{
                          padding: "12px 10px",
                          borderTop: "1px solid rgba(255,255,255,0.06)",
                        }}
                      >
                        <button
                          onClick={() => props.onSelect?.(id)}
                          style={{
                            textAlign: "left",
                            padding: 0,
                            border: "none",
                            background: "transparent",
                            color: "rgba(231,238,252,0.95)",
                            cursor: props.onSelect ? "pointer" : "default",
                            fontWeight: 750,
                            width: "100%",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                            display: "flex",
                            alignItems: "center",
                            gap: 10,
                          }}
                          title="View full history"
                        >
                          <span
                            style={{
                              width: 64,
                              height: 48,
                              borderRadius: 8,
                              border: "1px solid rgba(255,255,255,0.10)",
                              background: "rgba(255,255,255,0.03)",
                              display: "inline-flex",
                              alignItems: "center",
                              justifyContent: "center",
                              flex: "0 0 auto",
                              overflow: "hidden",
                            }}
                          >
                            {icon ? (
                              <img
                                src={icon}
                                alt=""
                                width={64}
                                height={48}
                                loading="lazy"
                                style={{
                                  display: "block",
                                  width: 64,
                                  height: 48,
                                }}
                                onError={(e) => {
                                  (
                                    e.currentTarget as HTMLImageElement
                                  ).style.display = "none";
                                }}
                              />
                            ) : null}
                          </span>

                          <span
                            style={{
                              overflow: "hidden",
                              textOverflow: "ellipsis",
                              whiteSpace: "nowrap",
                              display: "block",
                              minWidth: 0,
                            }}
                          >
                            {id}
                          </span>
                        </button>
                      </td>

                      <td
                        style={{
                          padding: "12px 10px",
                          borderTop: "1px solid rgba(255,255,255,0.06)",
                          fontVariantNumeric: "tabular-nums",
                        }}
                        title={Number.isFinite(prev) ? String(prev) : ""}
                      >
                        {Number.isFinite(prev) ? fmtMoneyFromCents(prev) : "-"}
                      </td>

                      <td
                        style={{
                          padding: "12px 10px",
                          borderTop: "1px solid rgba(255,255,255,0.06)",
                          fontVariantNumeric: "tabular-nums",
                          fontWeight: 750,
                        }}
                        title={Number.isFinite(cur) ? String(cur) : ""}
                      >
                        {Number.isFinite(cur) ? fmtMoneyFromCents(cur) : "-"}
                      </td>

                      <td
                        style={{
                          padding: "12px 10px",
                          borderTop: "1px solid rgba(255,255,255,0.06)",
                          fontVariantNumeric: "tabular-nums",
                        }}
                        title={qty != null ? String(qty) : ""}
                      >
                        {qty != null ? fmtInt(qty) : "-"}
                      </td>

                      <td
                        style={{
                          padding: "12px 10px",
                          borderTop: "1px solid rgba(255,255,255,0.06)",
                          textAlign: "right",
                        }}
                      >
                        {Number.isFinite(pct) ? <PctBadge pct={pct} /> : "-"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>

            {(qtyMin != null || qtyMax != null) &&
            moversRaw.length > moversFiltered.length ? (
              <div className="muted" style={{ fontSize: 12, marginTop: 10 }}>
                Filtered out {fmtInt(moversRaw.length - moversFiltered.length)}{" "}
                rows (missing qty or outside range).
              </div>
            ) : null}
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
  );
}
