// API tests against a real MongoDB: the dev compose Mongo by default (docker compose -f docker-compose.dev.yml up -d),
// or TEST_MONGO_URL. Each run uses its own throwaway database. Never points at MONGO_URL.
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { MongoClient, type Db } from "mongodb";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../src/app.js";
import type { Config } from "../src/config.js";
import { collections } from "../src/db.js";
import { seedTrips } from "../src/seed.js";
import type { TripState } from "../src/schemas.js";

const config: Config = {
  mongoUrl: "",
  mongoDb: "",
  port: 0,
  ownerUsername: "owner",
  ownerPassword: "correct horse",
  jwtSecret: "test-secret-test-secret-test-secret-1234",
  seedOnStart: false,
  corsOrigins: ["https://trips.example.com"],
};

let client: MongoClient;
let db: Db;
let server: Server;
let base = "";

/** A fresh app (and fresh rate limiters) for each test. */
async function start() {
  server?.close();
  server = createApp(db, config).listen(0);
  await new Promise((r) => server.once("listening", r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/api`;
}

const call = (method: string, path: string, body?: unknown, token?: string) =>
  fetch(base + path, {
    method,
    headers: { ...(body ? { "content-type": "application/json" } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });

async function login() {
  const res = await call("POST", "/auth/login", { username: "owner", password: "correct horse" });
  return ((await res.json()) as { token: string }).token;
}

async function stateFor(notes: string, updatedAt: string): Promise<TripState> {
  const trip = await collections(db).trips.findOne({ slug: "kashi-yatra" });
  return { returnDate: "2026-12-21", selectedDate: "2026-12-19", done: {}, notes, expenses: [], days: trip!.days, updatedAt };
}

beforeAll(async () => {
  client = new MongoClient(process.env.TEST_MONGO_URL ?? "mongodb://127.0.0.1:27017", { serverSelectionTimeoutMS: 5000 });
  await client.connect();
  db = client.db(`tgt_test_${process.pid}_${Date.now()}`);
  await seedTrips(db);
});

afterAll(async () => {
  server?.close();
  await db?.dropDatabase();
  await client?.close();
});

beforeEach(start);

describe("auth", () => {
  it("returns a token for the right username and password", async () => {
    const res = await call("POST", "/auth/login", { username: "owner", password: "correct horse" });
    expect(res.status).toBe(200);
    const { token } = (await res.json()) as { token: string };
    expect(token.split(".")).toHaveLength(3);
    expect((await call("GET", "/trips", undefined, token)).status).toBe(200);
  });

  it("gives the same message for a wrong username or a wrong password", async () => {
    for (const body of [{ username: "owner", password: "nope" }, { username: "nobody", password: "correct horse" }]) {
      const res = await call("POST", "/auth/login", body);
      expect(res.status).toBe(401);
      expect(await res.json()).toEqual({ error: { code: "invalid_credentials", message: "Invalid username or password" } });
    }
  });

  it("rate-limits login to 10 attempts", async () => {
    const codes: number[] = [];
    for (let i = 0; i < 11; i++) codes.push((await call("POST", "/auth/login", { username: "x", password: "y" })).status);
    expect(codes.slice(0, 10).every((c) => c === 401)).toBe(true);
    expect(codes[10]).toBe(429);
  });

  it("keeps only health and login public", async () => {
    expect((await call("GET", "/health")).status).toBe(200);
    const state = await stateFor("", new Date().toISOString());
    const routes: [string, string, unknown?][] = [
      ["GET", "/trips"],
      ["GET", "/trips/kashi-yatra"],
      ["GET", "/trips/kashi-yatra/state"],
      ["PUT", "/trips/kashi-yatra/state", { state }],
      ["POST", "/trips/kashi-yatra/state/restore", { password: "correct horse", state }],
    ];
    for (const [method, path, body] of routes) {
      expect((await call(method, path, body)).status, `${method} ${path}`).toBe(401);
      expect((await call(method, path, body, "not-a-token")).status, `${method} ${path} bad token`).toBe(401);
    }
  });
});

describe("cors", () => {
  it("allows only the configured frontend origin", async () => {
    const pre = await fetch(base + "/trips", { method: "OPTIONS", headers: { origin: "https://trips.example.com" } });
    expect(pre.status).toBe(204);
    expect(pre.headers.get("access-control-allow-origin")).toBe("https://trips.example.com");
    expect(pre.headers.get("access-control-allow-headers")).toContain("authorization");
    const other = await fetch(base + "/health", { headers: { origin: "https://evil.example" } });
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("state", () => {
  it("saves with PUT, reads with GET and refuses an older copy", async () => {
    const token = await login();
    expect((await call("PUT", "/trips/kashi-yatra/state", { state: await stateFor("v1", "2026-12-19T10:00:00.000Z") }, token)).status).toBe(200);
    const older = await call("PUT", "/trips/kashi-yatra/state", { state: await stateFor("old", "2026-12-19T09:00:00.000Z") }, token);
    expect(older.status).toBe(409);
    const got = (await (await call("GET", "/trips/kashi-yatra/state", undefined, token)).json()) as { state: TripState };
    expect(got.state.notes).toBe("v1");
  });

  it("accepts a spot marked revisit and rejects a malformed one", async () => {
    const token = await login();
    // One second newer than whatever an earlier test stored, so the save isn't refused as older.
    const { state: current } = (await (await call("GET", "/trips/kashi-yatra/state", undefined, token)).json()) as { state: TripState };
    const stored = current.updatedAt;
    const newer = (ms: number) => new Date(Date.parse(stored) + ms).toISOString();
    const state = await stateFor("revisit", newer(1000));
    state.days[0]!.items[0]!.revisit = true;
    expect((await call("PUT", "/trips/kashi-yatra/state", { state }, token)).status).toBe(200);
    const bad = await stateFor("bad", newer(2000));
    (bad.days[0]!.items[0] as Record<string, unknown>).revisit = "yes";
    expect((await call("PUT", "/trips/kashi-yatra/state", { state: bad }, token)).status).toBe(400);
  });

  it("restore with a wrong password returns 403 and changes nothing", async () => {
    const token = await login();
    await call("PUT", "/trips/kashi-yatra/state", { state: await stateFor("before", "2026-12-20T10:00:00.000Z") }, token);
    const before = await collections(db).tripStates.findOne({ tripSlug: "kashi-yatra" });
    const res = await call("POST", "/trips/kashi-yatra/state/restore", { password: "wrong", state: await stateFor("restored", "2026-01-01T00:00:00.000Z") }, token);
    expect(res.status).toBe(403);
    expect(await collections(db).tripStates.findOne({ tripSlug: "kashi-yatra" })).toEqual(before);
  });

  it("restore with the right password overwrites the stored state, even from an older backup", async () => {
    const token = await login();
    const earlier = new Date(Date.now() - 60_000).toISOString();
    await call("PUT", "/trips/kashi-yatra/state", { state: await stateFor("before", earlier) }, token);
    const backup = { ...(await stateFor("restored", "2026-01-01T00:00:00.000Z")), done: { "2026-12-19:lunch-rest": true } };
    const res = await call("POST", "/trips/kashi-yatra/state/restore", { password: "correct horse", state: backup }, token);
    expect(res.status).toBe(200);
    const doc = await collections(db).tripStates.findOne({ tripSlug: "kashi-yatra" });
    expect(doc!.state).toMatchObject({ notes: "restored", done: { "2026-12-19:lunch-rest": true } });
    expect(doc!.updatedAt > earlier).toBe(true);
    expect(((await res.json()) as { state: TripState }).state).toEqual(doc!.state);
  });

  it("restore validates the state strictly", async () => {
    const token = await login();
    const bad = { ...(await stateFor("x", new Date().toISOString())), selectedDate: "2026-12-22" };
    expect((await call("POST", "/trips/kashi-yatra/state/restore", { password: "correct horse", state: bad }, token)).status).toBe(400);
  });
});
