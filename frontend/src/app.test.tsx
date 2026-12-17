// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import seed from "../../backend/seed/kashi-yatra.json";
import { makeBackup } from "./lib/backup";
import { defaultState } from "./lib/state";
import type { Trip } from "./lib/types";
import { BackupView } from "./pages/BackupView";
import { AppRoutes } from "./routes";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const trip = seed as unknown as Trip;

let container: HTMLDivElement;
let root: Root;

async function render(ui: React.ReactNode) {
  await act(async () => root.render(ui));
}

async function waitFor(check: () => boolean) {
  for (let i = 0; i < 50 && !check(); i++) await act(() => new Promise((r) => setTimeout(r, 10)));
  expect(check()).toBe(true);
}

const $ = <T extends Element = HTMLElement>(selector: string) => container.querySelector<T>(selector)!;
const text = () => container.textContent ?? "";

/** Sets a React-controlled input value the way a user would. */
function type(input: HTMLInputElement, value: string) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

beforeEach(() => {
  localStorage.clear();
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("route guard", () => {
  it("sends /trips and trip pages to /login when there is no token", async () => {
    for (const path of ["/trips", "/trips/kashi-yatra", "/trips/kashi-yatra/expenses"]) {
      await render(
        <MemoryRouter key={path} initialEntries={[path]}>
          <AppRoutes />
        </MemoryRouter>,
      );
      expect($("h1").textContent, path).toBe("Sign in");
      expect($("#username")).toBeTruthy();
    }
  });

  it("lets /trips through with a token, without calling the server first", async () => {
    localStorage.setItem("tgt:token", "any-token");
    localStorage.setItem("tgt:trips", JSON.stringify([{ slug: "kashi-yatra", title: "Kashi Yatra", heroArt: "kashi", startDate: "2026-12-18", endDate: "2026-12-22" }]));
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    await render(
      <MemoryRouter initialEntries={["/trips"]}>
        <AppRoutes />
      </MemoryRouter>,
    );
    expect($("h1").textContent).toBe("My trips");
    await waitFor(() => text().includes("You're offline. Showing trips saved on this device."));
    expect(localStorage.getItem("tgt:token")).toBe("any-token"); // offline is not a sign-out
  });
});

describe("backup restore", () => {
  const local = { ...defaultState(trip), notes: "local notes", updatedAt: "2026-12-19T10:00:00.000Z" };
  const backup = makeBackup(trip, { ...defaultState(trip), notes: "from backup" }, "light");

  async function startRestore(fetchMock: ReturnType<typeof vi.fn>) {
    localStorage.setItem("tgt:token", "t");
    localStorage.setItem("tgt:state:kashi-yatra", JSON.stringify({ state: local, dirty: false }));
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const adopt = vi.fn(() => true);
    await render(<BackupView trip={trip} state={local} adopt={adopt} onReset={() => {}} />);

    const input = $<HTMLInputElement>("#backup-file");
    Object.defineProperty(input, "files", { configurable: true, value: [new File([JSON.stringify(backup)], "b.json")] });
    await act(async () => input.dispatchEvent(new Event("change", { bubbles: true })));
    await act(async () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Restore backup")!.click());
    await waitFor(() => !!container.querySelector("#restore-password"));
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("Restore this backup?"));

    await act(async () => type($("#restore-password"), "the-password"));
    await act(async () => $<HTMLFormElement>("form[role=dialog]").requestSubmit());
    return { adopt };
  }

  const reply = (status: number, body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

  it("leaves local data alone when the password is wrong", async () => {
    const fetchMock = reply(403, { error: { code: "wrong_password" } });
    const { adopt } = await startRestore(fetchMock);
    await waitFor(() => text().includes("Wrong password. Nothing was changed."));
    expect(adopt).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem("tgt:state:kashi-yatra")!).state.notes).toBe("local notes");
    expect(document.documentElement.dataset.theme).not.toBe("light");
    // The password and the validated state went to the server, with the token.
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/trips/kashi-yatra/state/restore");
    expect(init.headers.authorization).toBe("Bearer t");
    expect(JSON.parse(init.body)).toMatchObject({ password: "the-password", state: { notes: "from backup" } });
  });

  it("changes nothing when offline", async () => {
    const { adopt } = await startRestore(vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await waitFor(() => text().includes("Connect to the internet to restore a backup."));
    expect(adopt).not.toHaveBeenCalled();
  });

  it("replaces local data only after the server saved it", async () => {
    const saved = { ...backup.state, updatedAt: "2026-12-20T08:00:00.000Z" };
    const { adopt } = await startRestore(reply(200, { state: saved }));
    await waitFor(() => text().includes("Backup restored and saved to the database."));
    expect(adopt).toHaveBeenCalledWith(saved);
    expect(document.documentElement.dataset.theme).toBe("light");
  });
});

describe("reset itinerary", () => {
  // The user's copy differs from the trip: the first spot was renamed.
  const edited = { ...defaultState(trip), notes: "keep me", updatedAt: "2026-12-19T10:00:00.000Z" };
  edited.days[0]!.items[0]!.title = "Renamed spot";

  const resetButton = () => [...container.querySelectorAll("button")].find((b) => b.textContent === "Reset itinerary to original")!;
  const reply = (status: number, body: unknown) => vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }));

  async function startReset(fetchMock: ReturnType<typeof vi.fn>, confirmed = true) {
    localStorage.setItem("tgt:token", "t");
    vi.stubGlobal("fetch", fetchMock);
    vi.spyOn(window, "confirm").mockReturnValue(confirmed);
    const adopt = vi.fn(() => true);
    const onReset = vi.fn();
    await render(<BackupView trip={trip} state={edited} adopt={adopt} onReset={onReset} />);
    await act(async () => resetButton().click());
    return { adopt, onReset };
  }

  async function submitPassword(password: string) {
    await waitFor(() => !!container.querySelector("#restore-password"));
    await act(async () => type($("#restore-password"), password));
    await act(async () => $<HTMLFormElement>("form[role=dialog]").requestSubmit());
  }

  it("does nothing, and asks for no password, when the confirm is cancelled", async () => {
    const fetchMock = vi.fn();
    const { adopt } = await startReset(fetchMock, false);
    expect(window.confirm).toHaveBeenCalledWith(expect.stringContaining("Reset the itinerary to the original plan?"));
    expect(container.querySelector("#restore-password")).toBeNull();
    expect(text()).toContain("Reset cancelled. Your itinerary is unchanged.");
    expect(fetchMock).not.toHaveBeenCalled();
    expect(adopt).not.toHaveBeenCalled();
  });

  it("sends the reset state with the password to the restore endpoint, and changes nothing on a wrong password", async () => {
    const fetchMock = reply(403, { error: { code: "wrong_password" } });
    const { adopt, onReset } = await startReset(fetchMock);
    await submitPassword("nope");
    await waitFor(() => text().includes("Wrong password. Nothing was changed."));
    expect(adopt).not.toHaveBeenCalled();
    expect(onReset).not.toHaveBeenCalled();
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/trips/kashi-yatra/state/restore");
    const body = JSON.parse(init.body);
    expect(body.password).toBe("nope");
    expect(body.state.days).toEqual(trip.days); // the original plan
    expect(body.state.notes).toBe("keep me"); // everything else kept
  });

  it("changes nothing when offline", async () => {
    const { adopt } = await startReset(vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    await submitPassword("pw");
    await waitFor(() => text().includes("Connect to the internet to reset the itinerary."));
    expect(adopt).not.toHaveBeenCalled();
  });

  it("adopts the server's copy only after the password is accepted", async () => {
    const saved = { ...edited, days: trip.days, updatedAt: "2026-12-20T08:00:00.000Z" };
    const { adopt, onReset } = await startReset(reply(200, { state: saved }));
    await submitPassword("right");
    await waitFor(() => text().includes("Itinerary reset to the original plan and saved to the database."));
    expect(adopt).toHaveBeenCalledWith(saved);
    expect(onReset).toHaveBeenCalled();
  });
});
