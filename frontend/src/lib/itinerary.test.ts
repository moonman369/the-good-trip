import path from "node:path";
import { describe, expect, it } from "vitest";
import seed from "../../../backend/seed/kashi-yatra.json";
import { readLegacy } from "../../../backend/scripts/legacy-source.mjs";
import { dateRange } from "./dates";
import {
  addSpot,
  dayNote,
  deleteSpot,
  doneKey,
  editDay,
  editSpot,
  moveSpot,
  moveToDay,
  nextStop,
  progress,
  resetItinerary,
  revisitCount,
  setVisitStatus,
  shownItems,
  startMinutes,
  toggleSkip,
  undoMove,
  visibleDays,
  visitStatus,
} from "./itinerary";
import { defaultState, normalizeState } from "./state";
import type { Trip, TripState } from "./types";

const trip = seed as unknown as Trip;
const legacy = readLegacy(path.resolve(import.meta.dirname, "../../../legacy/Kashi-Yatra_v2.html"));

/** What the legacy show(d) rendered for return evening `end`: [tabs, items as [time,title,desc,map], note]. */
function legacyRender(end: number, d: number) {
  const tabs = Array.from({ length: end - 18 }, (_, i) => 19 + i);
  const [, , baseItems, baseNote] = legacy.days[String(d)]!;
  let items = baseItems.slice();
  let note = baseNote;
  if (d === end) {
    items.push(legacy.returnDay.item);
    note = legacy.returnDay.note;
  } else if (d === legacy.notReturnDay.day) {
    items.push(legacy.notReturnDay.item);
    note = legacy.notReturnDay.note;
  }
  items = items.map((it) => it.filter((x) => x !== undefined) as typeof it);
  return { tabs, items, note };
}

function render(state: TripState, date: string) {
  const day = state.days.find((d) => d.date === date)!;
  return {
    tabs: visibleDays(state).map((d) => Number(d.date.slice(8))),
    items: shownItems(day, state.returnDate).map((i) => [i.time, i.title, i.description, i.mapQuery].filter((x) => x !== undefined)),
    note: dayNote(day, state.returnDate),
  };
}

describe("return-day rules match the legacy show()", () => {
  for (const end of [21, 22]) {
    it(`renders identically with return evening ${end} Dec`, () => {
      const state = { ...defaultState(trip), returnDate: `2026-12-${end}` };
      for (let d = 19; d <= end; d++) {
        expect(render(state, `2026-12-${d}`)).toEqual(legacyRender(end, d));
      }
      expect(dateRange(trip.startDate, state.returnDate).toUpperCase()).toBe(`18–${end} DEC 2026`);
    });
  }

  it("shows 9 spots on the 21st either way, and 5 on the 22nd", () => {
    const s21 = { ...defaultState(trip), returnDate: "2026-12-21" };
    const s22 = { ...defaultState(trip), returnDate: "2026-12-22" };
    const count = (s: TripState, date: string) => shownItems(s.days.find((d) => d.date === date)!, s.returnDate).length;
    expect([count(s21, "2026-12-21"), count(s22, "2026-12-21"), count(s22, "2026-12-22")]).toEqual([9, 9, 5]);
    expect(visibleDays(s21).map((d) => d.date)).toEqual(["2026-12-19", "2026-12-20", "2026-12-21"]);
  });
});

