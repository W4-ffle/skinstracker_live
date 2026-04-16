import { NavLink } from "react-router-dom";
import { cls } from "../../../lib/fmt";

export function Sidebar(props: { apiHostLabel: string }) {
  const item = (to: string, label: string) => (
    <NavLink
      to={to}
      className={({ isActive }) => cls("navbtn", isActive && "active")}
      style={({ isActive }) => ({
        display: "block",
        width: "100%",
        textDecoration: "none",
        textAlign: "left",
        padding: "10px 12px",
        marginBottom: 8,
        borderRadius: 12,
        border: "1px solid rgba(255,255,255,0.08)",
        background: isActive
          ? "rgba(65,105,225,0.20)"
          : "rgba(255,255,255,0.02)",
        color: "rgba(231,238,252,0.95)",
        cursor: "pointer",
      })}
    >
      {label}
    </NavLink>
  );

  return (
    <aside className="sidebar">
      <div
        style={{
          display: "flex",
          alignItems: "center",
          marginBottom: 18,
        }}
      >
        <NavLink
          to="/"
          title="Go to Dashboard"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 12,
            textDecoration: "none",
            color: "inherit",
            cursor: "pointer",
          }}
        >
          <div
            style={{
              width: 52,
              height: 52,
              borderRadius: 16,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "1px solid rgba(255,255,255,0.10)",
              background: "rgba(255,255,255,0.03)",
              overflow: "hidden",
              flex: "0 0 auto",
            }}
          >
            <img
              src="/favicon.png"
              alt="SkinsTracker"
              style={{
                width: "92%",
                height: "92%",
                objectFit: "contain",
                display: "block",
                pointerEvents: "none",
                userSelect: "none",
              }}
            />
          </div>

          <div style={{ display: "grid", gap: 2 }}>
            <div style={{ fontWeight: 800, lineHeight: 1.1 }}>SkinsTracker</div>
            <div className="muted" style={{ fontSize: 12, lineHeight: 1.1 }}>
              Market Dashboard
            </div>
          </div>
        </NavLink>
      </div>

      {item("/", "Dashboard")}
      {item("/compare", "Compare")}
      {item("/alerts", "Market Signals")}
      {item("/stats", "DB Stats")}

      <div
        style={{
          marginTop: 18,
          paddingTop: 14,
          borderTop: "1px solid rgba(255,255,255,0.08)",
        }}
      />
    </aside>
  );
}
