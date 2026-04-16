import type { ApiError } from "../../../lib/api";

export function ErrorState(props: {
  title: string;
  error: unknown;
  hint?: string;
}) {
  const e = props.error as ApiError | any;

  return (
    <div
      style={{
        border: "1px solid rgba(255,80,80,0.35)",
        background: "rgba(120,20,35,0.25)",
        borderRadius: 14,
        padding: 14,
      }}
    >
      <div style={{ fontWeight: 750, marginBottom: 6 }}>{props.title}</div>
      <div style={{ color: "rgba(255,220,220,0.9)" }}>
        {e?.message ?? String(props.error)}
      </div>

      {(e?.status || e?.url) && (
        <div style={{ marginTop: 8, fontSize: 12, opacity: 0.8 }}>
          {e?.status ? <>HTTP {e.status}</> : null}
          {e?.url ? <> • {e.url}</> : null}
        </div>
      )}

      {props.hint && (
        <div style={{ marginTop: 10, fontSize: 12, opacity: 0.85 }}>
          {props.hint}
        </div>
      )}
    </div>
  );
}
