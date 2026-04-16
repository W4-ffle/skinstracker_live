export type Point = { x: number; y: number | null };

export function sma(points: Point[], period: number): Point[] {
  const out: Point[] = [];
  const window: number[] = [];

  for (let i = 0; i < points.length; i++) {
    const y = points[i].y;
    if (typeof y === "number") window.push(y);
    else window.push(NaN);

    if (window.length > period) window.shift();

    if (window.length < period) {
      out.push({ x: points[i].x, y: null });
      continue;
    }

    let sum = 0;
    let ok = true;
    for (const v of window) {
      if (!Number.isFinite(v)) {
        ok = false;
        break;
      }
      sum += v;
    }

    out.push({ x: points[i].x, y: ok ? sum / period : null });
  }

  return out;
}

export function ema(points: Point[], period: number): Point[] {
  const out: Point[] = [];
  if (period <= 1) return points.map((p) => ({ ...p }));

  const alpha = 2 / (period + 1);

  const seedWindow: number[] = [];

  let emaPrev: number | null = null;

  for (let i = 0; i < points.length; i++) {
    const y = points[i].y;

    if (typeof y !== "number" || !Number.isFinite(y)) {
      out.push({ x: points[i].x, y: null });
      emaPrev = null;
      seedWindow.length = 0;
      continue;
    }

    if (emaPrev == null) {
      seedWindow.push(y);

      if (seedWindow.length < period) {
        out.push({ x: points[i].x, y: null });
        continue;
      }

      const sum = seedWindow.reduce((a, b) => a + b, 0);
      emaPrev = sum / period;
      out.push({ x: points[i].x, y: emaPrev });
      continue;
    }

    const prev = emaPrev as number;
    const cur: number = y * alpha + prev * (1 - alpha);
    emaPrev = cur;
    out.push({ x: points[i].x, y: cur });
  }

  return out;
}

type NumPoint = { x: number; y: number };

function lastValid(points: Point[]): NumPoint | null {
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i];
    if (p && typeof p.y === "number") return { x: p.x, y: p.y };
  }
  return null;
}

function valueAtOrBefore(points: Point[], targetX: number): NumPoint | null {
  for (let i = points.length - 1; i >= 0; i--) {
    const p = points[i];
    if (!p) continue;
    if (p.x <= targetX && typeof p.y === "number") return { x: p.x, y: p.y };
  }
  return null;
}

export function percentChange(points: Point[], hours: number): number | null {
  const cur = lastValid(points);
  if (!cur) return null;

  const target = cur.x - hours * 60 * 60 * 1000;
  const past = valueAtOrBefore(points, target);
  if (!past || past.y === 0) return null;

  return ((cur.y - past.y) / past.y) * 100;
}

export function fmtPct(v: number, digits = 2) {
  const sign = v > 0 ? "+" : "";
  return `${sign}${v.toFixed(digits)}%`;
}

