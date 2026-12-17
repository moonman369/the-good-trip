import { useEffect, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router";
import { ThemeToggle } from "../components/ThemeToggle";
import { ApiError } from "../lib/api";
import { login } from "../lib/app-state";

export function LoginPage() {
  const navigate = useNavigate();
  const from = (useLocation().state as { from?: string } | null)?.from ?? "/";
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = "Sign in • The Good Trip";
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage("");
    try {
      await login(password);
      navigate(from, { replace: true });
    } catch (e) {
      if (!(e instanceof ApiError)) setMessage("You're offline. Signing in needs a connection.");
      else if (e.status === 401) setMessage("Wrong password.");
      else if (e.status === 429) setMessage("Too many attempts. Try again later.");
      else setMessage("Couldn't sign in right now.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header>
        <ThemeToggle />
        <Link to="/">← All trips</Link>
        <h1>Sign in</h1>
      </header>
      <form className="panel" onSubmit={submit}>
        <p>Signing in syncs your trips between devices. Everything works without it; your data stays on this device.</p>
        <label className="field" htmlFor="password">
          Password
          <input
            id="password"
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        <div className="actions">
          <button className="primary" type="submit" disabled={busy}>
            Sign in
          </button>
        </div>
        <p role="status" className={message ? "status error" : "status"}>
          {message}
        </p>
      </form>
    </>
  );
}
