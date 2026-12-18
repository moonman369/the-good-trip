import { useEffect, useRef, useState, type FormEvent, type PointerEvent as ReactPointerEvent, type RefObject } from "react";
import { dayMonth, weekday, zonedNow } from "../lib/dates";
import {
  addSpot,
  dayNote,
  deleteSpot,
  editDay,
  editSpot,
  mapUrl,
  moveSpot,
  moveToDay,
  nextStop,
  progress,
  revisitCount,
  setVisitStatus,
  shownItems,
  toggleSkip,
  undoMove,
  visibleDays,
  visitStatus,
  VISIT_LABELS,
  type MoveRecord,
  type SpotFields,
  type VisitStatus,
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
const dayLabel = (date: string) => `${weekday(date)} ${dayMonth(date)}`;

type Box = { left: number; top: number; right: number; bottom: number };
type Drag = { id: string; title: string; card: Box; over: string | null };
type GripHandlers = {
  onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>, item: Item) => void;
  onPointerMove: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  /** True if this click is the one a drag of this spot just ended with (ignore it). */
  consumeClick: (id: string) => boolean;
};

/** The dragged card floats this far above the pointer, so a finger never hides it. */
const CARD_GAP = 18;

/** Where the dragged card sits for a pointer position: centred above it and kept on screen. */
function cardBox(x: number, y: number, card: HTMLElement | null): Box {
  const w = card?.offsetWidth ?? 200;
  const h = card?.offsetHeight ?? 52;
  const left = Math.min(Math.max(x - w / 2, 8), window.innerWidth - w - 8);
  const bottom = y - CARD_GAP;
  return { left, top: bottom - h, right: left + w, bottom };
}

/**
 * The day to drop on: the tab under the pointer, otherwise the tab the dragged card overlaps most.
 * Null when that is the spot's own day (or nothing is touched).
 */
function dropTarget(x: number, y: number, card: Box, current: string): string | null {
  let best = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-day-tab]")?.dataset.dayTab ?? null;
  if (!best) {
    let most = 0;
    for (const tab of document.querySelectorAll<HTMLElement>("[data-day-tab]")) {
      const r = tab.getBoundingClientRect();
      const w = Math.min(r.right, card.right) - Math.max(r.left, card.left);
      const h = Math.min(r.bottom, card.bottom) - Math.max(r.top, card.top);
      if (w > 0 && h > 0 && w * h > most) {
        most = w * h;
        best = tab.dataset.dayTab ?? null;
      }
    }
  }
  return best === current ? null : best;
}

/**
 * Drag a spot by its grip onto a day tab. Pointer events cover mouse, touch and pen alike; the grip has
 * touch-action: none, so on a phone the drag starts straight away instead of scrolling the page.
 * A press that moves less than 6px is a tap (the grip's click opens the options instead).
 */
