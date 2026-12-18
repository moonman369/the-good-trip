export type Item = {
  id: string;
  time: string;
  title: string;
  description: string;
  mapQuery?: string;
  showWhen?: "always" | "returnDay" | "notReturnDay";
  skipped?: boolean;
  /** Marked "revisit". Visited is the done map; a spot is never both. */
  revisit?: boolean;
};

export type DayNote = { default?: string; whenReturnDay?: string; whenNotReturnDay?: string };

export type Day = {
  date: string;
  title: string;
  subtitle: string;
  items: Item[];
  note?: DayNote;
};

export type TripSummary = {
  slug: string;
  title: string;
  tagline?: string;
  heroArt: string;
  startDate: string;
  endDate: string;
};

export type Trip = TripSummary & {
  returnOptions: string[];
  defaultReturn: string;
  homeBase: { label: string; mapQuery: string };
  mapSuffix: string;
  timezoneLabel: string;
  notesSummary: string;
  notesIntro: string;
  notesPlaceholder: string;
  expenseNamePlaceholder?: string;
  expenseCategories: string[];
  days: Day[];
  published: boolean;
  createdAt: string;
  updatedAt: string;
};

export type Expense = { id: string; name: string; paise: number; category: string; date: string };

export type TripState = {
  returnDate: string;
  selectedDate: string;
  done: Record<string, boolean>;
  notes: string;
  expenses: Expense[];
  /** The user's own, editable copy of the itinerary. */
  days: Day[];
  updatedAt: string;
};

export type Theme = "light" | "dark";
