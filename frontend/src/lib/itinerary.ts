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

// ---------------------------------------------------------------- "next up" (display only, never saved)

const CLOCK = String.raw`(\d{1,2})(?::(\d{2}))?`;
const MERIDIEM = String.raw`\s*([ap])\.?\s*m\b\.?`;
/** "1:45–4 PM", "7:30–9:30 PM", "10:30 AM - 1 PM", "11 to 1 PM" */
const RANGE = new RegExp(String.raw`${CLOCK}(?:${MERIDIEM})?\s*(?:[–—-]|to)\s*${CLOCK}${MERIDIEM}`, "i");
/** "9:30 AM", "1:00 PM onwards" */
const SINGLE = new RegExp(`${CLOCK}${MERIDIEM}`, "i");

/**
 * Minutes after midnight when a spot starts, from its time label. Null when the label has no clock time
 * ("On the way", "Before departure"). A range without AM/PM on its start takes it from the end
 * ("1:45–4 PM" → 1:45 PM), unless that would put the start after the end ("11–1 PM" → 11 AM).
 */
export function startMinutes(label: string): number | null {
  const range = RANGE.exec(label);
  const m = range ?? SINGLE.exec(label);
  if (!m) return null;
  const hour = Number(m[1]);
  const minute = m[2] ? Number(m[2]) : 0;
  if (hour < 1 || hour > 12 || minute > 59) return null;
  let pm: boolean;
  if (m[3]) pm = m[3].toLowerCase() === "p";
  else {
    pm = range![6]!.toLowerCase() === "p";
    if (hour % 12 > Number(range![4]) % 12) pm = !pm;
  }
  return (hour % 12) * 60 + minute + (pm ? 720 : 0);
}

/**
 * The first shown spot that isn't checked or skipped and starts now or later, but only on the day
 * that is today. Otherwise null.
 */
export function nextStop(day: Day, returnDate: string, done: Record<string, boolean>, now: { date: string; minutes: number }): Item | null {
  if (day.date !== now.date) return null;
  return (
    shownItems(day, returnDate).find((i) => {
      if (i.skipped || done[doneKey(day.date, i.id)]) return false;
      const start = startMinutes(i.time);
      return start !== null && start >= now.minutes;
    }) ?? null
  );
}

export const mapUrl =(query: string, suffix: string) =>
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

// ---------------------------------------------------------------- visit status

export type VisitStatus = "unvisited" | "visited" | "revisit";

export const VISIT_LABELS: Record<VisitStatus, string> = { unvisited: "Unvisited", visited: "Visited", revisit: "Revisit" };

export function visitStatus(done: Record<string, boolean>, date: string, item: Item): VisitStatus {
  if (done[doneKey(date, item.id)]) return "visited";
  return item.revisit ? "revisit" : "unvisited";
}

/** Visited lives in the done map (the legacy checkmark); revisit on the spot. A spot is never both. */
export function setVisitStatus(state: TripState, date: string, id: string, status: VisitStatus): TripState {
  const next = withDay(state, date, (d) => ({
    ...d,
    items: d.items.map((i) => {
      if (i.id !== id) return i;
      const { revisit: _r, ...rest } = i;
      return status === "revisit" ? { ...rest, revisit: true } : rest;
    }),
  }));
  const { [doneKey(date, id)]: _old, ...done } = state.done;
  return { ...next, done: status === "visited" ? { ...done, [doneKey(date, id)]: true } : done };
}

/** Per day: how many counted spots are marked revisit. */
export const revisitCount = (day: Day, returnDate: string, done: Record<string, boolean>) =>
  shownItems(day, returnDate).filter((i) => !i.skipped && visitStatus(done, day.date, i) === "revisit").length;

// ---------------------------------------------------------------- move between days

/** Everything needed to undo a move exactly. */
export type MoveRecord = { from: string; to: string; index: number; item: Item; movedId: string; visited: boolean | undefined };

/**
 * Moves a spot to another day. It goes in by its start time (before the first later spot), or at the
 * end if it has no clock time. A "return day only" condition is dropped so the spot shows on its new
 * day. Its visited mark moves with it, and it gets a fresh id if the new day already uses its id.
 */
export function moveToDay(state: TripState, from: string, id: string, to: string): { state: TripState; record: MoveRecord } | null {
  const source = state.days.find((d) => d.date === from);
  const target = state.days.find((d) => d.date === to);
  const index = source?.items.findIndex((i) => i.id === id) ?? -1;
  if (!source || !target || from === to || index < 0) return null;
  const item = source.items[index]!;

  let movedId = item.id;
  for (let n = 2; target.items.some((i) => i.id === movedId); n++) movedId = `${item.id}-${n}`;
  const { showWhen: _s, ...rest } = item;
  const moved: Item = { ...rest, id: movedId };

  const start = startMinutes(moved.time);
  let at = target.items.length;
  if (start !== null) {
    const later = target.items.findIndex((i) => (startMinutes(i.time) ?? -1) > start);
    if (later >= 0) at = later;
  }

  const days = state.days.map((d) => {
    if (d.date === from) return { ...d, items: d.items.filter((i) => i.id !== id) };
    if (d.date === to) return { ...d, items: [...d.items.slice(0, at), moved, ...d.items.slice(at)] };
    return d;
  });
  const visited = state.done[doneKey(from, id)];
  const { [doneKey(from, id)]: _v, ...done } = state.done;
  if (visited !== undefined) done[doneKey(to, movedId)] = visited;
  return { state: { ...state, days, done }, record: { from, to, index, item, movedId, visited } };
}

/** Puts a moved spot back exactly as it was (same id, position, conditions and visited mark). */
export function undoMove(state: TripState, r: MoveRecord): TripState {
  const target = state.days.find((d) => d.date === r.to);
  const source = state.days.find((d) => d.date === r.from);
  if (!target?.items.some((i) => i.id === r.movedId) || !source || source.items.some((i) => i.id === r.item.id)) return state;
  const days = state.days.map((d) => {
    if (d.date === r.to) return { ...d, items: d.items.filter((i) => i.id !== r.movedId) };
    if (d.date === r.from) return { ...d, items: [...d.items.slice(0, r.index), r.item, ...d.items.slice(r.index)] };
    return d;
  });
  const visitedNow = state.done[doneKey(r.to, r.movedId)];
  const { [doneKey(r.to, r.movedId)]: _v, ...done } = state.done;
  if (visitedNow !== undefined) done[doneKey(r.from, r.item.id)] = visitedNow;
  else if (r.visited !== undefined) done[doneKey(r.from, r.item.id)] = r.visited;
  return { ...state, days, done };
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