describe("editable spots", () => {
  const D = "2026-12-19";
  const base = () => defaultState(trip);
  const day = (s: TripState, date = D) => s.days.find((d) => d.date === date)!;
  const titles = (s: TripState, date = D) => shownItems(day(s, date), s.returnDate).map((i) => i.title);
  const fields = { time: " 6:00 PM ", title: " Chai at Pappu ", description: "Quick stop", mapQuery: "" };

  it("adds a spot with a fresh id and no map link when there is no map query", () => {
    const s = addSpot(base(), D, fields, "new-1");
    const added = day(s).items.at(-1)!;
    expect(added).toEqual({ id: "new-1", time: "6:00 PM", title: "Chai at Pappu", description: "Quick stop" });
    expect(added.mapQuery).toBeUndefined();
    expect(day(base()).items).toHaveLength(7); // pure: the input is untouched
    expect(typeof day(addSpot(base(), D, fields)).items.at(-1)!.id).toBe("string");
  });

  it("edits a spot's time, title, description and map query", () => {
    const s = editSpot(base(), D, "panchganga-ghat", { time: "5:00 PM", title: "Panchganga", description: "Later", mapQuery: "Panchganga Ghat Varanasi" });
    expect(day(s).items.find((i) => i.id === "panchganga-ghat")).toEqual({
      id: "panchganga-ghat",
      time: "5:00 PM",
      title: "Panchganga",
      description: "Later",
      mapQuery: "Panchganga Ghat Varanasi",
    });
    const cleared = editSpot(s, D, "panchganga-ghat", { time: "5:00 PM", title: "Panchganga", description: "", mapQuery: " " });
    expect(day(cleared).items.find((i) => i.id === "panchganga-ghat")!.mapQuery).toBeUndefined();
  });

  it("deletes a spot and its checkmark", () => {
    let s = { ...base(), done: { [doneKey(D, "lunch-rest")]: true, [doneKey(D, "arrive-in-varanasi")]: true } };
    s = deleteSpot(s, D, "lunch-rest");
    expect(titles(s)).not.toContain("Lunch & rest");
    expect(s.done).toEqual({ [doneKey(D, "arrive-in-varanasi")]: true });
  });

  it("moves spots up and down, and not past the ends", () => {
    let s = moveSpot(base(), D, "kaal-bhairav-mandir", -1);
    expect(titles(s).slice(0, 2)).toEqual(["Kaal Bhairav Mandir", "Arrive in Varanasi"]);
    s = moveSpot(s, D, "kaal-bhairav-mandir", -1);
    expect(titles(s).slice(0, 2)).toEqual(["Kaal Bhairav Mandir", "Arrive in Varanasi"]);
    s = moveSpot(s, D, "bhairava-sadhana", 1);
    expect(titles(s).at(-1)).toBe("Bhairava sadhana");
  });

  it("steps over hidden return-day spots when moving", () => {
    // Return on the 21st: "Collect bags" is the last shown spot; the hidden "One more night" follows it in the data.
    const s = moveSpot(base(), "2026-12-21", "kedar-ghat", 1);
    expect(titles(s, "2026-12-21").slice(-2)).toEqual(["Collect bags at Assi", "Kedar Ghat"]);
  });

  it("skips and unskips; skipped spots leave the done count", () => {
    let s = { ...base(), done: { [doneKey(D, "arrive-in-varanasi")]: true } };
    expect(progress(day(s), s.returnDate, s.done)).toEqual({ done: 1, total: 7 });
    s = toggleSkip(s, D, "arrive-in-varanasi");
    s = toggleSkip(s, D, "bhairava-sadhana");
    expect(day(s).items.find((i) => i.id === "arrive-in-varanasi")!.skipped).toBe(true);
    expect(progress(day(s), s.returnDate, s.done)).toEqual({ done: 0, total: 5 });
    s = toggleSkip(s, D, "arrive-in-varanasi");
    expect("skipped" in day(s).items.find((i) => i.id === "arrive-in-varanasi")!).toBe(false);
    expect(progress(day(s), s.returnDate, s.done)).toEqual({ done: 1, total: 6 });
  });

  it("edits a day's title, subtitle and the note in effect", () => {
    let s = editDay(base(), "2026-12-21", { title: "Assi", subtitle: "Slow day", note: "Bus at 9 PM" });
    expect(day(s, "2026-12-21")).toMatchObject({ title: "Assi", subtitle: "Slow day" });
    expect(dayNote(day(s, "2026-12-21"), "2026-12-21")).toBe("Bus at 9 PM");
    // The other return choice keeps its own note.
    expect(dayNote(day(s, "2026-12-21"), "2026-12-22")).toBe(legacy.notReturnDay.note);
    s = editDay(s, D, { title: "Baba first", subtitle: "x", note: "y" });
    expect(day(s).note).toEqual({ default: "y" });
  });

  it("resets the itinerary to the trip's original plan", () => {
    let s = { ...base(), done: { [doneKey(D, "lunch-rest")]: true, [doneKey(D, "new-1")]: true }, notes: "keep me" };
    s = addSpot(s, D, fields, "new-1");
    s = deleteSpot(s, D, "manikarnika-ghat");
    s = toggleSkip(moveSpot(s, D, "lunch-rest", -1), D, "lunch-rest");
    const reset = resetItinerary(s, trip);
    expect(reset.days).toEqual(trip.days);
    expect(reset.days).not.toBe(trip.days);
    expect(reset.done).toEqual({ [doneKey(D, "lunch-rest")]: true });
    expect(reset.notes).toBe("keep me");
  });
});