function isNum(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function mean(xs: number[]) {
  if (!xs.length) return 0;
  let s = 0;
  for (const x of xs) s += x;
  return s / xs.length;
}

export function returnsFromPrice(points: Point[]): Point[] {
  const out: Point[] = [];
  let prevPrice: number | null = null;
  let prevX: number | null = null;

  for (const p of points) {
    if (!isNum(p?.y)) {
      prevPrice = null;
      prevX = null;
      out.push({ x: p.x, y: null });
      continue;
    }

    if (prevPrice == null || prevPrice === 0 || prevX == null) {
      out.push({ x: p.x, y: null });
      prevPrice = p.y;
      prevX = p.x;
      continue;
    }

    const r = (p.y - prevPrice) / prevPrice;
    out.push({ x: p.x, y: Number.isFinite(r) ? r : null });
    prevPrice = p.y;
    prevX = p.x;
  }

  return out;
}

export function rollingVariance(points: Point[], window: number): Point[] {
  const out: Point[] = [];
  const buf: number[] = [];

  for (const p of points) {
    if (!isNum(p.y)) {
      buf.length = 0;
      out.push({ x: p.x, y: null });
      continue;
    }

    buf.push(p.y);
    if (buf.length > window) buf.shift();

    if (buf.length < window) {
      out.push({ x: p.x, y: null });
      continue;
    }

    const m = mean(buf);
    let v = 0;
    for (const x of buf) v += (x - m) * (x - m);
    v = v / window; 

    out.push({ x: p.x, y: v });
  }

  return out;
}

export function rollingStdDev(points: Point[], window: number): Point[] {
  const v = rollingVariance(points, window);
  return v.map((p) => ({
    x: p.x,
    y: isNum(p.y) ? Math.sqrt(p.y) : null,
  }));
}

export function volatility(pointsPrice: Point[], window: number): Point[] {
  const r = returnsFromPrice(pointsPrice);
  return rollingStdDev(r, window);
}
export function latestValue(points: Point[]): number | null {
  for (let i = points.length - 1; i >= 0; i--) {
    const y = points[i]?.y;
    if (isNum(y)) return y;
  }
  return null;
}

export function fmtVolPct(vol: number, digits = 2) {
  return `${(vol * 100).toFixed(digits)}%`;
}

export function volatilityScore(
  stddev: number | null,
  meanPrice: number | null
): number | null {
  if (stddev == null || meanPrice == null || meanPrice === 0) return null;

  return (stddev / meanPrice) * 100;
}

function finiteNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

export function returns(points: Point[]): Point[] {
  const out: Point[] = [];
  let prev: number | null = null;

  for (const p of points) {
    if (!finiteNumber(p.y)) {
      out.push({ x: p.x, y: null });
      continue;
    }
    const cur = p.y;
    if (prev == null || prev === 0) {
      out.push({ x: p.x, y: null });
      prev = cur;
      continue;
    }
    out.push({ x: p.x, y: (cur - prev) / prev });
    prev = cur;
  }
  return out;
}

function std(arr: number[]) {
  if (arr.length < 2) return 0;
  const m = mean(arr);
  let s2 = 0;
  for (const v of arr) {
    const d = v - m;
    s2 += d * d;
  }
  return Math.sqrt(s2 / (arr.length - 1));
}

export type ChangePointEvent = {
  x: number;
  direction: "up" | "down";
  score: number; 
};

export type ChangePointResult = {
  scoreSeries: Point[]; 
  events: ChangePointEvent[]; 
};

export function changePointsCusum(
  pricePoints: Point[],
  window = 24 * 7,
  thresholdSigma = 6,
  slackSigma = 0.5,
  cooldown = 24
): ChangePointResult {
  const r = returns(pricePoints);

  const scoreSeries: Point[] = [];
  const events: ChangePointEvent[] = [];

  let gp = 0;
  let gn = 0;
  let cd = 0;

  const buf: number[] = [];

  for (let i = 0; i < r.length; i++) {
    const pt = r[i];
    const rv = pt.y;

    if (!finiteNumber(rv)) {
      scoreSeries.push({ x: pt.x, y: null });
      continue;
    }

    buf.push(rv);
    if (buf.length > window) buf.shift();

    if (buf.length < Math.max(12, Math.floor(window * 0.2))) {
      scoreSeries.push({ x: pt.x, y: 0 });
      continue;
    }

    const mu = mean(buf);
    const sigma = std(buf) || 0;

    if (sigma < 1e-9) {
      scoreSeries.push({ x: pt.x, y: 0 });
      continue;
    }

    const k = slackSigma * sigma;
    const h = thresholdSigma * sigma;

    if (cd > 0) cd--;

    gp = Math.max(0, gp + (rv - mu - k));
    gn = Math.max(0, gn + (mu - rv - k));

    const score = Math.max(gp, gn);
    scoreSeries.push({ x: pt.x, y: score });

    if (cd === 0) {
      if (gp > h) {
        events.push({ x: pt.x, direction: "up", score: gp });
        gp = 0;
        gn = 0;
        cd = cooldown;
      } else if (gn > h) {
        events.push({ x: pt.x, direction: "down", score: gn });
        gp = 0;
        gn = 0;
        cd = cooldown;
      }
    }
  }

  return { scoreSeries, events };
}

export type VolatilityRegime =
  | "LOW"
  | "NORMAL"
  | "HIGH";

export function volatilityRegime(
  score: number | null
): VolatilityRegime | null {
  if (score == null) return null;

  if (score >= 70) return "HIGH";
  if (score >= 40) return "NORMAL";
  return "LOW";
}

function validNumber(v: unknown): v is number {
  return typeof v === "number" && Number.isFinite(v);
}

function stdev(xs: number[]) {
  if (xs.length < 2) return 0;
  const m = mean(xs);
  const v = xs.reduce((acc, x) => acc + (x - m) * (x - m), 0) / (xs.length - 1);
  return Math.sqrt(v);
}

export function priceSpikeAnomalies(
  points: Point[],
  window = 24,
  zThresh = 3
): Point[] {
  const ps = [...points].sort((a, b) => a.x - b.x);

  const returns: Array<{ x: number; r: number; price: number }> = [];
  for (let i = 1; i < ps.length; i++) {
    const p0 = ps[i - 1];
    const p1 = ps[i];
    if (!p0 || !p1) continue;
    if (!validNumber(p0.y) || !validNumber(p1.y)) continue;
    if (p0.y === 0) continue;

    const r = (p1.y - p0.y) / p0.y;
    returns.push({ x: p1.x, r, price: p1.y });
  }

  const out: Point[] = [];
  for (let i = 0; i < returns.length; i++) {
    const start = Math.max(0, i - window);
    const slice = returns.slice(start, i);
    if (slice.length < Math.max(10, Math.floor(window / 2))) continue;

    const xs = slice.map((d) => d.r);
    const m = mean(xs);
    const sd = stdev(xs);
    if (sd <= 0) continue;

    const z = (returns[i].r - m) / sd;
    if (Math.abs(z) >= zThresh) {
      out.push({ x: returns[i].x, y: returns[i].price });
    }
  }

  return out;
}