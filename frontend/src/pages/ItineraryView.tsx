import { useEffect, useState, type FormEvent } from "react";
import { dayMonth, weekday, zonedNow } from "../lib/dates";
import {
  addSpot,
  dayNote,
  deleteSpot,
  doneKey,
  editDay,
  editSpot,
  mapUrl,
  moveSpot,
  nextStop,
  progress,
  shownItems,
  toggleSkip,
  visibleDays,
  type SpotFields,
} from "../lib/itinerary";
import { NOTES_MAX } from "../lib/state";
import type { Day, Item, Trip, TripState } from "../lib/types";

type Props = { trip: Trip; state: TripState; update: (change: (s: TripState) => TripState) => boolean; active: boolean };

/** "Next up" follows the trip's local time (IST), whatever the device's time zone. */
const TRIP_TIME_ZONE = "Asia/Kolkata";

/** The current time, refreshed at the start of every minute and when the page becomes visible again. */
function useMinuteClock(): Date {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    let timer = 0;
    const tick = () => {
      setNow(new Date());
      timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    };
    timer = window.setTimeout(tick, 60_000 - (Date.now() % 60_000) + 50);
    const onVisible = () => document.visibilityState === "visible" && setNow(new Date());
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);
  return now;
}

const spotId = (id: string) => `spot-${id}`;

/** Which inline form is open: day details, a new spot, or the id of the spot being edited. */
type OpenForm = null | "day" | "new" | { id: string };

