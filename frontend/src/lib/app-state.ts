// App-wide settings shared by every page: theme and sign-in status.
import { useSyncExternalStore } from "react";
import { api } from "./api";
import type { Theme } from "./types";

const listeners = new Set<() => void>();
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};
const emit = () => listeners.forEach((fn) => fn());

function read(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}
function write(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

// ---- theme (index.html applies it before first paint)
let theme: Theme = read("tgt:theme") === "light" ? "light" : "dark";

export function setTheme(next: Theme) {
  theme = next;
  document.documentElement.dataset.theme = next;
  write("tgt:theme", next);
  emit();
}
export const useTheme = () => useSyncExternalStore(subscribe, () => theme);

// ---- auth. The last known answer is remembered so offline pages still know we were signed in.
let signedIn = read("tgt:auth") === "1";

function setSignedIn(value: boolean) {
  signedIn = value;
  write("tgt:auth", value ? "1" : "0");
  emit();
}
export const useSignedIn = () => useSyncExternalStore(subscribe, () => signedIn);

export async function refreshAuth() {
  try {
    setSignedIn((await api<{ authenticated: boolean }>("/api/auth/me")).authenticated);
  } catch {
    // offline: keep the last known value
  }
}

export async function login(password: string) {
  await api("/api/auth/login", { method: "POST", body: { password } });
  setSignedIn(true);
}

export async function logout() {
  await api("/api/auth/logout", { method: "POST" });
  setSignedIn(false);
}

/** Called when the server says the session is gone (401). */
export const sessionExpired = () => setSignedIn(false);
