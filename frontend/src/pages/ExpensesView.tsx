import { useEffect, useRef, useState, type FormEvent } from "react";
import { dateLabel, todayLocal } from "../lib/dates";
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
  const [status, setStatus] = useState({ text: "", error: false });
  const formRef = useRef<HTMLFormElement>(null);
  const nameRef = useRef<HTMLInputElement>(null);

  const dates = [...new Set(state.expenses.map((e) => e.date))].sort().reverse();
  const current = dates.includes(filter) ? filter : "all";
  // A filter whose date no longer has entries falls back to "All dates" (legacy behaviour).
  useEffect(() => {
    if (current !== filter) setFilter(current);
  }, [current, filter]);

  // Newest date first; within a date, most recently added first (stable sort of the reversed list).
  const entries = state.expenses
    .filter((e) => current === "all" || e.date === current)
    .reverse()
    .sort((a, b) => b.date.localeCompare(a.date));
  const breakdown = categories.map((c) => [c, total(entries.filter((e) => e.category === c))] as const).filter(([, sum]) => sum > 0);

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
    if (current !== "all" && current !== date) setFilter("all"); // make sure the new entry is visible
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
            <select id="expense-category" value={category} onChange={(e) => setCategory(e.target.value)}>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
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
      <label className="field" htmlFor="expense-filter">
        View expenses
        <select id="expense-filter" value={current} onChange={(e) => setFilter(e.target.value)}>
          <option value="all">All dates</option>
          {dates.map((d) => (
            <option key={d} value={d}>
              {dateLabel(d)}
            </option>
          ))}
        </select>
      </label>
      <p id="filter-total" aria-live="polite">
        {current === "all" ? "All dates" : dateLabel(current)} · {money(total(entries))}
      </p>
      <div id="expense-list">
        {!entries.length && <p>No expenses yet. Add your first one above.</p>}
        {entries.map((e) => (
          <div className="expense-row" key={e.id}>
            <div>
              <b>{e.name}</b>
              <em>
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
            breakdown.map(([c, sum]) => (
              <div key={c}>
                <span>{c}</span>
                <span>{money(sum)}</span>
              </div>
            ))
          ) : (
            <p>No category totals yet.</p>
          )}
        </div>
      </details>
    </div>
  );
}
