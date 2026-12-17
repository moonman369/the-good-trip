import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { defaultState, normalizeState } from "./state";
import { readJson, writeJson } from "./storage";
import type { Trip, TripState } from "./types";

/** What is kept in localStorage under tgt:state:<slug>. It's saved here first, then synced. */
type Saved = { state: TripState; dirty: boolean; syncedAt?: string };

export type SyncStatus = "idle" | "offline" | "failed";

function load(key: string, trip: Trip): Saved {
  const raw = readJson<Saved>(key);
  try {
    if (raw?.state) return { state: normalizeState(raw.state, trip), dirty: raw.dirty === true, syncedAt: raw.syncedAt };
  } catch {}
  return { state: defaultState(trip), dirty: false };
}

export function useTripState(trip: Trip) {
  const key = `tgt:state:${trip.slug}`;
  const [saved, setSaved] = useState(() => load(key, trip));
  const [storageOk, setStorageOk] = useState(() => writeJson(key, saved));
  const [sync, setSync] = useState<SyncStatus>("idle");
  const ref = useRef(saved);

  const commit = useCallback(
    (next: Saved) => {
      ref.current = next;
      setSaved(next);
      const ok = writeJson(key, next);
      setStorageOk(ok);
      return ok;
    },
    [key],
  );

  /** Every local change: new updatedAt, saved immediately, marked for sync. Returns false if storage failed. */
  const update = useCallback(
    (change: (s: TripState) => TripState) =>
      commit({ ...ref.current, state: { ...change(ref.current.state), updatedAt: new Date().toISOString() }, dirty: true }),
    [commit],
  );

  /** Replace local state with a copy the server already holds (nothing left to sync). */
  const adopt = useCallback(
    (remote: unknown) => commit({ state: normalizeState(remote, trip), dirty: false, syncedAt: new Date().toISOString() }),
    [commit, trip],
  );

  // 401 is handled in api() (sign out + /login). ApiError = server refused; anything else = offline.
  const handleError = useCallback((e: unknown) => setSync(e instanceof ApiError ? "failed" : "offline"), []);

  // The server copy is newer than ours. Only ask when we'd lose unsynced local changes.
  const takeNewer = useCallback(
    (remote: unknown) => {
      if (!ref.current.dirty || window.confirm("Use the newer data from the server?")) adopt(remote);
      else update((s) => s); // keep ours: a fresh updatedAt makes it the newest copy, so the next push wins
    },
    [adopt, update],
  );

  const push = useCallback(async () => {
    const sent = ref.current.state;
    try {
      await api(`/api/trips/${trip.slug}/state`, { method: "PUT", body: { state: sent } });
      setSync("idle");
      if (ref.current.state.updatedAt === sent.updatedAt) commit({ ...ref.current, dirty: false, syncedAt: new Date().toISOString() });
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) takeNewer(e.body.state);
      else handleError(e);
    }
  }, [trip.slug, commit, takeNewer, handleError]);

  // On open: fetch the server copy once (a new device loads its data from here).
  useEffect(() => {
    let cancelled = false;
    api<{ state: TripState }>(`/api/trips/${trip.slug}/state`)
      .then(({ state: remote }) => {
        if (cancelled) return;
        const local = ref.current;
        if (remote.updatedAt > local.state.updatedAt) takeNewer(remote);
        else if (remote.updatedAt === local.state.updatedAt) commit({ ...local, dirty: false, syncedAt: new Date().toISOString() });
        // else: ours is newer and dirty; the debounced push below sends it
      })
      .catch((e) => {
        if (!cancelled && !(e instanceof ApiError && e.status === 404)) handleError(e);
      });
    return () => {
      cancelled = true;
    };
  }, [trip.slug, commit, takeNewer, handleError]);

  // One debounced PUT ~1.5 s after the last change.
  useEffect(() => {
    if (!saved.dirty) return;
    const timer = setTimeout(push, 1500);
    return () => clearTimeout(timer);
  }, [saved, push]);

  // Coming back online: try again.
  useEffect(() => {
    const onOnline = () => ref.current.dirty && push();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [push]);

  return { state: saved.state, dirty: saved.dirty, syncedAt: saved.syncedAt, storageOk, sync, update, adopt };
}