export function ItineraryView({ trip, state, update, active }: Props) {
  const days = visibleDays(state);
  const day = days.find((d) => d.date === state.selectedDate) ?? days[0]!;
  const index = days.indexOf(day);
  const isLast = index === days.length - 1;
  const items = shownItems(day, state.returnDate);
  const count = progress(day, state.returnDate, state.done);
  const note = dayNote(day, state.returnDate);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<OpenForm>(null);
  const now = useMinuteClock();
  const next = nextStop(day, state.returnDate, state.done, zonedNow(TRIP_TIME_ZONE, now));

  function scrollToNext() {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(spotId(next!.id))?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  }

  function show(date: string) {
    if (date !== state.selectedDate) update((s) => ({ ...s, selectedDate: date }));
    setEditing(false);
    setForm(null);
    if (active) window.scrollTo(0, 0);
  }

  function chooseReturn(returnDate: string) {
    // Clamp the selected day to the new last day (legacy: Math.min(n, d)).
    update((s) => ({ ...s, returnDate, selectedDate: s.selectedDate <= returnDate ? s.selectedDate : returnDate }));
    setForm(null);
    if (active) window.scrollTo(0, 0);
  }

  return (
    <>
      {trip.returnOptions.length > 1 && (
        <section id="return-options">
          Return evening
          <div>
            {trip.returnOptions.map((r, i) => (
              <span key={r}>
                {i > 0 && " "}
                <button type="button" aria-pressed={state.returnDate === r} onClick={() => chooseReturn(r)}>
                  {dayMonth(r)}
                </button>
              </span>
            ))}
          </div>
        </section>
      )}
      <nav id="day-nav" aria-label="Itinerary days">
        {days.map((d) => (
          <button key={d.date} type="button" aria-pressed={d.date === day.date} onClick={() => show(d.date)}>
            <span>{weekday(d.date)}</span>
            {dayMonth(d.date)}
          </button>
        ))}
      </nav>
      <main>
        {form === "day" ? (
          <DayForm
            day={day}
            note={note}
            onCancel={() => setForm(null)}
            onSave={(fields) => {
              update((s) => editDay(s, day.date, fields));
              setForm(null);
            }}
          />
        ) : (
          <>
            <h2>{day.title}</h2>
            <p>{day.subtitle}</p>
            {note && (
              <details className="day-note">
                <summary>If delayed</summary>
                <aside>{note}</aside>
              </details>
            )}
          </>
        )}
        <div className="bar">
          <progress max={Math.max(count.total, 1)} value={count.done} />
          <span aria-live="polite">
            {count.done} of {count.total} done
          </span>
        </div>
        {next && (
          <button type="button" className="next-bar" onClick={scrollToNext}>
            <span className="next-pill">Next up</span>
            <span className="next-text">
              <time>{next.time}</time> {next.title}
            </span>
            <span aria-hidden="true">↓</span>
          </button>
        )}
        {items.map((item, i) =>
          typeof form === "object" && form?.id === item.id ? (
            <SpotForm
              key={item.id}
              item={item}
              onCancel={() => setForm(null)}
              onSave={(fields) => {
                update((s) => editSpot(s, day.date, item.id, fields));
                setForm(null);
              }}
            />
          ) : (
            <SpotRow
              key={item.id}
              item={item}
              day={day}
              trip={trip}
              checked={!!state.done[doneKey(day.date, item.id)]}
              isNext={item.id === next?.id}
              editing={editing}
              first={i === 0}
              last={i === items.length - 1}
              update={update}
              onEdit={() => setForm({ id: item.id })}
            />
          ),
        )}
        {form === "new" && (
          <SpotForm
            onCancel={() => setForm(null)}
            onSave={(fields) => {
              update((s) => addSpot(s, day.date, fields));
              setForm(null);
            }}
          />
        )}
        <div className="day-tools">
          {editing && (
            <>
              <button type="button" onClick={() => setForm("new")} disabled={form === "new"}>
                + Add spot
              </button>
              <button type="button" onClick={() => setForm("day")} disabled={form === "day"}>
                Edit day details
              </button>
            </>
          )}
          <button
            type="button"
            aria-pressed={editing}
            onClick={() => {
              setEditing(!editing);
              setForm(null);
            }}
          >
            {editing ? "Done editing" : "✎ Edit this day"}
          </button>
        </div>
      </main>
      <footer>
        <button id="next" type="button" onClick={() => show(isLast ? days[0]!.date : days[index + 1]!.date)}>
          {isLast ? `Back to ${dayMonth(days[0]!.date)} ↑` : `Next day · ${dayMonth(days[index + 1]!.date)} →`}
        </button>
        <details>
          <summary>{trip.notesSummary}</summary>
          <p>{trip.notesIntro}</p>
          <textarea
            rows={4}
            aria-label="Trip notes"
            id="trip-notes"
            placeholder={trip.notesPlaceholder}
            maxLength={NOTES_MAX}
            value={state.notes}
            onChange={(e) => update((s) => ({ ...s, notes: e.target.value }))}
          />
        </details>
      </footer>
    </>
  );
}

type RowProps = {
  item: Item;
  day: Day;
  trip: Trip;
  checked: boolean;
  isNext: boolean;
  editing: boolean;
  first: boolean;
  last: boolean;
  update: Props["update"];
  onEdit: () => void;
};

