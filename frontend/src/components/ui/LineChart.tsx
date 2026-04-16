import { useMemo } from "react";
import {
  ResponsiveContainer,
  LineChart as RLineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  Label,
} from "recharts";

export type Point = { x: number; y: number | null };

function fmtDateTime(ms: number) {
  const d = new Date(ms);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd} ${hh}:00`;
}

type UpdateEvent = {
  key: string;
  at: string;
  label: string;
  kind?: "major" | "minor";
};

const CS2_UPDATES: UpdateEvent[] = [
  {
    key: "tradeup-knife-glove-shock",
    at: "2025-10-23T00:00",
    label: "Knife/Glove Trade-Up Shock",
    kind: "major",
  },
  {
    key: "major-update-dec-18",
    at: "2025-12-18T00:00",
    label: "Major CS2 Update",
    kind: "major",
  },
  {
    key: "major-update-feb-25",
    at: "2026-02-25T00:00",
    label: "Major CS2 Update",
    kind: "major",
  },
];

function hourKeyToMs(hourKey: string): number {
  const iso = `${hourKey}:00Z`;
  const ms = Date.parse(iso);
  return Number.isFinite(ms) ? ms : 0;
}

export type Series = {
  key: string;
  name: string;
  points: Point[];
  stroke?: string;
  dash?: string;

  dotsOnly?: boolean;
  dotRadius?: number;
};

export function LineChart(props: {
  title: string;
  points?: Point[];
  series?: Series[];
  height?: number;
  formatY?: (y: number) => string;
  right?: React.ReactNode;
  framed?: boolean;
  yDomain?: [number, number];

  showUpdates?: boolean;

  labelMajorUpdatesOnly?: boolean;

  debugShowUpdateXs?: boolean;
}) {
  const height = props.height ?? 220;
  const framed = props.framed ?? true;
  const yLabel = (y: number) => (props.formatY ? props.formatY(y) : String(y));

  const showUpdates = props.showUpdates ?? true;
  const labelMajorUpdatesOnly = props.labelMajorUpdatesOnly ?? true;

  const series: Series[] = props.series ?? [
    { key: "y", name: props.title, points: props.points ?? [] },
  ];

  const byX = new Map<number, Record<string, any>>();
  for (const s of series) {
    for (const p of s.points) {
      const row = byX.get(p.x) ?? { x: p.x };
      row[s.key] = p.y;
      byX.set(p.x, row);
    }
  }
  const data = Array.from(byX.values()).sort((a, b) => a.x - b.x);

  const latest = (() => {
    const k = series[0]?.key;
    if (!k) return null;
    for (let i = data.length - 1; i >= 0; i--) {
      const v = data[i]?.[k];
      if (typeof v === "number") return v;
    }
    return null;
  })();

  const shellStyle = framed
    ? {
        border: "1px solid rgba(255,255,255,0.08)",
        background: "rgba(255,255,255,0.02)",
        borderRadius: 14,
        padding: 14,
      }
    : { padding: 0 };

  const minX = data.length ? Number(data[0]?.x) : null;
  const maxX = data.length ? Number(data[data.length - 1]?.x) : null;

  const updateLines = useMemo(() => {
    if (!showUpdates) return [];
    if (minX == null || maxX == null) return [];

    const lines = CS2_UPDATES.map((u) => ({ ...u, x: hourKeyToMs(u.at) }))
      .filter((u) => u.x >= minX && u.x <= maxX)
      .sort((a, b) => a.x - b.x);

    if (props.debugShowUpdateXs) {
      console.log("[LineChart] updateLines in-range:", {
        title: props.title,
        minX,
        maxX,
        lines,
        minX_fmt: fmtDateTime(minX),
        maxX_fmt: fmtDateTime(maxX),
      });
    }

    return lines;
  }, [showUpdates, minX, maxX, props.debugShowUpdateXs, props.title]);

  return (
    <div style={shellStyle}>
      <div
        style={{
          display: "flex",
          alignItems: "baseline",
          justifyContent: "space-between",
          gap: 10,
          marginBottom: 10,
        }}
      >
        <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
          <div style={{ fontWeight: 750 }}>{props.title}</div>
          <div style={{ fontSize: 12, opacity: 0.8 }}>
            {latest != null ? `Latest: ${yLabel(latest)}` : "No data"}
          </div>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {props.right}
        </div>
      </div>

      <div style={{ width: "100%", height }}>
        <ResponsiveContainer>
          <RLineChart
            data={data}
            margin={{ top: 10, right: 10, left: 0, bottom: 0 }}
          >
            <CartesianGrid stroke="rgba(255,255,255,0.08)" vertical={false} />

            <XAxis
              dataKey="x"
              type="number"
              domain={["dataMin", "dataMax"]}
              tickFormatter={(v) => fmtDateTime(Number(v))}
              tick={{ fill: "rgba(231,238,252,0.65)", fontSize: 11 }}
              axisLine={{ stroke: "rgba(255,255,255,0.10)" }}
              tickLine={{ stroke: "rgba(255,255,255,0.10)" }}
              minTickGap={20}
            />

            <YAxis
              domain={props.yDomain ?? ["auto", "auto"]}
              tickFormatter={(v) => yLabel(Number(v))}
              tick={{ fill: "rgba(231,238,252,0.65)", fontSize: 11 }}
              axisLine={{ stroke: "rgba(255,255,255,0.10)" }}
              tickLine={{ stroke: "rgba(255,255,255,0.10)" }}
              width={70}
            />

            <Tooltip
              contentStyle={{
                background: "rgba(15, 22, 36, 0.95)",
                border: "1px solid rgba(255,255,255,0.10)",
                borderRadius: 12,
                color: "rgba(231,238,252,0.95)",
              }}
              labelFormatter={(label) => fmtDateTime(Number(label))}
              formatter={(value: any, name: any) => {
                const s = series.find((ss) => ss.key === String(name));
                const label = s?.name ?? String(name);

                if (value == null) return ["-", label];
                const v = typeof value === "number" ? value : Number(value);
                if (!Number.isFinite(v)) return ["-", label];

                return [yLabel(v), label];
              }}
            />

            {updateLines.map((u) => {
              const major = u.kind === "major";

              const stroke = major
                ? "rgba(255,80,80,0.55)"
                : "rgba(255,255,255,0.28)";

              const labelFill = major
                ? "rgba(255,220,220,0.92)"
                : "rgba(231,238,252,0.80)";

              const shouldLabel = !labelMajorUpdatesOnly || major;

              return (
                <ReferenceLine
                  key={u.key}
                  x={u.x}
                  stroke={stroke}
                  strokeWidth={major ? 2 : 1}
                  strokeDasharray={major ? "6 6" : "3 6"}
                  ifOverflow="hidden"
                >
                  {shouldLabel ? (
                    <Label
                      value={u.label}
                      position="insideTopRight"
                      offset={8}
                      fill={labelFill}
                      fontSize={11}
                      fontWeight={800}
                    />
                  ) : null}
                </ReferenceLine>
              );
            })}

            {series.map((s, idx) => {
              const stroke =
                s.stroke ??
                (idx === 0
                  ? "rgba(80,170,255,0.95)"
                  : "rgba(180,200,255,0.75)");

              const dotsOnly = !!s.dotsOnly;

              return (
                <Line
                  key={s.key}
                  type="monotone"
                  dataKey={s.key}
                  stroke={dotsOnly ? "rgba(0,0,0,0)" : stroke}
                  strokeWidth={dotsOnly ? 0 : 2}
                  strokeDasharray={dotsOnly ? undefined : s.dash}
                  dot={
                    dotsOnly
                      ? {
                          r: s.dotRadius ?? 4,
                          stroke: "rgba(0,0,0,0)",
                          fill: stroke,
                        }
                      : false
                  }
                  activeDot={
                    dotsOnly ? { r: (s.dotRadius ?? 4) + 1 } : undefined
                  }
                  connectNulls={false}
                  isAnimationActive={false}
                />
              );
            })}
          </RLineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
