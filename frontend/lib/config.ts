export function getApiBaseUrl(): string {
  const base = (import.meta as any).env?.VITE_API_URL as string | undefined;

  if (!base) {
    throw new Error(
      "Missing VITE_API_URL. Set it in frontend/.env.local (e.g. VITE_API_URL=https://api.skinstracker.live)"
    );
  }

  return base.replace(/\/+$/, "");
}
