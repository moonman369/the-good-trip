import { createHash, timingSafeEqual } from "node:crypto";
import express, { type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import jwt from "jsonwebtoken";
import type { Db } from "mongodb";
import type { Config } from "./config.js";
import { collections } from "./db.js";
import { errorHandler, HttpError } from "./errors.js";
import { loginBodySchema, OWNER_ID, putStateBodySchema, restoreBodySchema, stateProblems } from "./schemas.js";

/** Timing-safe string compare. Both sides are hashed first so the buffers have the same length. */
function safeEqual(given: string, expected: string): boolean {
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

/** 10 failed attempts per 15 minutes per IP (login and backup restore). */
const attemptLimiter = () =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    skipSuccessfulRequests: true, // only failed attempts count
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: { code: "rate_limited", message: "Too many attempts. Try again later." } },
  });

export function createApp(db: Db, config: Config) {
  const { trips, tripStates } = collections(db);
  const app = express();
  app.set("trust proxy", 1); // nginx sits in front
  app.disable("x-powered-by");
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  // CORS for a frontend on another domain. Auth is a Bearer header (no cookies), so no credentials mode is needed.
  app.use("/api", (req, res, next) => {
    const origin = req.get("origin");
    if (origin && config.corsOrigins.includes(origin)) {
      res.set({
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Headers": "authorization, content-type",
        "Access-Control-Allow-Methods": "GET, PUT, POST",
        "Access-Control-Max-Age": "600",
      });
    }
    res.vary("Origin");
    if (req.method === "OPTIONS") return void res.sendStatus(204);
    next();
  });
  app.use(express.json({ limit: "256kb" }));
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-cache");
    next();
  });

  // ---- public
  app.get("/api/health", async (_req, res) => {
    try {
      await db.command({ ping: 1 });
      res.json({ status: "ok", mongo: "up" });
    } catch {
      res.status(503).json({ status: "degraded", mongo: "down" });
    }
  });

  app.post("/api/auth/login", attemptLimiter(), (req, res) => {
    const { username, password } = loginBodySchema.parse(req.body);
    // Both compares always run (no short-circuit), and every failure gets the same message.
    const ok = Number(safeEqual(username, config.ownerUsername)) & Number(safeEqual(password, config.ownerPassword));
    if (!ok) throw new HttpError(401, "invalid_credentials", "Invalid username or password");
    const token = jwt.sign({ sub: OWNER_ID }, config.jwtSecret, { algorithm: "HS256", expiresIn: "30d" });
    res.json({ token });
  });

  // ---- everything under /api/trips needs a valid Bearer token
  const requireToken: RequestHandler = (req, _res, next) => {
    const token = req.get("authorization")?.match(/^Bearer (.+)$/)?.[1];
    try {
      const payload = token ? jwt.verify(token, config.jwtSecret, { algorithms: ["HS256"] }) : null;
      if (typeof payload === "object" && payload?.sub === OWNER_ID) return next();
    } catch {}
    next(new HttpError(401, "unauthorized", "Sign in required."));
  };
  app.use("/api/trips", requireToken);

  app.get("/api/trips", async (_req, res) => {
    const list = await trips
      .find({ published: true }, { projection: { _id: 0, slug: 1, title: 1, tagline: 1, heroArt: 1, startDate: 1, endDate: 1 } })
      .sort({ startDate: 1 })
      .toArray();
    res.json({ trips: list });
  });

  async function findTrip(slug: string) {
    const trip = await trips.findOne({ slug, published: true }, { projection: { _id: 0 } });
    if (!trip) throw new HttpError(404, "trip_not_found", "Trip not found.");
    return trip;
  }

  app.get("/api/trips/:slug", async (req, res) => {
    res.json({ trip: await findTrip(req.params.slug) });
  });

  app.get("/api/trips/:slug/state", async (req, res) => {
    const doc = await tripStates.findOne({ ownerId: OWNER_ID, tripSlug: req.params.slug });
    if (!doc) throw new HttpError(404, "state_not_found", "No saved state.");
    res.json({ state: doc.state });
  });

  app.put("/api/trips/:slug/state", async (req, res) => {
    const slug = req.params.slug;
    const { state } = putStateBodySchema.parse(req.body);
    const problems = stateProblems(state, await findTrip(slug));
    if (problems.length) throw new HttpError(400, "invalid_state", problems.join("; "));

    // Last write wins, but never let an older copy overwrite a newer one.
    const existing = await tripStates.findOne({ ownerId: OWNER_ID, tripSlug: slug });
    if (existing && existing.updatedAt > state.updatedAt) {
      throw new HttpError(409, "conflict", "The server has newer data.", { state: existing.state });
    }
    await tripStates.updateOne({ ownerId: OWNER_ID, tripSlug: slug }, { $set: { state, updatedAt: state.updatedAt } }, { upsert: true });
    res.json({ state });
  });

  // Restoring a backup overwrites the stored state, but only after the owner password is confirmed.
  app.post("/api/trips/:slug/state/restore", attemptLimiter(), async (req, res) => {
    const slug = req.params.slug as string;
    const { password, state } = restoreBodySchema.parse(req.body);
    if (!safeEqual(password, config.ownerPassword)) throw new HttpError(403, "wrong_password", "Wrong password.");
    const problems = stateProblems(state, await findTrip(slug));
    if (problems.length) throw new HttpError(400, "invalid_state", problems.join("; "));

    // A fresh updatedAt makes the restored copy the newest one, so other devices pick it up.
    const saved = { ...state, updatedAt: new Date().toISOString() };
    await tripStates.updateOne({ ownerId: OWNER_ID, tripSlug: slug }, { $set: { state: saved, updatedAt: saved.updatedAt } }, { upsert: true });
    res.json({ state: saved });
  });

  app.use("/api", (_req, _res, next) => next(new HttpError(404, "not_found", "Not found.")));
  app.use(errorHandler);
  return app;
}
