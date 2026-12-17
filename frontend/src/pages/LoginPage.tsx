import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate } from "react-router";
import { ThemeToggle } from "../components/ThemeToggle";
import { api, ApiError, setToken } from "../lib/api";

export function LoginPage() {
  const navigate = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    document.title = "Sign in • The Good Trip";
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const { token } = await api<{ token: string }>("/api/auth/login", { method: "POST", body: { username, password } });
      setToken(token);
      navigate("/trips", { replace: true });
    } catch (e) {
      if (!(e instanceof ApiError)) setError("You're offline. Signing in needs a connection.");
      else if (e.status === 429) setError("Too many attempts. Try again later.");
      else setError("Invalid username or password");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <header>
        <ThemeToggle />
        <Link className="all-trips" to="/">
          ← Home
        </Link>
        <h1>Sign in</h1>
      </header>
      <form className="panel" onSubmit={submit}>
        <p>Your trips, checklists and expenses are saved to your account and work offline once opened.</p>
        <label className="field" htmlFor="username">
          Username
          <input id="username" autoComplete="username" required value={username} onChange={(e) => setUsername(e.target.value)} />
        </label>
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
        <p role="status" className="status error">
          {error}
        </p>
      </form>
    </>
  );
}
