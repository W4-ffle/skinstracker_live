export function Loading(props: { label?: string }) {
  return (
    <div
      style={{
        border: "1px dashed rgba(255,255,255,0.18)",
        borderRadius: 14,
        padding: 14,
        color: "rgba(231,238,252,0.75)",
      }}
    >
      {props.label ?? "Loading..."}
    </div>
  );
}
