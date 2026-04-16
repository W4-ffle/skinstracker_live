import { ReactNode, useId, useState } from "react";

export function Card(props: {
  title: string;
  right?: ReactNode;
  children: ReactNode;
  defaultCollapsed?: boolean;
  collapsible?: boolean;
}) {
  const id = useId();
  const collapsible = props.collapsible ?? true;
  const [collapsed, setCollapsed] = useState<boolean>(
    props.defaultCollapsed ?? false
  );

  return (
    <section className={`card ${collapsed ? "is-collapsed" : ""}`}>
      <div className="card-header">
        <button
          type="button"
          className={`card-toggle ${collapsible ? "" : "disabled"}`}
          onClick={() => collapsible && setCollapsed((v) => !v)}
          aria-expanded={!collapsed}
          aria-controls={id}
        >
          <span className="card-title">{props.title}</span>
          <span className="card-toggle-icon" aria-hidden="true">
            {collapsed ? "▸" : "▾"}
          </span>
        </button>

        <div className="card-right">{props.right}</div>
      </div>

      <div id={id} className="card-body" hidden={collapsed}>
        {props.children}
      </div>
    </section>
  );
}
