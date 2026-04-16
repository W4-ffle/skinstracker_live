import { getApiBaseUrl } from "./config";

export type ApiError = {
  status: number;
  message: string;
  url: string;
};

export type DeepHealth = {
  ok: boolean;
  mongo_ok: boolean;
  history_ok: boolean;
  history_has_docs: boolean;
  uptime_seconds: number;
  server_time_utc: string;
};

const inFlight = new Map<string, Promise<any>>();

let active = 0;
const queue: Array<() => void> = [];
const MAX_CONCURRENT = 6;

function acquire(): Promise<void> {
  if (active < MAX_CONCURRENT) {
    active++;
    return Promise.resolve();
  }
  return new Promise((resolve) =>
    queue.push(() => {
      active++;
      resolve();
    }),
  );
}

function release() {
  active = Math.max(0, active - 1);
  const next = queue.shift();
  if (next) next();
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

function jitter(ms: number) {
  const j = ms * 0.3 * (Math.random() * 2 - 1);
  return Math.max(0, Math.round(ms + j));
}

function parseRetryAfterMs(res: Response): number | null {
  const ra = res.headers.get("retry-after");
  if (!ra) return null;

  const n = Number(ra);
  if (Number.isFinite(n) && n > 0) return Math.round(n * 1000);

  const dt = Date.parse(ra);
  if (Number.isFinite(dt)) return Math.max(0, dt - Date.now());

  return null;
}

async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getApiBaseUrl();
  const url = `${base}${path}`;

  const method = (init?.method ?? "GET").toUpperCase();
  const isGet = method === "GET";

  const dedupeKey = isGet
    ? `${method}:${url}:${JSON.stringify(init?.headers ?? {})}`
    : null;

  if (dedupeKey && inFlight.has(dedupeKey)) {
    return inFlight.get(dedupeKey) as Promise<T>;
  }

  const task = (async () => {
    await acquire();
    try {
      const MAX_ATTEMPTS = 4;

      for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
        const res = await fetch(url, {
          ...init,
          headers: {
            Accept: "application/json",
            ...(init?.headers ?? {}),
          },
        });

        const isJson = res.headers
          .get("content-type")
          ?.includes("application/json");
        const payload = isJson ? await res.json().catch(() => null) : null;

        if (res.status === 429 && attempt < MAX_ATTEMPTS) {
          const ra = parseRetryAfterMs(res);
          const baseWait = ra ?? 500 * Math.pow(2, attempt - 1);
          await sleep(jitter(baseWait));
          continue;
        }

        if (!res.ok) {
          const msg =
            (payload &&
              (payload.detail?.message || payload.detail || payload.message)) ||
            `${res.status} ${res.statusText}`;
          const err: ApiError = {
            status: res.status,
            message: String(msg),
            url,
          };
          throw err;
        }

        return payload as T;
      }

      const err: ApiError = { status: 429, message: "Rate limited", url };
      throw err;
    } finally {
      release();
    }
  })();

  if (dedupeKey) inFlight.set(dedupeKey, task);
  try {
    return await task;
  } finally {
    if (dedupeKey) inFlight.delete(dedupeKey);
  }
}

export function health() {
  return http<{ ok: boolean }>("/health");
}

export async function healthDeep(): Promise<DeepHealth> {
  const r = await fetch("https://api.skinstracker.live/health/deep", {
    headers: { accept: "application/json" },
  });
  if (!r.ok) throw new Error(`health failed (${r.status})`);
  return r.json();
}

export function statsSummary() {
  return http<any>("/stats/summary");
}

export function latestHourWritten(thresholdHours = 2) {
  return http<any>(
    `/stats/latest-hour-written?threshold_hours=${encodeURIComponent(
      thresholdHours,
    )}`,
  );
}

export function statsMissingHours(csfloatId: string, lookbackHours = 720) {
  return http<any>(
    `/stats/missing-hours?csfloat_id=${encodeURIComponent(
      csfloatId,
    )}&lookback_hours=${encodeURIComponent(lookbackHours)}`,
  );
}

export function itemExists(csfloatId: string) {
  return http<any>(`/items/exists?csfloat_id=${encodeURIComponent(csfloatId)}`);
}

export function itemSearch(q: string, limit = 20) {
  return http<any>(
    `/items/search?q=${encodeURIComponent(q)}&limit=${encodeURIComponent(
      limit,
    )}`,
  );
}

export function historyById(csfloatId: string) {
  return http<any>(`/history/by-id/${encodeURIComponent(csfloatId)}`);
}

export function historyLatest(csfloatId: string) {
  return http<any>(`/history/latest/${encodeURIComponent(csfloatId)}`);
}

export function historyRange(
  csfloatId: string,
  fromHour: string,
  toHour: string,
) {
  return http<any>(
    `/history/range/${encodeURIComponent(
      csfloatId,
    )}?from_hour=${encodeURIComponent(fromHour)}&to_hour=${encodeURIComponent(
      toHour,
    )}`,
  );
}

export function alertsLatest(limit = 50) {
  return http<any>(`/alerts/latest?limit=${encodeURIComponent(limit)}`);
}

export function alertsById(csfloatId: string, limit = 100) {
  return http<any>(
    `/alerts/by-id/${encodeURIComponent(csfloatId)}?limit=${encodeURIComponent(
      limit,
    )}`,
  );
}

export function marketTopMovers(limit = 50) {
  return http<any>(`/market/top-movers?limit=${encodeURIComponent(limit)}`);
}

export type FullHistoryPoint = {
  hour: string;
  price: number | null;
  quantity: number | null;
};

export type FullHistoryResponse = {
  csfloat_id: string;
  last_fetched_at?: string | null;
  total_hours: number;
  history: FullHistoryPoint[];
};

export type ItemIconResponse = {
  csfloat_id: string;
  steam_image_360: string | null;
};

export function itemIcon(csfloatId: string) {
  return http<ItemIconResponse>(`/items/${encodeURIComponent(csfloatId)}/icon`);
}

export type ItemIconsResponse = {
  icons: Record<string, string | null>;
};

export function itemIcons(ids: string[]) {
  return http<ItemIconsResponse>("/items/icons", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ ids }),
  });
}

export type ForecastPoint = {
  hour: string;
  mean: number;
  lower: number;
  upper: number;
};

export type ForecastMetrics = Record<string, number>;

export type ForecastResponse = {
  csfloat_id: string;
  asof_hour: string;
  horizon_hours: number;
  model: string;
  history_points?: number;
  notes?: string;
  metrics?: ForecastMetrics;
  forecast: ForecastPoint[];
};

export type ForecastModel = "rw-drift" | "ridge-lags";

export function forecastById(
  csfloatId: string,
  horizonHours = 168,
  lookbackHours = 720,
  model: "rw-drift" | "ridge-lags" = "ridge-lags",
) {
  return http<ForecastResponse>(
    `/forecast/${encodeURIComponent(csfloatId)}?horizon_hours=${encodeURIComponent(
      horizonHours,
    )}&lookback_hours=${encodeURIComponent(lookbackHours)}&model=${encodeURIComponent(
      model,
    )}`,
  );
}

export function marketAggHourly(lookbackHours = 720) {
  return http<any>(
    `/market/agg-hourly?lookback_hours=${encodeURIComponent(lookbackHours)}`,
  );
}
