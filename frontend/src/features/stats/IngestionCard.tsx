import { useEffect, useState } from "react";
import { Card } from "../../components/ui/Card";
import { ErrorState } from "../../components/ui/ErrorState";
import { Loading } from "../../components/ui/Loading";
import {
  ingestionStatusByJob,
  type IngestionRun,
} from "../../../lib/ingestion";

type ErrorSample = { at?: string; message: string };

function pillStyles(status: IngestionRun["status"]) {
  if (status === "success")
    return {
      border: "rgba(0,220,140,0.35)",
      bg: "rgba(0,220,140,0.12)",
      color: "rgba(140,255,215,0.95)",
    };
  if (status === "running")
    return {
      border: "rgba(255,180,60,0.35)",
      bg: "rgba(255,180,60,0.10)",
      color: "rgba(255,230,190,0.95)",
    };
  return {
    border: "rgba(255,80,80,0.35)",
    bg: "rgba(255,80,80,0.12)",
    color: "rgba(255,220,220,0.95)",
  };
}

function fmtUtc(s?: string) {
  if (!s) return "-";
  return s.replace("T", " ").replace("Z", "");
}

export function IngestionCard(props: { job: string; title?: string }) {
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<unknown>(null);
  const [run, setRun] = useState<IngestionRun | null>(null);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      setLoading(true);
      setErr(null);
      try {
        const res = await ingestionStatusByJob(props.job);
        if (!cancelled) setRun(res.run);
      } catch (e) {
        if (!cancelled) setErr(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    const t = window.setInterval(load, 30_000);
    return () => {
      cancelled = true;
      window.clearInterval(t);
    };
  }, [props.job]);

  return (
    <Card
      title={props.title ?? props.job}
      collapsible={false}
      right={
        run?.status ? (
          <span
            style={{
              padding: "4px 10px",
              borderRadius: 999,
              border: `1px solid ${pillStyles(run.status).border}`,
              background: pillStyles(run.status).bg,
              color: pillStyles(run.status).color,
              fontSize: 12,
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: 0.4,
            }}
            title="Ingestion status"
          >
            {run.status}
          </span>
        ) : null
      }
    >
      {loading && <Loading label="Loading ingestion status..." />}
      {err != null && (
        <ErrorState title="Failed to load ingestion status" error={err} />
      )}

      {!loading && err == null && (
        <div style={{ display: "grid", gap: 8 }}>
          <div style={{ display: "grid", gap: 4 }}>
            <div className="muted" style={{ fontSize: 12 }}>
              Last run
            </div>
            <div style={{ fontWeight: 750 }}>
              {run?.finished_at
                ? fmtUtc(run.finished_at)
                : fmtUtc(run?.started_at)}
            </div>
          </div>

          <div
            style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}
          >
            <div>
              <div className="muted" style={{ fontSize: 12 }}>
                Records
              </div>
              <div style={{ fontWeight: 750 }}>
                {typeof run?.records_processed === "number"
                  ? run.records_processed.toLocaleString()
                  : "-"}
              </div>
            </div>

            <div>
              <div className="muted" style={{ fontSize: 12 }}>
                Errors
              </div>
              <div style={{ fontWeight: 750 }}>
                {typeof run?.errors_count === "number" ? run.errors_count : "-"}
              </div>
            </div>
          </div>

          {run?.errors_sample?.length ? (
            <div style={{ marginTop: 4, fontSize: 12, opacity: 0.9 }}>
              <div className="muted" style={{ marginBottom: 4 }}>
                Latest errors
              </div>
              <div style={{ display: "grid", gap: 4 }}>
                {(run.errors_sample as ErrorSample[])
                  .slice(0, 3)
                  .map((e, idx) => (
                    <div
                      key={idx}
                      style={{
                        border: "1px solid rgba(255,255,255,0.08)",
                        background: "rgba(255,255,255,0.03)",
                        borderRadius: 10,
                        padding: "8px 10px",
                        fontFamily:
                          "ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace",
                        fontSize: 11,
                        whiteSpace: "nowrap",
                        overflow: "hidden",
                        textOverflow: "ellipsis",
                      }}
                      title={e.message}
                    >
                      {e.message}
                    </div>
                  ))}
              </div>
            </div>
          ) : null}
        </div>
      )}
    </Card>
  );
}
