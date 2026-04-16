import {
  ReactNode,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

export function Tooltip(props: {
  label: ReactNode;
  children: ReactNode;
  side?: "top" | "bottom";
  maxWidth?: number;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);

  const side = props.side ?? "top";
  const maxWidth = props.maxWidth ?? 320;

  const anchorRef = useRef<HTMLSpanElement | null>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  function computePos() {
    const el = anchorRef.current;
    if (!el) return;

    const r = el.getBoundingClientRect();
    const gap = 8;

    const top = side === "top" ? r.top - gap : r.bottom + gap;
    const left = r.left + r.width / 2;

    setPos({ top, left });
  }

  useLayoutEffect(() => {
    if (!open) return;
    computePos();
  }, [open, side]);

  useEffect(() => {
    if (!open) return;

    const onScroll = () => computePos();
    const onResize = () => computePos();

    window.addEventListener("scroll", onScroll, true);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("scroll", onScroll, true);
      window.removeEventListener("resize", onResize);
    };
  }, [open, side]);

  const bubble =
    open && pos
      ? createPortal(
          <span
            id={id}
            role="tooltip"
            style={{
              position: "fixed",
              zIndex: 9999999,
              top: pos.top,
              left: pos.left,
              transform:
                side === "top"
                  ? "translate(-50%, -100%)"
                  : "translate(-50%, 0)",
              width: maxWidth,
              maxWidth: "calc(100vw - 40px)",
              padding: "10px 12px",
              borderRadius: 12,
              border: "1px solid rgba(255,255,255,0.12)",
              background: "rgba(15, 22, 36, 0.98)",
              color: "rgba(231,238,252,0.92)",
              fontSize: 12,
              lineHeight: 1.45,
              boxShadow: "0 12px 30px rgba(0,0,0,0.45)",
              pointerEvents: "none",
            }}
          >
            {props.label}

            <span
              style={{
                position: "absolute",
                left: "50%",
                transform: "translateX(-50%)",
                width: 0,
                height: 0,
                borderLeft: "7px solid transparent",
                borderRight: "7px solid transparent",
                ...(side === "top"
                  ? {
                      top: "100%",
                      borderTop: "7px solid rgba(15, 22, 36, 0.98)",
                    }
                  : {
                      bottom: "100%",
                      borderBottom: "7px solid rgba(15, 22, 36, 0.98)",
                    }),
              }}
            />
          </span>,
          document.body,
        )
      : null;

  return (
    <span
      ref={anchorRef}
      style={{ position: "relative", display: "inline-flex" }}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
      aria-describedby={id}
    >
      {props.children}
      {bubble}
    </span>
  );
}
