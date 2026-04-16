import { getApiBaseUrl } from "./config";

export type IngestionRun = {
  _id: string;
  job: string;
  status: "running" | "success" | "fail";
  started_at: string;
  finished_at?: string;
  records_processed?: number;
  errors_count?: number;
  errors_sample?: Array<{ at?: string; message: string }>;
  counters?: Record<string, number>;
};

export type IngestionStatusResponse = {
  ok: boolean;
  run: IngestionRun | null;
  message?: string;
};

export type ApiError = {
  status: number;
  message: string;
  url: string;
};

async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const base = getApiBaseUrl();
  const url = `${base}${path}`;

  const res = await fetch(url, {
    ...init,
    headers: {
      Accept: "application/json",
      ...(init?.headers ?? {}),
    },
  });

  const isJson = res.headers.get("content-type")?.includes("application/json");
  const payload = isJson ? await res.json().catch(() => null) : null;

  if (!res.ok) {
    const msg =
      (payload &&
        (payload.detail?.message || payload.detail || payload.message)) ||
      `${res.status} ${res.statusText}`;
    const err: ApiError = { status: res.status, message: String(msg), url };
    throw err;
  }

  return payload as T;
}

export function ingestionStatus(): Promise<IngestionStatusResponse> {
  return http<IngestionStatusResponse>("/ingestion/status");
}

export function ingestionStatusByJob(
  job: string
): Promise<IngestionStatusResponse> {
  return http<IngestionStatusResponse>(
    `/ingestion/status?job=${encodeURIComponent(job)}`
  );
}
