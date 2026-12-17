// One-off generator: legacy/Kashi-Yatra_v2.html -> backend/seed/kashi-yatra.json
// Usage: npm run extract-legacy   (prints a diff-friendly summary; writes the seed file)
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { readLegacy, slugify } from "./legacy-source.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const legacyPath = path.resolve(here, "../../legacy/Kashi-Yatra_v2.html");
const outPath = path.resolve(here, "../seed/kashi-yatra.json");
const L = readLegacy(legacyPath);

const YEAR_MONTH = "2026-12"; // legacy keys days by day-of-month in December 2026
const returnOptions = ["2026-12-21", "2026-12-22"];

const toItem = ([time, title, description, mapQuery], showWhen) => ({
  id: slugify(title),
  time,
  title,
  description,
  ...(mapQuery ? { mapQuery } : {}),
  ...(showWhen ? { showWhen } : {}),
});

const days = Object.entries(L.days).map(([dom, [title, subtitle, items, note]]) => {
  const date = `${YEAR_MONTH}-${String(dom).padStart(2, "0")}`;
  const outItems = items.map((it) => toItem(it));
  const dayNote = {};
  if (note) dayNote.default = note;
  if (returnOptions.includes(date)) {
    outItems.push(toItem(L.returnDay.item, "returnDay"));
    dayNote.whenReturnDay = L.returnDay.note;
  }
  if (Number(dom) === L.notReturnDay.day) {
    outItems.push(toItem(L.notReturnDay.item, "notReturnDay"));
    dayNote.whenNotReturnDay = L.notReturnDay.note;
  }
  return { date, title, subtitle, items: outItems, ...(Object.keys(dayNote).length ? { note: dayNote } : {}) };
});

const [titleText] = L.pageTitle.split(" • ");
const trip = {
  slug: "kashi-yatra",
  title: titleText,
  tagline: "Baba, the ghats and Maa Ganga in Varanasi",
  heroArt: "kashi",
  startDate: "2026-12-18",
  endDate: "2026-12-22",
  returnOptions,
  defaultReturn: "2026-12-21",
  homeBase: L.homeBase,
  mapSuffix: L.mapSuffix,
  timezoneLabel: "IST",
  notesSummary: "Bus, stay & personal notes",
  notesIntro: L.notesIntro,
  notesPlaceholder: L.notesPlaceholder,
  expenseNamePlaceholder: L.expenseNamePlaceholder,
  // Legacy categories plus ones added later, kept before "Other" so it stays last.
  expenseCategories: [...L.categories.filter((c) => c !== "Other"), "Daily Use", "Medical", "Other"],
  days,
  published: true,
};

writeFileSync(outPath, JSON.stringify(trip, null, 2) + "\n");
for (const d of days) {
  const base = d.items.filter((i) => !i.showWhen).length;
  console.log(`${d.date}: ${base} base items, ${d.items.length - base} conditional`);
}
console.log(`wrote ${path.relative(process.cwd(), outPath)}`);