describe("next up", () => {
  const h = (hh: number, mm = 0) => hh * 60 + mm;

  it("reads the start time from time labels", () => {
    expect(startMinutes("9:30 AM")).toBe(h(9, 30));
    expect(startMinutes("12:30 PM")).toBe(h(12, 30));
    expect(startMinutes("12:15 AM")).toBe(h(0, 15));
    expect(startMinutes("10:00 PM")).toBe(h(22));
    expect(startMinutes("1:45–4 PM")).toBe(h(13, 45)); // AM/PM from the end
    expect(startMinutes("7:30–9:30 PM")).toBe(h(19, 30));
    expect(startMinutes("10:30 AM - 1 PM")).toBe(h(10, 30));
    expect(startMinutes("11–1 PM")).toBe(h(11)); // a start after the end means the morning
    expect(startMinutes("1:00 PM onwards")).toBe(h(13));
    expect(startMinutes("8 pm")).toBe(h(20));
  });

  it("has no start time for labels without a clock time", () => {
    for (const label of ["On the way", "Before departure", "", "Day 2", "9:30", "13:00 PM", "9:75 AM"]) {
      expect(startMinutes(label), label).toBeNull();
    }
  });

  const day = {
    date: "2026-12-19",
    title: "",
    subtitle: "",
    items: [
      { id: "a", time: "9:30 AM", title: "A", description: "" },
      { id: "way", time: "On the way", title: "Way", description: "" },
      { id: "b", time: "1:45–4 PM", title: "B", description: "" },
      { id: "c", time: "4:30 PM", title: "C", description: "", skipped: true },
      { id: "d", time: "1:00 PM onwards", title: "D", description: "" },
      { id: "e", time: "7:30–9:30 PM", title: "E", description: "" },
    ],
  };
  const at = (minutes: number, date = "2026-12-19") => ({ date, minutes });

  it("is the first unchecked, unskipped spot that starts now or later", () => {
    expect(nextStop(day, "2026-12-21", {}, at(h(8)))?.id).toBe("a");
    expect(nextStop(day, "2026-12-21", {}, at(h(9, 30)))?.id).toBe("a"); // starts now
    expect(nextStop(day, "2026-12-21", {}, at(h(9, 31)))?.id).toBe("b"); // "On the way" is never next
    expect(nextStop(day, "2026-12-21", { "2026-12-19:b": true }, at(h(12)))?.id).toBe("d"); // checked
    expect(nextStop(day, "2026-12-21", {}, at(h(14)))?.id).toBe("e"); // C is skipped, D has started
    expect(nextStop(day, "2026-12-21", {}, at(h(19, 31)))).toBeNull(); // nothing left today
  });

  it("is nothing on any day that isn't today", () => {
    expect(nextStop(day, "2026-12-21", {}, at(h(8), "2026-12-20"))).toBeNull();
    expect(nextStop(day, "2026-12-21", {}, at(h(8), "2026-12-18"))).toBeNull();
  });
});

