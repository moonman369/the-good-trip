import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useParams } from "react-router";
import { Hero } from "../components/Hero";
import { ThemeToggle } from "../components/ThemeToggle";
import { api, ApiError } from "../lib/api";
import { useSignedIn } from "../lib/app-state";
import { dateRange, monthYear } from "../lib/dates";
import { directionsUrl } from "../lib/itinerary";
import { readJson, writeJson } from "../lib/storage";
import type { Trip } from "../lib/types";
import { useTripState, type SyncStatus } from "../lib/useTripState";
import { NotFoundPage } from "./NotFoundPage";
import { BackupView } from "./BackupView";
import { ExpensesView } from "./ExpensesView";
import { ItineraryView } from "./ItineraryView";

/** Loads the trip definition: cached copy first, then the network. */
export function TripPage() {
  const { slug = "" } = useParams();
  const cacheKey = `tgt:trip:${slug}`;
  const [trip, setTrip] = useState(() => readJson<Trip>(cacheKey));
  const [status, setStatus] = useState<"loading" | "ok" | "error" | "missing">("loading");

  const load = useCallback(() => {
    setStatus("loading");
    api<{ trip: Trip }>(`/api/trips/${slug}`)
      .then((r) => {
        setTrip(r.trip);
        writeJson(cacheKey, r.trip);
        setStatus("ok");
      })
      .catch((e) => setStatus(e instanceof ApiError && e.status === 404 ? "missing" : "error"));
  }, [slug, cacheKey]);

  useEffect(load, [load]);

  if (status === "missing") return <NotFoundPage />;
  if (!trip) {
    return (
      <div className="panel">
        <p role="status" className={status === "error" ? "error" : ""}>
          {status === "error" ? "Couldn't load this trip. It needs a connection the first time it is opened." : "Loading trip…"}
        </p>
        {status === "error" && (
          <div className="actions">
            <button type="button" onClick={load}>
              Retry
            </button>
            <Link to="/">← All trips</Link>
          </div>
        )}
      </div>
    );
  }
  return <TripView key={trip.slug} trip={trip} />;
}

function ago(iso: string): string {
  const min = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (min < 1) return "just now";
  if (min < 60) return `${min} min ago`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} h ago`;
  return `${Math.floor(min / 1440)} days ago`;
}

function SyncText({ signedIn, dirty, syncedAt, sync }: { signedIn: boolean; dirty: boolean; syncedAt?: string; sync: SyncStatus }) {
  if (!signedIn) {
    return (
      <>
        Saved on this device · <Link to="/login" state={{ from: location.pathname }}>Sign in to sync</Link>.
      </>
    );
  }
  if (sync === "failed") return <>Sync failed. Your data is safe on this device.</>;
  if (dirty) return <>Saved on this device · Sync pending{sync === "offline" || !navigator.onLine ? " (offline)" : ""}.</>;
  return <>Saved on this device{syncedAt ? ` · Synced ${ago(syncedAt)}` : ""}.</>;
}

const VIEWS = [
  { path: "", label: "Itinerary" },
  { path: "expenses", label: "Expenses" },
  { path: "backup", label: "Backup" },
] as const;

function TripView({ trip }: { trip: Trip }) {
  const signedIn = useSignedIn();
  const { state, dirty, syncedAt, storageOk, sync, update } = useTripState(trip, signedIn);
  const view = useLocation().pathname.replace(/\/+$/, "").split("/")[3] ?? "";
  const navRef = useRef<HTMLElement>(null);
  // Bumped after a restore or reset so the other views drop half-finished forms.
  const [resetCount, setResetCount] = useState(0);

  useEffect(() => {
    document.title = `${trip.title} • ${monthYear(trip.startDate)}`;
  }, [trip]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  // The day tabs stick right below the app nav: measure its height instead of hard-coding it.
  useLayoutEffect(() => {
    const nav = navRef.current!;
    const setHeight = () => document.documentElement.style.setProperty("--app-nav-h", `${nav.offsetHeight}px`);
    setHeight();
    const observer = new ResizeObserver(setHeight);
    observer.observe(nav);
    return () => observer.disconnect();
  }, []);

  return (
    <>
      <header>
        <Hero art={trip.heroArt} />
        <ThemeToggle />
        <Link className="all-trips" to="/">
          ← All trips
        </Link>
        <small>{dateRange(trip.startDate, state.returnDate).toUpperCase()}</small>
        <h1>{trip.title}</h1>
        <a href={directionsUrl(trip.homeBase.mapQuery)} target="_blank" rel="noopener">
          {trip.homeBase.label} ↗
        </a>
      </header>
      <nav id="app-nav" aria-label="App sections" ref={navRef}>
        {VIEWS.map((v) => (
          <NavLink key={v.label} to={`/trips/${trip.slug}${v.path ? `/${v.path}` : ""}`} end className="nav-button">
            {v.label}
          </NavLink>
        ))}
      </nav>
      <div hidden={view !== ""}>
        <ItineraryView key={resetCount} trip={trip} state={state} update={update} active={view === ""} />
      </div>
      <div hidden={view !== "expenses"}>
        <ExpensesView key={resetCount} trip={trip} state={state} update={update} />
      </div>
      <div hidden={view !== "backup"}>
        <BackupView trip={trip} state={state} update={update} onReset={() => setResetCount((n) => n + 1)} />
      </div>
      <p id="save" role="status" className={storageOk ? "" : "error"}>
        {storageOk ? (
          <>
            <SyncText signedIn={signedIn} dirty={dirty} syncedAt={syncedAt} sync={sync} /> The itinerary works offline. Map links
            may need data. All times are in {trip.timezoneLabel}.
          </>
        ) : (
          "Browser storage unavailable. Export a JSON backup before closing this page."
        )}
      </p>
    </>
  );
}
