import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router";
import { Hero } from "../components/Hero";
import { ThemeToggle } from "../components/ThemeToggle";
import { api } from "../lib/api";
import { logout, useSignedIn } from "../lib/app-state";
import { dateRange, daysBetween, todayLocal } from "../lib/dates";
import { readJson, writeJson } from "../lib/storage";
import type { TripSummary } from "../lib/types";

function tripStatus(trip: TripSummary, today = todayLocal()): string {
  if (today < trip.startDate) {
    const n = daysBetween(today, trip.startDate);
    return `Upcoming in ${n} ${n === 1 ? "day" : "days"}`;
  }
  return today <= trip.endDate ? "Ongoing" : "Past";
}

export function HomePage() {
  const signedIn = useSignedIn();
  const [trips, setTrips] = useState(() => readJson<TripSummary[]>("tgt:trips"));
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");
  const [signOutError, setSignOutError] = useState("");

  const load = useCallback(() => {
    setStatus("loading");
    api<{ trips: TripSummary[] }>("/api/trips")
      .then((r) => {
        setTrips(r.trips);
        writeJson("tgt:trips", r.trips);
        setStatus("ok");
      })
      .catch(() => setStatus("error"));
  }, []);

  useEffect(() => {
    document.title = "The Good Trip";
    load();
  }, [load]);

  const signOut = () => {
    setSignOutError("");
    logout().catch(() => setSignOutError("Couldn't sign out. Check your connection."));
  };

  return (
    <>
      <header>
        <ThemeToggle />
        <small>PERSONAL TRIP PLANNER</small>
        <h1>The Good Trip</h1>
        <p className="tagline">Day plans, checklists and expenses that keep working without signal.</p>
        {signedIn ? (
          <button type="button" className="header-link" onClick={signOut}>
            Sign out
          </button>
        ) : (
          <Link to="/login">Sign in</Link>
        )}
      </header>
      <div className="panel">
        <h2>Your trips</h2>
        {signOutError && (
          <p role="status" className="error">
            {signOutError}
          </p>
        )}
        {status === "loading" && !trips && <p role="status">Loading trips…</p>}
        {status === "error" && (
          <div className="home-error" role="status">
            <p className={trips ? "" : "error"}>
              {trips ? "You're offline. Showing trips saved on this device." : "Couldn't load your trips."}
            </p>
            <button type="button" onClick={load}>
              Retry
            </button>
          </div>
        )}
        {trips?.length === 0 && <p>No trips yet.</p>}
        <ul className="trip-list">
          {trips?.map((t) => (
            <li key={t.slug}>
              <Link className="trip-card" to={`/trips/${t.slug}`}>
                <span className="trip-thumb">
                  <Hero art={t.heroArt} />
                </span>
                <span className="trip-info">
                  <b>{t.title}</b>
                  {t.tagline && <em>{t.tagline}</em>}
                  <span className="trip-dates">{dateRange(t.startDate, t.endDate)}</span>
                  <span className="chip">{tripStatus(t)}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </>
  );
}
