import { useEffect, useRef, useState, type FormEvent } from "react";
import { dateLabel, todayLocal } from "../lib/dates";
import { categoryColor, EXPENSE_SORTS, sortExpenses, type ExpenseSort } from "../lib/expenses";
import { money, toPaise, total } from "../lib/money";
import { goodExpense } from "../lib/state";
import type { Expense, Trip, TripState } from "../lib/types";

type Props = { trip: Trip; state: TripState; update: (change: (s: TripState) => TripState) => boolean };

const newId = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;

export function ExpensesView({ trip, state, update }: Props) {
  const categories = trip.expenseCategories;
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [amount, setAmount] = useState("");
  const [category, setCategory] = useState(categories[0]!);
  const [date, setDate] = useState(todayLocal);
  const [filter, setFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [sort, setSort] = useState<ExpenseSort>("date-desc");
  const [status, setStatus] = useState({ text: "", error: false });
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const dates = [...new Set(state.expenses.map((e) => e.date))].sort().reverse();
  const current = dates.includes(filter) ? filter : "all";
  const usedCategories = categories.filter((c) => state.expenses.some((e) => e.category === c));
  const currentCategory = usedCategories.includes(categoryFilter) ? categoryFilter : "all";
  // A filter whose date (or category) no longer has entries falls back to "All" (legacy behaviour for dates).
  useEffect(() => {
    if (current !== filter) setFilter(current);
    if (currentCategory !== categoryFilter) setCategoryFilter(currentCategory);
  }, [current, filter, currentCategory, categoryFilter]);

  const forDate = state.expenses.filter((e) => current === "all" || e.date === current);
  const entries = sortExpenses(
    forDate.filter((e) => currentCategory === "all" || e.category === currentCategory),
    sort,
  );
  const filtered = current !== "all" || currentCategory !== "all";
  // The category breakdown follows the date filter only, so it still compares categories. Largest first.
  const breakdown = categories
    .map((c) => [c, total(forDate.filter((e) => e.category === c))] as const)
    .filter(([, sum]) => sum > 0)
    .sort((a, b) => b[1] - a[1]);
  const breakdownTotal = total(forDate);
  const dot = (c: string) => <span className="cat-dot" style={{ background: categoryColor(categories, c) }} aria-hidden="true" />;

  function clearFilters() {
    setFilter("all");
    setCategoryFilter("all");
  }

  const note = (text: string, error = false) => setStatus({ text, error });

  function resetForm() {
    setEditingId(null);
    setName("");
    setAmount("");
    setCategory(categories[0]!);
    setDate(todayLocal());
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    const entry: Expense = { id: editingId ?? newId(), name: name.trim(), paise: toPaise(amount), category, date };
    if (!goodExpense(entry, categories)) return note("Enter a description, positive amount and valid date.", true);
    if (editingId && !state.expenses.some((e) => e.id === editingId)) {
      resetForm();
      return note("Entry no longer exists.", true);
    }
    const wasEdit = !!editingId;
    const saved = update((s) => ({
      ...s,
      expenses: wasEdit ? s.expenses.map((e) => (e.id === entry.id ? entry : e)) : [...s.expenses, entry],
    }));
    resetForm();
    setDate(date); // keep the chosen date for the next entry
    // Make sure the new entry is visible.
    if (current !== "all" && current !== date) setFilter("all");
    if (currentCategory !== "all" && currentCategory !== category) setCategoryFilter("all");
    note(saved ? (wasEdit ? "Expense updated." : "Expense added.") : "Updated in memory. Export a backup to keep it.", !saved);
  }

  function edit(e: Expense) {
    setEditingId(e.id);
    setName(e.name);
    setAmount((e.paise / 100).toFixed(2));
    setCategory(e.category);
    setDate(e.date);
    note(`Editing ${e.name}`);
    nameRef.current?.focus();
    formRef.current?.scrollIntoView?.({ block: "center" });
  }

  function remove(e: Expense) {
    if (!window.confirm(`Delete "${e.name}" (${money(e.paise)})?`)) return;
    const saved = update((s) => ({ ...s, expenses: s.expenses.filter((x) => x.id !== e.id) }));
    if (editingId === e.id) resetForm();
    note(saved ? "Expense deleted." : "Deleted in memory. Export a backup to keep it.", !saved);
  }

  return (
    <div className="panel">
      <h2>Trip expenses</h2>
      <div className="expense-summary">
        <p>Total spent · INR</p>
        <div id="trip-total" aria-live="polite">
          {money(total(state.expenses))}
        </div>
        <div id="expense-count">
          {state.expenses.length} {state.expenses.length === 1 ? "entry" : "entries"}
        </div>
      </div>
      <form ref={formRef} onSubmit={submit}>
        <label className="field" htmlFor="expense-name">
          Expense
          <input
            ref={nameRef}
            id="expense-name"
            type="text"
            maxLength={120}
            placeholder={trip.expenseNamePlaceholder ?? "e.g. Lunch"}
            required
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="fields">
          <label className="field" htmlFor="expense-amount">
            Amount (₹)
            <input
              id="expense-amount"
              type="number"
              inputMode="decimal"
              min="0.01"
              max="10000000"
              step="0.01"
              placeholder="0.00"
              required
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
            />
          </label>
          <label className="field" htmlFor="expense-category">
            Category
            <span className="dot-select">
              {dot(category)}
              <select id="expense-category" value={category} onChange={(e) => setCategory(e.target.value)}>
                {categories.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </span>
          </label>
        </div>
        <label className="field" htmlFor="expense-date">
          Date
          <input id="expense-date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
        <div className="actions">
          <button className="primary" id="expense-submit" type="submit">
            {editingId ? "Save changes" : "+ Add expense"}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                resetForm();
                note("Edit cancelled.");
              }}
            >
              Cancel edit
            </button>
          )}
        </div>
        <p id="expense-status" role="status" className={status.error ? "error" : ""}>
          {status.text}
        </p>
      </form>
      <h3>View expenses</h3>
      <div className="expense-controls">
        <label className="field" htmlFor="expense-filter">
          Date
          <select id="expense-filter" value={current} onChange={(e) => setFilter(e.target.value)}>
            <option value="all">All dates</option>
            {dates.map((d) => (
              <option key={d} value={d}>
                {dateLabel(d)}
              </option>
            ))}
          </select>
        </label>
        <label className="field" htmlFor="expense-category-filter">
          Category
          <span className={currentCategory === "all" ? undefined : "dot-select"}>
            {currentCategory !== "all" && dot(currentCategory)}
            <select id="expense-category-filter" value={currentCategory} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="all">All categories</option>
              {usedCategories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </span>
        </label>
        <label className="field sort" htmlFor="expense-sort">
          Sort by
          <select id="expense-sort" value={sort} onChange={(e) => setSort(e.target.value as ExpenseSort)}>
            {Object.entries(EXPENSE_SORTS).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
      <p id="filter-total" aria-live="polite">
        <span>
          {filtered ? "Filtered: " : ""}
          {current === "all" ? "All dates" : dateLabel(current)}
          {currentCategory !== "all" && ` · ${currentCategory}`} · {money(total(entries))}
        </span>
        <span>
          Sorted by {EXPENSE_SORTS[sort].toLowerCase()}
          {filtered && (
            <>
              {" · "}
              <button type="button" className="link-button" aria-label="Clear filters" onClick={clearFilters}>
                Clear
              </button>
            </>
          )}
        </span>
      </p>
      <div id="expense-list">
        {!entries.length && <p>{state.expenses.length ? "No expenses match these filters." : "No expenses yet. Add your first one above."}</p>}
        {entries.map((e) => (
          <div className="expense-row" key={e.id}>
            <div>
              <b>{e.name}</b>
              <em>
                {dot(e.category)}
                {e.category} · {dateLabel(e.date)}
              </em>
            </div>
            <span className="amount">{money(e.paise)}</span>
            <div className="expense-actions">
              <button type="button" aria-label={`Edit ${e.name}`} onClick={() => edit(e)}>
                Edit
              </button>
              <button type="button" aria-label={`Delete ${e.name}`} onClick={() => remove(e)}>
                Delete
              </button>
            </div>
          </div>
        ))}
      </div>
      <details className="breakdown">
        <summary>Spending by category</summary>
        <div id="expense-breakdown">
          {breakdown.length ? (
            breakdown.map(([c, sum]) => {
              const share = (sum / breakdownTotal) * 100;
              return (
                <div key={c} className="cat-total">
                  <span className="cat-name">
                    {dot(c)}
                    {c}
                  </span>
                  <span className="cat-sum">
                    {money(sum)} · {share < 1 ? "<1" : Math.round(share)}%
                  </span>
                  <span className="cat-bar" aria-hidden="true">
                    <span style={{ width: `${Math.max(share, 1)}%`, background: categoryColor(categories, c) }} />
                  </span>
                </div>
              );
            })
          ) : (
            <p>No category totals yet.</p>
          )}
        </div>
      </details>
    </div>
  );
}
