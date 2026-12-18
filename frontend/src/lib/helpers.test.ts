import { describe, expect, it } from "vitest";
import { dateLabel, dateRange, dayMonth, daysBetween, isValidDate, todayLocal, weekday, zonedNow } from "./dates";
import { categoryColor, sortExpenses } from "./expenses";
import { money, toPaise, total } from "./money";

describe("money", () => {
  it("formats paise as en-IN rupees with 2 decimals", () => {
    expect(money(0)).toBe("₹0.00");
    expect(money(15000)).toBe("₹150.00");
    expect(money(12345678)).toBe("₹1,23,456.78");
    expect(money(1_000_000_000)).toBe("₹1,00,00,000.00");
  });

  it("converts amounts to integer paise like the legacy form", () => {
    expect(toPaise("12.34")).toBe(1234);
    expect(toPaise("0.01")).toBe(1);
    expect(toPaise("19.99")).toBe(1999);
    expect(toPaise("1.005")).toBe(100); // float rounding, same as legacy Math.round(Number(x) * 100)
    expect(Number.isNaN(toPaise("abc"))).toBe(true);
    expect(total([{ paise: 100 }, { paise: 250 }])).toBe(350);
  });
});

describe("dates", () => {
  it("accepts only real calendar dates", () => {
    expect(isValidDate("2026-12-19")).toBe(true);
    expect(isValidDate("2024-02-29")).toBe(true);
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("2023-02-29")).toBe(false);
    expect(isValidDate("2026-13-01")).toBe(false);
    expect(isValidDate("2026-1-01")).toBe(false);
    expect(isValidDate("")).toBe(false);
    expect(isValidDate(20261219)).toBe(false);
  });

  it("derives weekdays from the date (legacy: Sat Sun Mon Tue for 19-22 Dec 2026)", () => {
    expect(["2026-12-19", "2026-12-20", "2026-12-21", "2026-12-22"].map(weekday)).toEqual(["Sat", "Sun", "Mon", "Tue"]);
    expect(weekday("2026-12-18")).toBe("Fri");
  });

  it("formats day labels and header ranges", () => {
    expect(dayMonth("2026-12-19")).toBe("19 Dec");
    expect(dateRange("2026-12-18", "2026-12-21")).toBe("18–21 Dec 2026");
    expect(dateRange("2026-11-28", "2026-12-02")).toBe("28 Nov–2 Dec 2026");
    expect(dateRange("2026-12-28", "2027-01-02")).toBe("28 Dec–2 Jan 2027");
    expect(dateLabel("2026-12-03")).toBe("3 Dec 2026");
  });

  it("computes local today and day differences", () => {
    expect(todayLocal(new Date(2026, 11, 17, 23, 59))).toBe("2026-12-17");
    expect(daysBetween("2026-12-17", "2026-12-18")).toBe(1);
    expect(daysBetween("2026-12-28", "2027-01-02")).toBe(5);
  });
});

describe("zonedNow", () => {
  it("gives the date and minutes in Asia/Kolkata, whatever the device's zone", () => {
    expect(zonedNow("Asia/Kolkata", new Date("2026-12-19T07:30:00Z"))).toEqual({ date: "2026-12-19", minutes: 13 * 60 }); // 1:00 PM IST
    expect(zonedNow("Asia/Kolkata", new Date("2026-12-18T19:00:00Z"))).toEqual({ date: "2026-12-19", minutes: 30 }); // 12:30 AM IST, next day
  });
});

describe("sortExpenses", () => {
  const e = (id: string, date: string, paise: number, category: string) => ({ id, name: id, date, paise, category });
  // In the order they were added.
  const list = [e("a", "2026-12-19", 500, "Travel"), e("b", "2026-12-20", 100, "Food & drink"), e("c", "2026-12-19", 900, "Stay"), e("d", "2026-12-20", 500, "Daily Use")];
  const ids = (sort: Parameters<typeof sortExpenses>[1]) => sortExpenses(list, sort).map((x) => x.id).join("");

  it("sorts by date, amount and category, with ties newest first", () => {
    expect(ids("date-desc")).toBe("dbca"); // newest date first, then most recently added
    expect(ids("date-asc")).toBe("acbd");
    expect(ids("amount-desc")).toBe("cdab");
    expect(ids("category")).toBe("dbca"); // Daily Use, Food & drink, Stay, Travel
    expect(list.map((x) => x.id).join("")).toBe("abcd"); // the input is not mutated
  });
});

describe("categoryColor", () => {
  const cats = ["Travel", "Stay", "Food & drink", "Puja & offerings", "Shopping", "Daily Use", "Medical", "Other", "Ninth"];
  it("follows the category's place in the trip list, with grey past eight", () => {
    expect(categoryColor(cats, "Travel")).toBe("var(--cat-1)");
    expect(categoryColor(cats, "Other")).toBe("var(--cat-8)");
    expect(categoryColor(cats, "Ninth")).toBe("var(--cat-extra)");
    expect(categoryColor(cats, "Unknown")).toBe("var(--cat-extra)");
  });
});
