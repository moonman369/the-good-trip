import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { readLegacy } from "../scripts/legacy-source.mjs";
import { tripSeedSchema } from "../src/schemas.js";

const root = path.resolve(import.meta.dirname, "../..");
const seed = tripSeedSchema.parse(JSON.parse(readFileSync(path.join(root, "backend/seed/kashi-yatra.json"), "utf8")));
const legacy = readLegacy(path.join(root, "legacy/Kashi-Yatra_v2.html"));

const day = (date: string) => seed.days.find((d) => d.date === date)!;
const baseItems = (date: string) => day(date).items.filter((i) => !i.showWhen || i.showWhen === "always");

describe("kashi-yatra seed", () => {
  it("has 7, 9, 8 and 4 base items on 19-22 Dec (28 total)", () => {
    const counts = ["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22"].map((d) => baseItems(d).length);
    expect(counts).toEqual([7, 9, 8, 4]);
    expect(counts.reduce((a, b) => a + b)).toBe(28);
  });

  it("copies every base item exactly from the legacy file", () => {
    for (const [dom, [title, subtitle, items, note]] of Object.entries(legacy.days)) {
      const d = day(`2026-12-${dom}`);
      expect(d.title).toBe(title);
      expect(d.subtitle).toBe(subtitle);
      if (note) expect(d.note?.default).toBe(note);
      expect(baseItems(d.date).map((i) => [i.time, i.title, i.description, i.mapQuery].filter((x) => x !== undefined))).toEqual(
        items,
      );
    }
  });

  it("carries the legacy return-day special cases as data", () => {
    const [time, title, description, mapQuery] = legacy.returnDay.item;
    for (const date of seed.returnOptions) {
      const extra = day(date).items.filter((i) => i.showWhen === "returnDay");
      expect(extra).toEqual([{ id: "collect-bags-at-assi", time, title, description, mapQuery, showWhen: "returnDay" }]);
      expect(day(date).note?.whenReturnDay).toBe(legacy.returnDay.note);
    }
    const d21 = day("2026-12-21");
    const [t2, title2, desc2, map2] = legacy.notReturnDay.item;
    expect(d21.items.filter((i) => i.showWhen === "notReturnDay")).toEqual([
      { id: "one-more-night-at-assi", time: t2, title: title2, description: desc2, mapQuery: map2, showWhen: "notReturnDay" },
    ]);
    expect(d21.note?.whenNotReturnDay).toBe(legacy.notReturnDay.note);
  });

  it("copies the remaining trip copy from the legacy file", () => {
    // Every legacy category, in order, so old expenses and v1 backups stay valid; plus the ones added since.
    expect(seed.expenseCategories.filter((c) => legacy.categories.includes(c))).toEqual(legacy.categories);
    expect(seed.expenseCategories).toEqual(["Travel", "Stay", "Food & drink", "Puja & offerings", "Shopping", "Daily Use", "Medical", "Other"]);
    expect(seed.notesIntro).toBe(legacy.notesIntro);
    expect(seed.notesPlaceholder).toBe(legacy.notesPlaceholder);
    expect(seed.expenseNamePlaceholder).toBe(legacy.expenseNamePlaceholder);
    expect(seed.homeBase).toEqual(legacy.homeBase);
    expect(seed.mapSuffix).toBe(legacy.mapSuffix);
  });
});
