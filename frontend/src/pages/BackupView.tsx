import { useRef, useState, type FormEvent } from "react";
import { api, ApiError } from "../lib/api";
import { backupFileName, makeBackup, parseBackup } from "../lib/backup";
import { resetItinerary } from "../lib/itinerary";
import { money, total } from "../lib/money";
import { setTheme, useTheme } from "../lib/theme";
import type { Trip, TripState } from "../lib/types";

type Props = {
  trip: Trip;
  state: TripState;
  update: (change: (s: TripState) => TripState) => boolean;
  /** Replaces local state with a copy the server already saved. */
  adopt: (state: TripState) => boolean;
  /** Tells the other views to drop half-finished forms. */
  onReset: () => void;
};

export function BackupView({ trip, state, update, adopt, onReset }: Props) {
  const theme = useTheme();
  const fileRef = useRef<HTMLInputElement>(null);
  const [hasFile, setHasFile] = useState(false);
  const [busy, setBusy] = useState(false);
  /** A validated, confirmed backup waiting for the password. */
  const [pending, setPending] = useState<ReturnType<typeof parseBackup> | null>(null);
  const [password, setPassword] = useState("");
  const [status, setStatus] = useState({ text: "", error: false });
  const note = (text: string, error = false) => setStatus({ text, error });

  function exportBackup() {
    const now = new Date();
    const blob = new Blob([JSON.stringify(makeBackup(trip, state, theme, now), null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = backupFileName(trip, now);
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    note("Backup generated. Keep the downloaded JSON file safe.");
  }

  // Step 1: validate the file strictly and confirm the counts. Then ask for the password (step 2).
  async function chooseRestore() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const parsed = parseBackup(JSON.parse(await file.text()), trip);
      const done = Object.values(parsed.state.done).filter(Boolean).length;
      const summary = `${done} completed activities, ${parsed.state.expenses.length} expenses (${money(total(parsed.state.expenses))}).`;
      if (!window.confirm(`Restore this backup?\n${summary}\nThis replaces the current itinerary, checklist, notes, theme, return date and expenses.`)) {
        note("Restore cancelled. Your current data is unchanged.");
        return;
      }
      note("");
      setPending(parsed);
    } catch (error) {
      note(`Could not restore. ${(error as Error).message || "Invalid backup."} Your current data is unchanged.`, true);
    } finally {
      setBusy(false);
    }
  }

  // Step 2: the server checks the password and overwrites the database. Local data changes only after it says OK.
  async function confirmRestore(event: FormEvent) {
    event.preventDefault();
    if (!pending) return;
    setBusy(true);
    try {
      const { state: saved } = await api<{ state: TripState }>(`/api/trips/${trip.slug}/state/restore`, {
        method: "POST",
        body: { password, state: pending.state },
      });
      const storedLocally = adopt(saved);
      if (pending.theme) setTheme(pending.theme);
      onReset();
      fileRef.current!.value = "";
      setHasFile(false);
      setPending(null);
      note(
        storedLocally
          ? "Backup restored and saved to the database."
          : "Backup restored and saved to the database. This browser couldn't store it; reload to load it from the database.",
        !storedLocally,
      );
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) note("Wrong password. Nothing was changed.", true);
      else if (e instanceof ApiError && e.status === 429) note("Too many attempts. Try again later. Nothing was changed.", true);
      else note("Connect to the internet to restore a backup.", true);
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  function cancelRestore() {
    setPending(null);
    setPassword("");
    note("Restore cancelled. Your current data is unchanged.");
  }

  function reset() {
    if (!window.confirm("Reset the itinerary to the original plan?\nYour changes to spots and day details will be lost. Checkmarks, notes and expenses stay.")) return;
    const saved = update((s) => resetItinerary(s, trip));
    onReset();
    note(saved ? "Itinerary reset to the original plan." : "Reset in memory. Export a backup to keep it.", !saved);
  }

  return (
    <div className="panel">
      <h2>Backup &amp; restore</h2>
      <p>Keep a copy of your progress before switching devices, updating this app, or clearing browser data.</p>
      <div className="backup-card">
        <h3>Export current state</h3>
        <p>
          Downloads a JSON file containing your itinerary, checkmarks, selected day, return date, theme, notes and expenses. Keep the
          file somewhere safe.
        </p>
        <button type="button" className="primary" onClick={exportBackup}>
          ↓ Download JSON backup
        </button>
      </div>
      <div className="backup-card">
        <h3>Restore from JSON</h3>
        <p>
          Choose a previously exported file. After the confirmation you'll be asked for your password, and the backup replaces the saved
          data in the database and on this device. Needs an internet connection.
        </p>
        <label className="field" htmlFor="backup-file">
          Select backup file
          <input
            ref={fileRef}
            type="file"
            id="backup-file"
            accept=".json,application/json"
            onChange={(e) => {
              setHasFile(!!e.target.files?.length);
              setPending(null);
              note("");
            }}
          />
        </label>
        <button type="button" disabled={!hasFile || busy || !!pending} onClick={chooseRestore}>
          Restore backup
        </button>
        {pending && (
          <form className="inline-form" role="dialog" aria-label="Confirm restore with your password" onSubmit={confirmRestore}>
            <label className="field" htmlFor="restore-password">
              Password
              <input
                id="restore-password"
                type="password"
                autoComplete="current-password"
                required
                autoFocus
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </label>
            <div className="actions">
              <button className="primary" type="submit" disabled={busy}>
                Restore and save
              </button>
              <button type="button" onClick={cancelRestore}>
                Cancel
              </button>
            </div>
          </form>
        )}
      </div>
      <div className="backup-card">
        <h3>Reset itinerary</h3>
        <p>Puts the original plan back: undoes added, edited, deleted, moved and skipped spots and day details.</p>
        <button type="button" onClick={reset}>
          Reset itinerary to original
        </button>
      </div>
      <p id="backup-status" role="status" className={status.error ? "error" : ""}>
        {status.text}
      </p>
    </div>
  );
}
