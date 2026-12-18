import { z } from "zod";
import { isValidDate } from "./dates.js";

export const OWNER_ID = "owner";

const calendarDate = z.string().refine(isValidDate, { message: "Invalid date (expected a real YYYY-MM-DD date)" });
const text = (max: number) => z.string().min(1).max(max);

export const itemSchema = z.strictObject({
  id: text(100),
  time: z.string().max(40),
  title: text(200),
  description: z.string().max(2000),
  mapQuery: text(300).optional(),
  showWhen: z.enum(["always", "returnDay", "notReturnDay"]).optional(),
  skipped: z.boolean().optional(),
  /** Marked "revisit" (visited is the separate done map). */
  revisit: z.boolean().optional(),
});

export const daySchema = z.strictObject({
  date: calendarDate,
  title: z.string().max(200),
  subtitle: z.string().max(2000),
  items: z.array(itemSchema).max(200),
  note: z
    .strictObject({
      default: z.string().max(2000).optional(),
      whenReturnDay: z.string().max(2000).optional(),
      whenNotReturnDay: z.string().max(2000).optional(),
    })
    .optional(),
});

type DayLike = z.infer<typeof daySchema>;

/** Day dates ascending and unique, item ids unique within a day. */
function dayProblems(days: DayLike[]): string[] {
  const problems: string[] = [];
  days.forEach((day, i) => {
    if (i > 0 && day.date <= days[i - 1]!.date) problems.push(`days[${i}]: dates must be ascending and unique`);
    const ids = new Set<string>();
    for (const item of day.items) {
      if (ids.has(item.id)) problems.push(`days[${i}]: duplicate item id "${item.id}"`);
      ids.add(item.id);
    }
  });
  return problems;
}

// ---------------------------------------------------------------- Trip (seed files)

export const tripSeedSchema = z
  .strictObject({
    slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(100),
    title: text(120),
    tagline: z.string().max(300).optional(),
    heroArt: text(60),
    startDate: calendarDate,
    endDate: calendarDate,
    returnOptions: z.array(calendarDate).min(1),
    defaultReturn: calendarDate,
    homeBase: z.strictObject({ label: text(120), mapQuery: text(300) }),
    mapSuffix: z.string().max(300),
    timezoneLabel: text(20),
    notesSummary: text(200),
    notesIntro: z.string().max(2000),
    notesPlaceholder: z.string().max(300),
    expenseNamePlaceholder: z.string().max(120).optional(),
    expenseCategories: z.array(text(60)).min(1),
    days: z.array(daySchema).min(1),
    published: z.boolean(),
  })
  .superRefine((trip, ctx) => {
    const problems = dayProblems(trip.days);
    if (trip.startDate > trip.endDate) problems.push("startDate must be on or before endDate");
    if (trip.days.some((d) => d.date < trip.startDate || d.date > trip.endDate)) problems.push("a day is outside startDate..endDate");
    if (trip.returnOptions.some((r) => !trip.days.some((d) => d.date === r))) problems.push("every return option must be a day");
    if (!trip.returnOptions.includes(trip.defaultReturn)) problems.push("defaultReturn must be one of returnOptions");
    for (const message of problems) ctx.addIssue({ code: "custom", message });
  });

export type TripSeed = z.infer<typeof tripSeedSchema>;
export type Trip = TripSeed & { createdAt: string; updatedAt: string };

// ---------------------------------------------------------------- Trip state

export const expenseSchema = z.strictObject({
  id: text(100),
  name: z
    .string()
    .max(120)
    .refine((s) => s.trim().length > 0, { message: "Expense name is empty" }),
  paise: z.number().int().min(1).max(1_000_000_000),
  category: z.string(),
  date: calendarDate,
});

export const tripStateSchema = z.strictObject({
  returnDate: calendarDate,
  selectedDate: calendarDate,
  done: z.record(z.string().max(300), z.boolean()),
  notes: z.string().max(20_000),
  expenses: z.array(expenseSchema).max(20_000),
  days: z.array(daySchema).min(1).max(100),
  updatedAt: z.iso.datetime(),
});

export type TripState = z.infer<typeof tripStateSchema>;

export const putStateBodySchema = z.strictObject({ state: tripStateSchema });
export const loginBodySchema = z.strictObject({ username: text(200), password: text(500) });
export const restoreBodySchema = z.strictObject({ password: text(500), state: tripStateSchema });

/** Trip-dependent rules a plain schema can't express (mirrors the legacy normalize(strict) + goodExpense). */
export function stateProblems(state: TripState, trip: Pick<TripSeed, "returnOptions" | "expenseCategories">): string[] {
  const problems = dayProblems(state.days);
  if (!trip.returnOptions.includes(state.returnDate)) problems.push("returnDate is not one of the trip's return options");
  if (!state.days.some((d) => d.date === state.selectedDate && d.date <= state.returnDate)) {
    problems.push("selectedDate is not a visible day");
  }
  const seen = new Set<string>();
  state.expenses.forEach((e, i) => {
    if (seen.has(e.id)) problems.push(`expenses[${i}]: duplicate id`);
    if (!trip.expenseCategories.includes(e.category)) problems.push(`expenses[${i}]: unknown category`);
    seen.add(e.id);
  });
  return problems;
}
