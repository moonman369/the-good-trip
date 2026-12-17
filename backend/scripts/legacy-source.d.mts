type LegacyItem = [string, string, string, string?];
export type LegacySource = {
  days: Record<string, [string, string, LegacyItem[], string]>;
  returnDay: { item: LegacyItem; note: string };
  notReturnDay: { day: number; item: LegacyItem; note: string };
  categories: string[];
  notesIntro: string;
  notesPlaceholder: string;
  expenseNamePlaceholder: string;
  homeBase: { label: string; mapQuery: string };
  mapSuffix: string;
  pageTitle: string;
};
export function readLegacy(path: string): LegacySource;
export function slugify(s: string): string;
