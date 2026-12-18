import type { Expense } from "./types";

export const EXPENSE_SORTS = {
  "date-desc": "Date (newest first)",
  "date-asc": "Date (oldest first)",
  "amount-desc": "Amount (high to low)",
  category: "Category (A–Z)",
} as const;

export type ExpenseSort = keyof typeof EXPENSE_SORTS;

/**
 * Sorts a copy of the list (which is in the order the expenses were added). Ties keep the default
 * order: newest date first, then most recently added first. "Oldest first" is the exact reverse of that.
 */
export function sortExpenses(list: Expense[], sort: ExpenseSort): Expense[] {
  const newestFirst = [...list].reverse().sort((a, b) => b.date.localeCompare(a.date));
  switch (sort) {
    case "date-asc":
      return newestFirst.reverse();
    case "amount-desc":
      return newestFirst.sort((a, b) => b.paise - a.paise);
    case "category":
      return newestFirst.sort((a, b) => a.category.localeCompare(b.category));
    default:
      return newestFirst;
  }
}

/** Categorical slots in the stylesheet (--cat-1 … --cat-8, light and dark steps). */
export const CATEGORY_SLOTS = 8;

/**
 * A category's colour follows its place in the trip's category list, so it never changes with filters.
 * Categories past the last slot share a neutral grey instead of a made-up hue.
 */
export function categoryColor(categories: string[], category: string): string {
  const i = categories.indexOf(category);
  return i >= 0 && i < CATEGORY_SLOTS ? `var(--cat-${i + 1})` : "var(--cat-extra)";
}
