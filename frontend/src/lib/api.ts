const TOKEN_KEY = "tgt:token";
/** Where the API lives. Empty = same domain (dev proxy, Docker nginx). Set at build time for Vercel. */
const API_URL = (import.meta.env.VITE_API_URL ?? "").replace(/\/+$/, "");

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

/** Signing out is just forgetting the token. Trip data stays on the device. */
export function clearToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {}
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly body: Record<string, unknown>,
  ) {
    super(`HTTP ${status}`);
  }
}

/**
 * fetch + JSON with the Bearer token. Throws ApiError for HTTP errors and TypeError when the network is down.
 * A 401 (token missing, expired or invalid) signs out and goes to /login. Being offline never does.
 */
export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (init.body !== undefined) headers["content-type"] = "application/json";

  const res = await fetch(API_URL + path, {
    method: init.method ?? "GET",
    headers,
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  const body = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (res.status === 401 && path !== "/api/auth/login") {
    clearToken();
    window.location.assign("/login");
  }
  if (!res.ok) throw new ApiError(res.status, body);
  return body as T;
}
