// App-wide theme (index.html applies it before first paint). Default: dark.
import { useSyncExternalStore } from "react";
import type { Theme } from "./types";

const listeners = new Set<() => void>();

function readTheme(): Theme {
  try {
    return localStorage.getItem("tgt:theme") === "light" ? "light" : "dark";
  } catch {
    return "dark";
  }
}

let theme = readTheme();

export function setTheme(next: Theme) {
  theme = next;
  document.documentElement.dataset.theme = next;
  try {
    localStorage.setItem("tgt:theme", next);
  } catch {}
  listeners.forEach((fn) => fn());
}

export function useTheme(): Theme {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    () => theme,
  );
}
