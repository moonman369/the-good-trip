import { useRef, useState } from "react";
import { setTheme, useTheme } from "../lib/app-state";
import { backupFileName, makeBackup, parseBackup } from "../lib/backup";
import { resetItinerary } from "../lib/itinerary";
import { money, total } from "../lib/money";
import type { Trip, TripState } from "../lib/types";

type Props = {
  trip: Trip;
  state: TripState;
  update: (change: (s: TripState) => TripState) => boolean;
  /** Tells the other views to drop half-finished forms. */
  onReset: () => void;
};

export function BackupView({ trip, state, update, onReset }: Props) {
  const theme = useTheme();
  const fileRef = useRef<HTMLInputElement>(null);
  const [hasFile, setHasFile] = useState(false);
  const [busy, setBusy] = useState(false);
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

  async function restore() {
    const file = fileRef.current?.files?.[0];
    if (!file) return;
    setBusy(true);
    try {
      const { state: restored, theme: restoredTheme } = parseBackup(JSON.parse(await file.text()), trip);
      const done = Object.values(restored.done).filter(Boolean).length;
      const summary = `${done} completed activities, ${restored.expenses.length} expenses (${money(total(restored.expenses))}).`;
      if (!window.confirm(`Restore this backup?\n${summary}\nThis replaces the current itinerary, checklist, notes, theme, return date and expenses.`)) {
        note("Restore cancelled. Your current data is unchanged.");
        return;
      }
      const saved = update(() => restored); // counts as a local change, so it syncs
      if (restoredTheme) setTheme(restoredTheme);
      onReset();
      fileRef.current!.value = "";
      setHasFile(false);
      note(
        saved ? "Backup restored. Your itinerary and expenses are ready." : "Backup restored in memory. Storage is unavailable, so keep your JSON backup.",
        !saved,
      );
    } catch (error) {
      note(`Could not restore. ${(error as Error).message || "Invalid backup."} Your current data is unchanged.`, true);
    } finally {
      setBusy(false);
    }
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
        <p>Choose a previously exported file. Review the confirmation before replacing your current saved state.</p>
        <label className="field" htmlFor="backup-file">
          Select backup file
          <input
            ref={fileRef}
            type="file"
            id="backup-file"
            accept=".json,application/json"
            onChange={(e) => {
              setHasFile(!!e.target.files?.length);
              note("");
            }}
          />
        </label>
        <button type="button" disabled={!hasFile || busy} onClick={restore}>
          Restore backup
        </button>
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
