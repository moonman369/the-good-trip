import { describe, expect, it } from "vitest";
import seed from "../../../backend/seed/kashi-yatra.json";
import v1 from "./__fixtures__/kashi-v1-backup.json";
import { backupFileName, makeBackup, parseBackup } from "./backup";
import { addSpot, toggleSkip } from "./itinerary";
import { defaultState, normalizeState } from "./state";
import type { Trip } from "./types";

const trip = seed as unknown as Trip;
const clone = <T>(x: T): T => structuredClone(x);

describe("v1 (legacy) backups", () => {
  it("converts return date, day, done keys, notes, theme and expenses", () => {
    const { state, theme } = parseBackup(clone(v1), trip);
    expect(state.returnDate).toBe("2026-12-22");
    expect(state.selectedDate).toBe("2026-12-20");
    expect(state.done).toEqual({
      "2026-12-19:arrive-in-varanasi": true,
      "2026-12-19:kaal-bhairav-mandir": true,
      "2026-12-19:lunch-rest": false,
      "2026-12-20:kashi-vishwanath": true,
      "2026-12-21:one-more-night-at-assi": true,
      "2026-12-22:collect-bags-at-assi": true,
      "2026-12-22:kaal-bhairav-mandir": false,
    });
    expect(state.notes).toBe(v1.state.notes);
    expect(state.expenses).toEqual(v1.state.expenses);
    expect(theme).toBe("light");
    expect(state.days).toEqual(trip.days); // no days in v1: filled from the template
  });

  it("rejects bad v1 data strictly", () => {
    const bad = (change: (b: typeof v1) => void) => {
      const b = clone(v1);
      change(b);
      return () => parseBackup(b, trip);
    };
    expect(bad((b) => (b.state.end = 23))).toThrow("Invalid itinerary day or return date.");
    expect(bad((b) => (b.state.day = 22 + 0 * (b.state.end = 21)))).toThrow("Invalid itinerary day or return date.");
    expect(bad((b) => ((b.state.done as Record<string, unknown>)["19Arrive in Varanasi"] = "yes"))).toThrow("Invalid checklist value.");
    expect(bad((b) => (b.state.expenses[0]!.date = "2026-02-30"))).toThrow("Invalid or duplicate expense entry.");
    expect(bad((b) => (b.state.expenses[1]!.id = b.state.expenses[0]!.id))).toThrow("Invalid or duplicate expense entry.");
    expect(bad((b) => (b.state.theme = "blue"))).toThrow("Invalid theme.");
    expect(bad((b) => (b.version = 3))).toThrow("Choose a valid Kashi Yatra JSON backup.");
  });
});

describe("v2 backups", () => {
  const edited = () => {
    let s = { ...defaultState(trip), notes: "hi", updatedAt: "2026-12-19T10:00:00.000Z" };
    s = toggleSkip(addSpot(s, "2026-12-20", { time: "", title: "Blue Lassi", description: "", mapQuery: "" }, "x1"), "2026-12-20", "late-night-japa");
    return s;
  };

  it("round-trips an exported backup, including edited spots", () => {
    const backup = JSON.parse(JSON.stringify(makeBackup(trip, edited(), "dark", new Date("2026-12-19T10:30:00.000Z"))));
    expect(backup).toMatchObject({ format: "the-good-trip-backup", version: 2, tripSlug: "kashi-yatra", theme: "dark" });
    expect(parseBackup(backup, trip)).toEqual({ state: edited(), theme: "dark" });
  });

  it("imports a v2 backup with no days by filling them from the template", () => {
    const backup = JSON.parse(JSON.stringify(makeBackup(trip, edited(), "dark")));
    delete backup.state.days;
    expect(parseBackup(backup, trip).state.days).toEqual(trip.days);
  });

  it("rejects bad itineraries, wrong trips and bad dates strictly", () => {
    const make = (change: (b: ReturnType<typeof makeBackup>) => void) => {
      const b = makeBackup(trip, edited(), "dark");
      change(b);
      return () => parseBackup(JSON.parse(JSON.stringify(b)), trip);
    };
    expect(make((b) => (b.tripSlug = "goa"))).toThrow("This backup is for a different trip.");
    expect(make((b) => (b.state.days[0]!.items[1]!.id = b.state.days[0]!.items[0]!.id))).toThrow("Invalid itinerary.");
    expect(make((b) => ((b.state.days[0]!.items[0] as { title: string }).title = ""))).toThrow("Invalid itinerary.");
    expect(make((b) => (b.state.days = []))).toThrow("Invalid itinerary.");
    expect(make((b) => (b.state.selectedDate = "2026-12-22"))).toThrow("Invalid itinerary day or return date.");
    expect(make((b) => (b.state.expenses = [{ id: "a", name: "x", paise: 1, category: "Gifts", date: "2026-12-19" }]))).toThrow(
      "Invalid or duplicate expense entry.",
    );
    expect(make((b) => (b.state.notes = "x".repeat(20_001)))).toThrow("Trip notes are too long.");
  });

  it("names the file after the trip", () => {
    expect(backupFileName(trip, new Date("2026-12-19T10:30:00.123Z"))).toBe("Kashi-Yatra-backup-2026-12-19T10-30-00-123Z.json");
  });
});

describe("loading saved state is lenient", () => {
  it("drops bad entries instead of failing", () => {
    const s = normalizeState(
      {
        returnDate: "2026-12-25",
        selectedDate: "2026-12-20",
        done: { a: true, b: "yes" },
        notes: 5,
        expenses: [{ id: "a", name: "ok", paise: 100, category: "Travel", date: "2026-12-19" }, { id: "b" }],
        days: [{ ...trip.days[0]!, items: [...trip.days[0]!.items, { id: 7 }] }],
      },
      trip,
    );
    expect(s.returnDate).toBe(trip.defaultReturn);
    expect(s.selectedDate).toBe("2026-12-19");
    expect(s.done).toEqual({ a: true });
    expect(s.notes).toBe("");
    expect(s.expenses).toHaveLength(1);
    expect(s.days).toEqual([trip.days[0]]);
  });
});
