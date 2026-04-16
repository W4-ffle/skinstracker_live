export type HealthResponse = { ok: boolean };

export type StatsSummaryResponse = {
  db: string;
  counts: Record<string, number>;
  latest_last_fetched_at: string | null;
  sample_hours_in_history: number | null;
};

export type LatestHourWrittenResponse = {
  ok: boolean;
  threshold_hours: number;
  now_hour_utc: string;
  latest_hour_in_db: string | null;
  lag_hours: number | null;
};

export type ItemSearchResponse = {
  query: string;
  count: number;
  results: { csfloat_id: string }[];
};

export type FullHistoryResponse = {
  csfloat_id: string;
  last_fetched_at: string | null;
  total_hours: number;
  history: { hour: string; price: any; quantity: any }[];
};

export type MissingHoursResponse = {
  csfloat_id: string;
  lookback_hours: number;
  expected_hours: number;
  present_hours_prices: number;
  present_hours_quantity: number;
  missing_prices: string[];
  missing_quantity: string[];
  null_prices: string[];
  null_quantity: string[];
};

export type StatsSummary = {
  db: string;
  counts: Record<string, number>;
  latest_last_fetched_at?: string | null;
  sample_hours_in_history?: number | null;
};

export type LatestHourWritten = {
  ok: boolean;
  threshold_hours: number;
  now_hour_utc: string;
  latest_hour_in_db: string | null;
  lag_hours: number | null;
};