function useSpotDrag(
  currentDate: string,
  onDrop: (id: string, date: string) => void,
): { drag: Drag | null; grip: GripHandlers; cardRef: RefObject<HTMLDivElement | null> } {
  const [drag, setDrag] = useState<Drag | null>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const press = useRef<{ id: string; title: string; x: number; y: number } | null>(null);
  const current = useRef<Drag | null>(null);
  // A drag can end with a click on the grip; ignore only that one (same spot, right after the drop).
  const justDropped = useRef<{ id: string; at: number } | null>(null);

  const set = (d: Drag | null) => {
    current.current = d;
    setDrag(d);
  };

  const active = !!drag;
  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      press.current = null;
      set(null);
    };
    window.addEventListener("keydown", onKey);
    document.body.classList.add("dragging");
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.classList.remove("dragging");
    };
  }, [active]);

  const grip: GripHandlers = {
    onPointerDown(e, item) {
      if (e.button !== 0) return;
      press.current = { id: item.id, title: item.title, x: e.clientX, y: e.clientY };
      e.currentTarget.setPointerCapture?.(e.pointerId);
    },
    onPointerMove(e) {
      const p = press.current;
      if (!p) return;
      if (!current.current && Math.hypot(e.clientX - p.x, e.clientY - p.y) < 6) return;
      const card = cardBox(e.clientX, e.clientY, cardRef.current);
      set({ id: p.id, title: p.title, card, over: dropTarget(e.clientX, e.clientY, card, currentDate) });
    },
    onPointerUp() {
      press.current = null;
      const d = current.current;
      if (!d) return;
      justDropped.current = { id: d.id, at: performance.now() };
      set(null);
      if (d.over) onDrop(d.id, d.over);
    },
    onPointerCancel() {
      press.current = null;
      set(null);
    },
    consumeClick(id) {
      const j = justDropped.current;
      justDropped.current = null;
      return !!j && j.id === id && performance.now() - j.at < 400;
    },
  };
  return { drag, grip, cardRef };
}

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
  const [optionsFor, setOptionsFor] = useState<string | null>(null);
  const [moved, setMoved] = useState<{ record: MoveRecord; title: string } | null>(null);
  const revisits = revisitCount(day, state.returnDate, state.done);
  const { drag, grip, cardRef } = useSpotDrag(day.date, moveTo);
  const now = useMinuteClock();
  const next = nextStop(day, state.returnDate, state.done, zonedNow(TRIP_TIME_ZONE, now));

  function moveTo(id: string, to: string) {
    const result = moveToDay(state, day.date, id, to);
    if (!result) return;
    update((s) => moveToDay(s, day.date, id, to)?.state ?? s);
    setOptionsFor(null);
    setMoved({ record: result.record, title: result.record.item.title });
  }

  function undo() {
    const record = moved!.record;
    update((s) => undoMove(s, record));
    setMoved(null);
  }

  // The "Moved … Undo" message stays for 8 seconds.
  useEffect(() => {
    if (!moved) return;
    const timer = window.setTimeout(() => setMoved(null), 8000);
    return () => window.clearTimeout(timer);
  }, [moved]);

  function scrollToNext() {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    document.getElementById(spotId(next!.id))?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
  }

  function show(date: string) {
    if (date !== state.selectedDate) update((s) => ({ ...s, selectedDate: date }));
    setEditing(false);
    setForm(null);
    setOptionsFor(null);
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
          <button
            key={d.date}
            type="button"
            aria-pressed={d.date === day.date}
            data-day-tab={d.date}
            className={drag ? (drag.over === d.date ? "drop-target over" : d.date === day.date ? "" : "drop-target") : undefined}
            onClick={() => show(d.date)}
          >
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
            {revisits > 0 && ` · ${revisits} to revisit`}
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
              status={visitStatus(state.done, day.date, item)}
              isNext={item.id === next?.id}
              days={days}
              optionsOpen={optionsFor === item.id}
              dragging={drag?.id === item.id}
              grip={grip}
              onOptions={() => setOptionsFor(optionsFor === item.id ? null : item.id)}
              onStatus={(status) => update((s) => setVisitStatus(s, day.date, item.id, status))}
              onMove={(to) => moveTo(item.id, to)}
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
      {drag && (
        <div ref={cardRef} className="drag-ghost" aria-hidden="true" style={{ left: drag.card.left, top: drag.card.top }}>
          <b>{drag.title}</b>
          <span>{drag.over ? `Drop on ${dayLabel(drag.over)}` : "Drop on a day above"}</span>
        </div>
      )}
      {moved && (
        <div className="toast" role="status">
          <span>
            Moved “{moved.title}” to {dayLabel(moved.record.to)}.
          </span>
          <button type="button" onClick={undo}>
            Undo
          </button>
          <button
            type="button"
            onClick={() => {
              show(moved.record.to);
              setMoved(null);
            }}
          >
            View
          </button>
        </div>
      )}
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
  status: VisitStatus;
  isNext: boolean;
  days: Day[];
  optionsOpen: boolean;
  dragging: boolean;
  grip: GripHandlers;
  onOptions: () => void;
  onStatus: (status: VisitStatus) => void;
  onMove: (date: string) => void;
  editing: boolean;
  first: boolean;
  last: boolean;
  update: Props["update"];
  onEdit: () => void;
};

function SpotRow(props: RowProps) {
  const { item, day, trip, status, isNext, days, optionsOpen, dragging, grip, onOptions, onStatus, onMove, editing, first, last, update, onEdit } = props;
  const classes = ["row", item.skipped && "skipped", isNext && "next", status === "revisit" && "revisit", dragging && "dragged"];
  const otherDays = days.filter((d) => d.date !== day.date);
  return (
    <div id={spotId(item.id)} className={classes.filter(Boolean).join(" ")}>
      <label className="it-label">
        <input
          type="checkbox"
          checked={status === "visited"}
          disabled={item.skipped}
          onChange={(e) => onStatus(e.target.checked ? "visited" : "unvisited")}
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
          {status === "revisit" && !item.skipped && <em className="revisit-tag">↻ Revisit</em>}
        </div>
      </label>
      {item.mapQuery && (
        <a target="_blank" rel="noopener" aria-label={`Map for ${item.mapQuery}`} href={mapUrl(item.mapQuery, trip.mapSuffix)}>
          Map ↗
        </a>
      )}
      <button
        type="button"
        className="grip"
        aria-label={`Mark or move ${item.title}`}
        aria-expanded={optionsOpen}
        title="Drag onto another day, or tap for options"
        onPointerDown={(e) => grip.onPointerDown(e, item)}
        onPointerMove={grip.onPointerMove}
        onPointerUp={grip.onPointerUp}
        onPointerCancel={grip.onPointerCancel}
        onClick={() => !grip.consumeClick(item.id) && onOptions()}
      >
        ⠿
      </button>
      {optionsOpen && (
        <div className="spot-options" role="group" aria-label={`Options for ${item.title}`}>
          {!item.skipped && (
            <div className="option-line">
              <span>Mark as</span>
              <div className="segmented">
                {(["unvisited", "visited", "revisit"] as const).map((s) => (
                  <button key={s} type="button" aria-pressed={status === s} onClick={() => onStatus(s)}>
                    {VISIT_LABELS[s]}
                  </button>
                ))}
              </div>
            </div>
          )}
          {otherDays.length > 0 && (
            <div className="option-line">
              <span>Move to</span>
              <div className="segmented">
                {otherDays.map((d) => (
                  <button key={d.date} type="button" onClick={() => onMove(d.date)}>
                    {dayLabel(d.date)}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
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