function SpotRow({ item, day, trip, checked, isNext, editing, first, last, update, onEdit }: RowProps) {
  const key = doneKey(day.date, item.id);
  return (
    <div id={spotId(item.id)} className={["row", item.skipped && "skipped", isNext && "next"].filter(Boolean).join(" ")}>
      <label className="it-label">
        <input
          type="checkbox"
          checked={checked}
          disabled={item.skipped}
          onChange={(e) => update((s) => ({ ...s, done: { ...s.done, [key]: e.target.checked } }))}
        />
        <div>
          {(item.time || isNext) && (
            <span className="time-line">
              {item.time && <time>{item.time}</time>}
              {isNext && <span className="next-pill">Next up</span>}
            </span>
          )}
          <b>{item.title}</b>
          {item.description && <em>{item.description}</em>}
          {item.skipped && <em className="skip-tag">Skipped</em>}
        </div>
      </label>
      {item.mapQuery && (
        <a target="_blank" rel="noopener" aria-label={`Map for ${item.mapQuery}`} href={mapUrl(item.mapQuery, trip.mapSuffix)}>
          Map ↗
        </a>
      )}
      {editing && (
        <div className="spot-tools">
          <button type="button" aria-label={`Edit ${item.title}`} onClick={onEdit}>
            Edit
          </button>
          <button type="button" aria-label={`Move ${item.title} up`} disabled={first} onClick={() => update((s) => moveSpot(s, day.date, item.id, -1))}>
            ↑
          </button>
          <button type="button" aria-label={`Move ${item.title} down`} disabled={last} onClick={() => update((s) => moveSpot(s, day.date, item.id, 1))}>
            ↓
          </button>
          <button type="button" aria-label={`${item.skipped ? "Unskip" : "Skip"} ${item.title}`} onClick={() => update((s) => toggleSkip(s, day.date, item.id))}>
            {item.skipped ? "Unskip" : "Skip"}
          </button>
          <button
            type="button"
            className="danger"
            aria-label={`Delete ${item.title}`}
            onClick={() => window.confirm(`Delete "${item.title}"?`) && update((s) => deleteSpot(s, day.date, item.id))}
          >
            Delete
          </button>
        </div>
      )}
    </div>
  );
}

function SpotForm({ item, onSave, onCancel }: { item?: Item; onSave: (f: SpotFields) => void; onCancel: () => void }) {
  const [f, setF] = useState<SpotFields>({
    time: item?.time ?? "",
    title: item?.title ?? "",
    description: item?.description ?? "",
    mapQuery: item?.mapQuery ?? "",
  });
  const set = (k: keyof SpotFields) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (f.title.trim()) onSave(f);
  };
  const prefix = item ? `edit-${item.id}` : "new-spot";
  return (
    <form className="inline-form" onSubmit={submit} aria-label={item ? `Edit ${item.title}` : "New spot"}>
      <div className="fields">
        <label className="field" htmlFor={`${prefix}-time`}>
          Time
          <input id={`${prefix}-time`} maxLength={40} placeholder="e.g. 4:30 PM" value={f.time} onChange={set("time")} />
        </label>
        <label className="field" htmlFor={`${prefix}-map`}>
          Map search
          <input id={`${prefix}-map`} maxLength={300} placeholder="Optional" value={f.mapQuery} onChange={set("mapQuery")} />
        </label>
      </div>
      <label className="field" htmlFor={`${prefix}-title`}>
        Spot
        <input id={`${prefix}-title`} maxLength={200} required value={f.title} onChange={set("title")} autoFocus />
      </label>
      <label className="field" htmlFor={`${prefix}-desc`}>
        Description
        <textarea id={`${prefix}-desc`} rows={3} maxLength={2000} value={f.description} onChange={set("description")} />
      </label>
      <div className="actions">
        <button className="primary" type="submit">
          {item ? "Save spot" : "+ Add spot"}
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

function DayForm({ day, note, onSave, onCancel }: { day: Day; note: string; onSave: (f: { title: string; subtitle: string; note: string }) => void; onCancel: () => void }) {
  const [f, setF] = useState({ title: day.title, subtitle: day.subtitle, note });
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onSave(f);
  };
  return (
    <form className="inline-form" onSubmit={submit} aria-label="Edit day details">
      <label className="field" htmlFor="day-title">
        Day title
        <input id="day-title" maxLength={200} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} autoFocus />
      </label>
      <label className="field" htmlFor="day-subtitle">
        Subtitle
        <textarea id="day-subtitle" rows={2} maxLength={2000} value={f.subtitle} onChange={(e) => setF({ ...f, subtitle: e.target.value })} />
      </label>
      <label className="field" htmlFor="day-note">
        Day note
        <textarea id="day-note" rows={2} maxLength={2000} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />
      </label>
      <div className="actions">
        <button className="primary" type="submit">
          Save day
        </button>
        <button type="button" onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
