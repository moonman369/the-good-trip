import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Hero } from "../components/Hero";
import { ThemeToggle } from "../components/ThemeToggle";
import { api, clearToken } from "../lib/api";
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

/** My trips: the list from the API, cached on the device for offline use. */
export function TripsPage() {
  const navigate = useNavigate();
  const [trips, setTrips] = useState(() => readJson<TripSummary[]>("tgt:trips"));
  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");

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
    document.title = "My trips • The Good Trip";
    load();
  }, [load]);

  function signOut() {
    clearToken();
    navigate("/", { replace: true });
  }

  return (
    <>
      <header>
        <ThemeToggle />
        <small>THE GOOD TRIP</small>
        <h1>My trips</h1>
        <button type="button" className="header-link" onClick={signOut}>
          Sign out
        </button>
      </header>
      <div className="panel">
        {status === "loading" && !trips && <p role="status">Loading trips…</p>}
        {status === "error" && (
          <div className="home-error" role="status">
            <p className={trips ? "" : "error"}>{trips ? "You're offline. Showing trips saved on this device." : "Couldn't load your trips."}</p>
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
