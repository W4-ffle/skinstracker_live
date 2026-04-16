import type { Point } from "../src/components/ui/LineChart";

export function extent(points: Point[]): { min: number; max: number } | null {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;

  for (const p of points) {
    if (typeof p.y !== "number") continue;
    if (p.y < min) min = p.y;
    if (p.y > max) max = p.y;
  }

  if (!Number.isFinite(min) || !Number.isFinite(max)) return null;
  return { min, max };
}

export function yDomainForSeries(
  series: Array<{ points: Point[] }>,
  padPct = 0.08,
  minSpan = 1,
): [number, number] | undefined {
  const merged: Point[] = [];
  for (const s of series) merged.push(...(s.points ?? []));
  return yDomainFor(merged, padPct, minSpan);
}

export function padExtent(
  e: { min: number; max: number },
  padPct = 0.08,
  minSpan = 1,
) {
  const span = e.max - e.min;
  const effectiveSpan = Math.max(span, minSpan);
  const pad = effectiveSpan * padPct;
  return { min: e.min - pad, max: e.max + pad };
}

export function yDomainFor(
  points: Point[],
  padPct = 0.08,
  minSpan = 1,
): [number, number] | undefined {
  const e = extent(points);
  if (!e) return undefined;
  const p = padExtent(e, padPct, minSpan);
  return [p.min, p.max];
}
