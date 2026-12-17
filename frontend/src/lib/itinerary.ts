import { copyDays } from "./state";
import type { Day, Item, Trip, TripState } from "./types";

export const doneKey = (date: string, itemId: string) => `${date}:${itemId}`;

/** A day is visible if it is on or before the chosen return date. */
export const visibleDays = (state: TripState): Day[] => state.days.filter((d) => d.date <= state.returnDate);

export function shownItems(day: Day, returnDate: string): Item[] {
  const isReturnDay = day.date === returnDate;
  return day.items.filter(
    (i) => !i.showWhen || i.showWhen === "always" || (i.showWhen === "returnDay") === isReturnDay,
  );
}

/** Which note field is in effect for this day (also the one the editor changes). */
export function noteField(day: Day, returnDate: string): "default" | "whenReturnDay" | "whenNotReturnDay" {
  const isReturnDay = day.date === returnDate;
  if (isReturnDay && day.note?.whenReturnDay !== undefined) return "whenReturnDay";
  if (!isReturnDay && day.note?.whenNotReturnDay !== undefined) return "whenNotReturnDay";
  return "default";
}

export const dayNote = (day: Day, returnDate: string): string => day.note?.[noteField(day, returnDate)] ?? "";

/** Skipped spots are left out of "n of m done". */
export function progress(day: Day, returnDate: string, done: Record<string, boolean>) {
  const counted = shownItems(day, returnDate).filter((i) => !i.skipped);
  return { done: counted.filter((i) => done[doneKey(day.date, i.id)]).length, total: counted.length };
}

export const mapUrl = (query: string, suffix: string) =>
  "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(suffix ? `${query}, ${suffix}` : query);

export const directionsUrl = (query: string) =>
  "https://www.google.com/maps/dir/?" + new URLSearchParams({ api: "1", destination: query }).toString();

// ---------------------------------------------------------------- spot actions (pure)

export type SpotFields = { time: string; title: string; description: string; mapQuery: string };

function withDay(state: TripState, date: string, change: (day: Day) => Day): TripState {
  return { ...state, days: state.days.map((d) => (d.date === date ? change(d) : d)) };
}

function applyFields(item: Item, f: SpotFields): Item {
  const next: Item = { ...item, time: f.time.trim(), title: f.title.trim(), description: f.description.trim() };
  const mapQuery = f.mapQuery.trim();
  if (mapQuery) next.mapQuery = mapQuery;
  else delete next.mapQuery; // no map query -> no Map link
  return next;
}

export function addSpot(state: TripState, date: string, fields: SpotFields, id: string = crypto.randomUUID()): TripState {
  return withDay(state, date, (d) => ({ ...d, items: [...d.items, applyFields({ id, time: "", title: "", description: "" }, fields)] }));
}

export function editSpot(state: TripState, date: string, id: string, fields: SpotFields): TripState {
  return withDay(state, date, (d) => ({ ...d, items: d.items.map((i) => (i.id === id ? applyFields(i, fields) : i)) }));
}

export function deleteSpot(state: TripState, date: string, id: string): TripState {
  const next = withDay(state, date, (d) => ({ ...d, items: d.items.filter((i) => i.id !== id) }));
  const { [doneKey(date, id)]: _removed, ...done } = state.done;
  return { ...next, done };
}

export function toggleSkip(state: TripState, date: string, id: string): TripState {
  return withDay(state, date, (d) => ({
    ...d,
    items: d.items.map((i) => {
      if (i.id !== id) return i;
      const { skipped: _s, ...rest } = i;
      return i.skipped ? rest : { ...rest, skipped: true };
    }),
  }));
}

/** Swaps the spot with the previous/next spot that is currently shown (hidden return-day spots are stepped over). */
export function moveSpot(state: TripState, date: string, id: string, dir: -1 | 1): TripState {
  return withDay(state, date, (d) => {
    const shown = shownItems(d, state.returnDate);
    const at = shown.findIndex((i) => i.id === id);
    const other = shown[at + dir];
    if (at < 0 || !other) return d;
    const items = [...d.items];
    const a = items.findIndex((i) => i.id === id);
    const b = items.findIndex((i) => i.id === other.id);
    [items[a], items[b]] = [items[b]!, items[a]!];
    return { ...d, items };
  });
}

export type DayFields = { title: string; subtitle: string; note: string };

export function editDay(state: TripState, date: string, fields: DayFields): TripState {
  return withDay(state, date, (d) => ({
    ...d,
    title: fields.title.trim(),
    subtitle: fields.subtitle.trim(),
    note: { ...d.note, [noteField(d, state.returnDate)]: fields.note.trim() },
  }));
}

/** Copies the trip's original plan back. Checkmarks for spots that no longer exist are dropped. */
export function resetItinerary(state: TripState, trip: Trip): TripState {
  const days = copyDays(trip.days);
  const keys = new Set(days.flatMap((d) => d.items.map((i) => doneKey(d.date, i.id))));
  const done = Object.fromEntries(Object.entries(state.done).filter(([k]) => keys.has(k)));
  const selectedDate = days.some((d) => d.date === state.selectedDate) ? state.selectedDate : days[0]!.date;
  return { ...state, days, done, selectedDate };
}
