export function fmtInt(n: unknown): string {
  if (typeof n !== "number") return String(n ?? "-");
  return new Intl.NumberFormat().format(n);
}

export function fmtFloat(n: unknown, digits = 2): string {
  if (typeof n !== "number") return String(n ?? "-");
  return new Intl.NumberFormat(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(n);
}

export function fmtPct(n: unknown, digits = 2): string {
  if (typeof n !== "number") return String(n ?? "-");
  const sign = n > 0 ? "+" : "";
  return `${sign}${fmtFloat(n, digits)}%`;
}

export function cls(...xs: Array<string | false | null | undefined>) {
  return xs.filter(Boolean).join(" ");
}
