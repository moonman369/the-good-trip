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
  /** Replaces local state with a copy the server already saved. */
  adopt: (state: TripState) => boolean;
  /** Tells the other views to drop half-finished forms. */
  onReset: () => void;
};

/** What the password form will save once the server accepts the password. */
type Pending = { kind: "restore"; backup: ReturnType<typeof parseBackup> } | { kind: "reset" };

const MESSAGES = {
  restore: { done: "Backup restored and saved to the database.", offline: "Connect to the internet to restore a backup.", cancelled: "Restore cancelled. Your current data is unchanged." },
  reset: { done: "Itinerary reset to the original plan and saved to the database.", offline: "Connect to the internet to reset the itinerary.", cancelled: "Reset cancelled. Your itinerary is unchanged." },
};

export function BackupView({ trip, state, adopt, onReset }: Props) {
  const theme = useTheme();
  const fileRef = useRef<HTMLInputElement>(null);
  const [hasFile, setHasFile] = useState(false);
  const [busy, setBusy] = useState(false);
  /** A confirmed restore (validated backup) or reset, waiting for the password. */
  const [pending, setPending] = useState<Pending | null>(null);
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
      setPending({ kind: "restore", backup: parsed });
    } catch (error) {
      note(`Could not restore. ${(error as Error).message || "Invalid backup."} Your current data is unchanged.`, true);
    } finally {
      setBusy(false);
    }
  }

  // Step 2 (restore and reset): the server checks the password and overwrites the database.
  // Local data changes only after it says OK.
  async function confirmWithPassword(event: FormEvent) {
    event.preventDefault();
    if (!pending) return;
    const msg = MESSAGES[pending.kind];
    setBusy(true);
    try {
      const next = pending.kind === "restore" ? pending.backup.state : resetItinerary(state, trip);
      const { state: saved } = await api<{ state: TripState }>(`/api/trips/${trip.slug}/state/restore`, {
        method: "POST",
        body: { password, state: next },
      });
      const storedLocally = adopt(saved);
      if (pending.kind === "restore") {
        if (pending.backup.theme) setTheme(pending.backup.theme);
        fileRef.current!.value = "";
        setHasFile(false);
      }
      onReset();
      setPending(null);
      note(storedLocally ? msg.done : `${msg.done} This browser couldn't store it; reload to load it from the database.`, !storedLocally);
    } catch (e) {
      if (e instanceof ApiError && e.status === 403) note("Wrong password. Nothing was changed.", true);
      else if (e instanceof ApiError && e.status === 429) note("Too many attempts. Try again later. Nothing was changed.", true);
      else note(msg.offline, true);
    } finally {
      setPassword("");
      setBusy(false);
    }
  }

  function cancelPassword() {
    if (pending) note(MESSAGES[pending.kind].cancelled);
    setPending(null);
    setPassword("");
  }

  // Step 1 of a reset: confirm. Step 2 is the same password check as a restore.
  function reset() {
    if (!window.confirm("Reset the itinerary to the original plan?\nYour changes to spots and day details will be lost. Checkmarks, notes and expenses stay.")) {
      note(MESSAGES.reset.cancelled);
      return;
    }
    note("");
    setPending({ kind: "reset" });
  }

  const passwordForm = (
    <form
      className="inline-form"
      role="dialog"
      aria-label={pending?.kind === "reset" ? "Confirm reset with your password" : "Confirm restore with your password"}
      onSubmit={confirmWithPassword}
    >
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
          {pending?.kind === "reset" ? "Reset and save" : "Restore and save"}
        </button>
        <button type="button" onClick={cancelPassword}>
          Cancel
        </button>
      </div>
    </form>
  );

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
              if (pending?.kind === "restore") {
                setPending(null);
                note("");
              }
            }}
          />
        </label>
        <button type="button" disabled={!hasFile || busy || !!pending} onClick={chooseRestore}>
          Restore backup
        </button>
        {pending?.kind === "restore" && passwordForm}
      </div>
      <div className="backup-card">
        <h3>Reset itinerary</h3>
        <p>
          Puts the original plan back: undoes added, edited, deleted, moved and skipped spots and day details. Asks for your password
          and saves to the database, so it needs an internet connection.
        </p>
        <button type="button" disabled={busy || !!pending} onClick={reset}>
          Reset itinerary to original
        </button>
        {pending?.kind === "reset" && passwordForm}
      </div>
      <p id="backup-status" role="status" className={status.error ? "error" : ""}>
        {status.text}
      </p>
    </div>
  );
}
