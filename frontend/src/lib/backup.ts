import { doneKey } from "./itinerary";
import { normalizeState } from "./state";
import type { Theme, Trip, TripState } from "./types";

export const BACKUP_FORMAT = "the-good-trip-backup";
export const BACKUP_VERSION = 2;

export type Backup = {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  tripSlug: string;
  exportedAt: string;
  theme: Theme;
  state: TripState;
};

export function makeBackup(trip: Trip, state: TripState, theme: Theme, now = new Date()): Backup {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, tripSlug: trip.slug, exportedAt: now.toISOString(), theme, state };
}

/** "Kashi-Yatra-backup-2026-12-19T10-30-00-000Z.json" */
export function backupFileName(trip: Trip, now = new Date()): string {
  const title = trip.title.trim().replace(/[^\p{L}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
  return `${title}-backup-${now.toISOString().replace(/[:.]/g, "-")}.json`;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);

/**
 * Legacy Kashi Yatra v1 state: `end`/`day` are day-of-month numbers in Dec 2026 and
 * `done` is keyed by "<day-of-month><item title>". Converted to the v2 shape.
 */
function fromV1(raw: Obj, trip: Trip): Obj {
  const dom = (n: unknown) => (Number.isInteger(n) ? `2026-12-${String(n).padStart(2, "0")}` : "invalid");
  let done = raw.done;
  if (isObj(raw.done)) {
    const converted: Obj = {};
    for (const day of trip.days) {
      const dayOfMonth = Number(day.date.slice(8));
      for (const item of day.items) {
        const legacyKey = `${dayOfMonth}${item.title}`;
        if (legacyKey in raw.done) converted[doneKey(day.date, item.id)] = raw.done[legacyKey];
      }
    }
    done = converted;
  }
  return { returnDate: dom(raw.end), selectedDate: dom(raw.day), done, notes: raw.notes, expenses: raw.expenses };
}

/** Strictly validates a parsed backup file. Throws an Error whose message explains the problem. */
export function parseBackup(raw: unknown, trip: Trip): { state: TripState; theme?: Theme } {
  const invalid = `Choose a valid ${trip.title} JSON backup.`;
  if (!isObj(raw)) throw Error(invalid);

  let stateRaw: unknown;
  let theme: unknown;
  if (raw.format === "kashi-yatra-backup" && raw.version === 1 && trip.slug === "kashi-yatra") {
    if (!isObj(raw.state)) throw Error("Invalid saved state.");
    stateRaw = fromV1(raw.state, trip);
    theme = raw.state.theme;
  } else if (raw.format === BACKUP_FORMAT && raw.version === BACKUP_VERSION) {
    if (raw.tripSlug !== trip.slug) throw Error("This backup is for a different trip.");
    stateRaw = raw.state;
    theme = raw.theme;
  } else {
    throw Error(invalid);
  }

  if (theme !== undefined && theme !== "light" && theme !== "dark") throw Error("Invalid theme.");
  const state = normalizeState(stateRaw, trip, true);
  return theme ? { state, theme } : { state };
}
