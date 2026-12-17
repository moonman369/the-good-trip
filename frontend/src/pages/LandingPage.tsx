import { useEffect } from "react";
import { Link } from "react-router";
import { Hero } from "../components/Hero";
import { ThemeToggle } from "../components/ThemeToggle";
import { getToken } from "../lib/api";

export function LandingPage() {
  useEffect(() => {
    document.title = "The Good Trip";
  }, []);
  const signedIn = !!getToken();

  return (
    <>
      <header className="landing">
        <Hero art="kashi" />
        <ThemeToggle />
        <small>PERSONAL TRIP PLANNER</small>
        <h1>The Good Trip</h1>
        <p className="tagline">Your trip plan in your pocket, even where there's no signal.</p>
      </header>
      <div className="panel">
        <ul className="features">
          <li>
            <b>Plan day by day</b>
            <em>Spots, times and map links for every day, with a checklist as you go.</em>
          </li>
          <li>
            <b>Track expenses</b>
            <em>Log what you spend in rupees and see totals by day and category.</em>
          </li>
          <li>
            <b>Works offline</b>
            <em>Once a trip has opened, it keeps working on the bus and in the temple queue.</em>
          </li>
        </ul>
        <Link className="button primary" to={signedIn ? "/trips" : "/login"}>
          {signedIn ? "My trips" : "Sign in"}
        </Link>
      </div>
    </>
  );
}
