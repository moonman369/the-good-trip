import { isValidDate } from "./dates";
import type { Day, DayNote, Expense, Item, Trip, TripState } from "./types";

export const NOTES_MAX = 20_000;
/** Default updatedAt: older than anything a server can hold. */
export const NEVER = "1970-01-01T00:00:00.000Z";

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => !!v && typeof v === "object" && !Array.isArray(v);
const isStr = (v: unknown, min: number, max: number): v is string =>
  typeof v === "string" && v.length >= min && v.length <= max;
const isIso = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v) && !isNaN(Date.parse(v));

export const copyDays = (days: Day[]): Day[] => structuredClone(days);

export function defaultState(trip: Trip): TripState {
  return {
    returnDate: trip.defaultReturn,
    selectedDate: trip.days[0]!.date,
    done: {},
    notes: "",
    expenses: [],
    days: copyDays(trip.days),
    updatedAt: NEVER,
  };
}

/** Same rules as the legacy goodExpense, with the trip's categories. */
export function goodExpense(e: unknown, categories: string[]): e is Expense {
  return (
    isObj(e) &&
    isStr(e.id, 1, 100) &&
    typeof e.name === "string" &&
    e.name.trim().length > 0 &&
    e.name.length <= 120 &&
    Number.isSafeInteger(e.paise) &&
    (e.paise as number) > 0 &&
    (e.paise as number) <= 1_000_000_000 &&
    typeof e.category === "string" &&
    categories.includes(e.category) &&
    isValidDate(e.date)
  );
}

/** Returns a clean copy of a valid item (known keys only), or null. */
function cleanItem(raw: unknown): Item | null {
  if (!isObj(raw) || !isStr(raw.id, 1, 100) || !isStr(raw.time, 0, 40) || !isStr(raw.title, 1, 200)) return null;
  if (!isStr(raw.description, 0, 2000)) return null;
  if (raw.mapQuery !== undefined && !isStr(raw.mapQuery, 1, 300)) return null;
  if (raw.showWhen !== undefined && !["always", "returnDay", "notReturnDay"].includes(raw.showWhen as string)) return null;
  if (raw.skipped !== undefined && typeof raw.skipped !== "boolean") return null;
  if (raw.revisit !== undefined && typeof raw.revisit !== "boolean") return null;
  const item: Item = { id: raw.id, time: raw.time, title: raw.title, description: raw.description };
  if (raw.mapQuery !== undefined) item.mapQuery = raw.mapQuery;
  if (raw.showWhen !== undefined) item.showWhen = raw.showWhen as Item["showWhen"];
  if (raw.skipped) item.skipped = true;
  if (raw.revisit) item.revisit = true;
  return item;
}

/** Valid day with a clean copy of its items. Lenient mode drops bad items; strict mode rejects the day. */
function cleanDay(raw: unknown, strict: boolean): Day | null {
  if (!isObj(raw) || !isValidDate(raw.date) || !isStr(raw.title, 0, 200) || !isStr(raw.subtitle, 0, 2000)) return null;
  if (!Array.isArray(raw.items) || raw.items.length > 200) return null;
  const items: Item[] = [];
  for (const it of raw.items) {
    const item = cleanItem(it);
    if (!item || items.some((i) => i.id === item.id)) {
      if (strict) return null;
      continue;
    }
    items.push(item);
  }
  const day: Day = { date: raw.date, title: raw.title, subtitle: raw.subtitle, items };
  if (raw.note !== undefined) {
    if (!isObj(raw.note)) return null;
    const note: DayNote = {};
    for (const k of ["default", "whenReturnDay", "whenNotReturnDay"] as const) {
      const v = raw.note[k];
      if (v === undefined) continue;
      if (!isStr(v, 0, 2000)) return null;
      note[k] = v;
    }
    day.note = note;
  }
  return day;
}

function normalizeDays(raw: unknown, trip: Trip, strict: boolean): Day[] {
  // Backups made before spots were editable have no days: use the trip's plan.
  if (raw === undefined) return copyDays(trip.days);
  const days: Day[] = [];
  if (Array.isArray(raw)) {
    for (const r of raw) {
      const day = cleanDay(r, strict);
      if (!day || (days.length && day.date <= days[days.length - 1]!.date)) {
        if (strict) throw Error("Invalid itinerary.");
        continue;
      }
      days.push(day);
    }
  } else if (strict) throw Error("Invalid itinerary.");
  if (!days.length) {
    if (strict) throw Error("Invalid itinerary.");
    return copyDays(trip.days);
  }
  return days;
}

/**
 * Loading saved state is lenient: bad entries are dropped and defaults fill the gaps.
 * Importing a backup (strict) rejects the whole thing instead. Mirrors the legacy normalize().
 */
export function normalizeState(raw: unknown, trip: Trip, strict = false): TripState {
  if (!isObj(raw)) throw Error("Invalid saved state.");
  const next = defaultState(trip);
  next.days = normalizeDays(raw.days, trip, strict);

  const visible = next.days.filter((d) => d.date <= (raw.returnDate as string));
  if (!trip.returnOptions.includes(raw.returnDate as string) || !visible.some((d) => d.date === raw.selectedDate)) {
    if (strict) throw Error("Invalid itinerary day or return date.");
    next.selectedDate = next.days[0]!.date;
  } else {
    next.returnDate = raw.returnDate as string;
    next.selectedDate = raw.selectedDate as string;
  }

  if (!isObj(raw.done)) {
    if (strict) throw Error("Invalid itinerary checklist.");
  } else {
    if (strict && Object.values(raw.done).some((v) => typeof v !== "boolean")) throw Error("Invalid checklist value.");
    next.done = Object.fromEntries(Object.entries(raw.done).filter(([, v]) => typeof v === "boolean")) as Record<string, boolean>;
  }

  if (typeof raw.notes === "string") {
    if (strict && raw.notes.length > NOTES_MAX) throw Error("Trip notes are too long.");
    next.notes = raw.notes.slice(0, NOTES_MAX);
  } else if (strict && raw.notes !== undefined) throw Error("Invalid trip notes.");

  if (raw.expenses !== undefined) {
    if (!Array.isArray(raw.expenses)) {
      if (strict) throw Error("Invalid expense list.");
    } else {
      const seen = new Set<string>();
      for (const e of raw.expenses) {
        if (!goodExpense(e, trip.expenseCategories) || seen.has(e.id)) {
          if (strict) throw Error("Invalid or duplicate expense entry.");
          continue;
        }
        seen.add(e.id);
        next.expenses.push({ id: e.id, name: e.name, paise: e.paise, category: e.category, date: e.date });
      }
    }
  }

  if (isIso(raw.updatedAt)) next.updatedAt = raw.updatedAt;
  return next;
}