describe("visit status", () => {
  const item = (st: TripState, date: string, id: string) => st.days.find((d) => d.date === date)!.items.find((i) => i.id === id)!;

  it("cycles between unvisited, visited and revisit, never both", () => {
    let st = defaultState(trip);
    const d = "2026-12-19";
    expect(visitStatus(st.done, d, item(st, d, "lunch-rest"))).toBe("unvisited");
    st = setVisitStatus(st, d, "lunch-rest", "revisit");
    expect(visitStatus(st.done, d, item(st, d, "lunch-rest"))).toBe("revisit");
    expect(st.done[doneKey(d, "lunch-rest")]).toBeUndefined();
    st = setVisitStatus(st, d, "lunch-rest", "visited");
    expect(visitStatus(st.done, d, item(st, d, "lunch-rest"))).toBe("visited");
    expect(item(st, d, "lunch-rest").revisit).toBeUndefined();
    st = setVisitStatus(st, d, "lunch-rest", "unvisited");
    expect(visitStatus(st.done, d, item(st, d, "lunch-rest"))).toBe("unvisited");
    expect(st.done).toEqual({});
  });

  it("revisit is counted apart from done and survives a save/load round trip", () => {
    const st = setVisitStatus(defaultState(trip), "2026-12-19", "lunch-rest", "revisit");
    const day = st.days[0]!;
    expect(revisitCount(day, st.returnDate, st.done)).toBe(1);
    expect(progress(day, st.returnDate, st.done).done).toBe(0);
    const loaded = normalizeState(JSON.parse(JSON.stringify(st)), trip, true);
    expect(loaded.days[0]!.items.find((i) => i.id === "lunch-rest")!.revisit).toBe(true);
  });
});

describe("moving a spot to another day", () => {
  const ids = (st: TripState, date: string) => st.days.find((d) => d.date === date)!.items.map((i) => i.id);

  it("places it by start time, carries its visited mark and leaves the old day", () => {
    let st = { ...defaultState(trip), done: { [doneKey("2026-12-19", "lunch-rest")]: true } };
    const r = moveToDay(st, "2026-12-19", "lunch-rest", "2026-12-20")!; // 1:30 PM
    st = r.state;
    expect(ids(st, "2026-12-19")).not.toContain("lunch-rest");
    const to = ids(st, "2026-12-20");
    expect(to.indexOf("lunch-rest")).toBe(to.indexOf("lunch-downtime") + 1); // after 12:30 PM, before 4:30 PM
    expect(to.indexOf("lunch-rest")).toBe(to.indexOf("dashashwamedh-ghat") - 1);
    expect(st.done).toEqual({ [doneKey("2026-12-20", "lunch-rest")]: true });
  });

  it("goes at the end when it has no clock time, and drops a return-day-only condition", () => {
    const r = moveToDay(defaultState(trip), "2026-12-21", "collect-bags-at-assi", "2026-12-20")!;
    const day = r.state.days.find((d) => d.date === "2026-12-20")!;
    expect(day.items.at(-1)!.id).toBe("collect-bags-at-assi");
    expect(day.items.at(-1)!.showWhen).toBeUndefined();
    expect(shownItems(day, r.state.returnDate).map((i) => i.id)).toContain("collect-bags-at-assi");
  });

  it("gets a fresh id when the new day already has one, and undo restores everything", () => {
    const before = { ...defaultState(trip), done: { [doneKey("2026-12-19", "kaal-bhairav-mandir")]: true } };
    const r = moveToDay(before, "2026-12-19", "kaal-bhairav-mandir", "2026-12-22")!;
    expect(r.record.movedId).toBe("kaal-bhairav-mandir-2");
    expect(ids(r.state, "2026-12-22").filter((id) => id.startsWith("kaal-bhairav-mandir"))).toHaveLength(2);
    expect(r.state.done).toEqual({ [doneKey("2026-12-22", "kaal-bhairav-mandir-2")]: true });
    expect(normalizeState(JSON.parse(JSON.stringify(r.state)), trip, true).days).toEqual(r.state.days); // still valid (unique ids)
    expect(undoMove(r.state, r.record)).toEqual(before);
  });

  it("refuses moves to the same or a missing day", () => {
    const st = defaultState(trip);
    expect(moveToDay(st, "2026-12-19", "lunch-rest", "2026-12-19")).toBeNull();
    expect(moveToDay(st, "2026-12-19", "lunch-rest", "2027-01-01")).toBeNull();
    expect(moveToDay(st, "2026-12-19", "nope", "2026-12-20")).toBeNull();
  });
});
