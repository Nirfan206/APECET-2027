import { config } from "./config";
import { supabase } from "./supabase";

type ApiOptions = Omit<RequestInit, "headers"> & { headers?: Record<string, string> };

const CACHE_TTL = 30_000;
const cache = new Map<string, { expires: number; value: unknown }>();
const inFlight = new Map<string, Promise<unknown>>();

function cacheKey(path: string) {
  return path;
}

export function clearApiCache(prefix?: string) {
  if (!prefix) {
    cache.clear();
    return;
  }
  for (const key of cache.keys()) {
    if (key.startsWith(prefix)) cache.delete(key);
  }
}

export async function apiMeta<T>(path: string): Promise<{ data: T; meta?: Meta }> {
  const key = `meta:${path}`;
  const cached = cache.get(key);
  if (cached && cached.expires > Date.now()) return cached.value as { data: T; meta?: Meta };
  const pending = inFlight.get(key);
  if (pending) return pending as Promise<{ data: T; meta?: Meta }>;
  const request = (async () => {
    const { data: s } = (await supabase?.auth.getSession()) ?? { data: { session: null } };
    let response: Response;
    try {
      response = await fetch(`${config.apiBaseUrl}${path}`, { headers: s.session?.access_token ? { Authorization: `Bearer ${s.session.access_token}` } : {}, signal: AbortSignal.timeout(15_000) });
    } catch { throw new Error("Unable to reach the AP ECET server. Check your connection and try again."); }
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload?.error?.message ?? `Request failed (${response.status})`);
    const result = { data: payload.data as T, meta: payload.meta as Meta | undefined };
    cache.set(key, { expires: Date.now() + CACHE_TTL, value: result });
    return result;
  })();
  inFlight.set(key, request);
  try { return await request; } finally { inFlight.delete(key); }
}
export type Meta = { page: number; limit: number; total: number; totalPages: number };

export async function api<T>(path: string, options: ApiOptions = {}): Promise<T> {
  const method = (options.method ?? "GET").toUpperCase();
  const key = cacheKey(path);

  if (method === "GET") {
    const cached = cache.get(key);
    if (cached && cached.expires > Date.now()) return cached.value as T;
    const pending = inFlight.get(key);
    if (pending) return pending as Promise<T>;
  }

  const request = (async () => {
    const { data, error: sessionError } = await supabase?.auth.getSession() ?? {
      data: { session: null },
      error: null,
    };
    if (sessionError) throw new Error(`Authentication session error: ${sessionError.message}`);

    const headers = new Headers(options.headers);
    if (!headers.has("Content-Type") && options.body) {
      headers.set("Content-Type", "application/json");
    }
    if (data.session?.access_token) {
      headers.set("Authorization", `Bearer ${data.session.access_token}`);
    }

    let response: Response;
    try {
      response = await fetch(`${config.apiBaseUrl}${path}`, {
        ...options,
        headers,
        signal: options.signal ?? AbortSignal.timeout(15_000),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "TimeoutError") {
        throw new Error("The server took too long to respond. Please try again.");
      }
      throw new Error("Unable to reach the AP ECET server. Check your connection and try again.");
    }

    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      const message = payload?.error?.message ?? payload?.message ?? `Request failed (${response.status})`;
      throw new Error(message);
    }

    const result = payload?.data as T;
    if (method === "GET") {
      cache.set(key, { expires: Date.now() + CACHE_TTL, value: result });
    } else {
      clearApiCache();
    }
    return result;
  })();

  if (method === "GET") inFlight.set(key, request);
  try {
    return await request;
  } finally {
    if (method === "GET") inFlight.delete(key);
  }
}
