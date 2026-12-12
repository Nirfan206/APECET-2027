import { config } from "./config";
import { supabase } from "./supabase";

type ApiOptions = Omit<RequestInit, "headers"> & { headers?: Record<string, string> };

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const { data } = await supabase?.auth.getSession() ?? { data: { session: null } };
  const token = data.session?.access_token;
  const response = await fetch(`${config.apiBaseUrl}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...options.headers
    }
  });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(payload?.error?.message ?? `Request failed (${response.status})`);
  }
  return payload.data as T;
}
