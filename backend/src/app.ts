import { createHash, timingSafeEqual } from "node:crypto";
import cookieParser from "cookie-parser";
import express, { type Request, type RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import type { Db } from "mongodb";
import type { Config } from "./config.js";
import { collections } from "./db.js";
import { errorHandler, HttpError } from "./errors.js";
import { loginBodySchema, OWNER_ID, putStateBodySchema, stateProblems } from "./schemas.js";

const SESSION_COOKIE = "tgt_session";
const SESSION_MS = 30 * 24 * 60 * 60 * 1000;

function passwordMatches(given: string, expected: string): boolean {
  // Hash first so both buffers have the same length for timingSafeEqual.
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(expected).digest();
  return expected.length > 0 && timingSafeEqual(a, b);
}

/** The cookie value is `owner.<expiresAtMs>`, signed by cookie-parser with SESSION_SECRET. */
function isSignedIn(req: Request): boolean {
  const value: unknown = req.signedCookies?.[SESSION_COOKIE];
  if (typeof value !== "string") return false;
  const [owner, expires] = value.split(".");
  return owner === OWNER_ID && Number(expires) > Date.now();
}

const requireAuth: RequestHandler = (req, _res, next) => {
  next(isSignedIn(req) ? undefined : new HttpError(401, "unauthorized", "Sign in required."));
};

export function createApp(db: Db, config: Config) {
  const { trips, tripStates } = collections(db);
  const app = express();
  app.set("trust proxy", 1);
  app.disable("x-powered-by");
  app.use(helmet());
  app.use(express.json({ limit: "256kb" }));
  app.use(cookieParser(config.sessionSecret));
  app.use("/api", (_req, res, next) => {
    res.set("Cache-Control", "no-cache");
    next();
  });

  app.get("/api/health", async (_req, res) => {
    try {
      await db.command({ ping: 1 });
      res.json({ status: "ok", mongo: "up" });
    } catch {
      res.status(503).json({ status: "degraded", mongo: "down" });
    }
  });

  // ---- trips (public, published only)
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

  // ---- auth
  const loginLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 10,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: { code: "rate_limited", message: "Too many attempts. Try again later." } },
  });

  app.post("/api/auth/login", loginLimiter, (req, res) => {
    const { password } = loginBodySchema.parse(req.body);
    if (!config.ownerPassword) throw new HttpError(503, "login_disabled", "Sign-in is not configured.");
    if (!passwordMatches(password, config.ownerPassword)) throw new HttpError(401, "wrong_password", "Wrong password.");
    res.cookie(SESSION_COOKIE, `${OWNER_ID}.${Date.now() + SESSION_MS}`, {
      signed: true,
      httpOnly: true,
      secure: config.isProduction,
      sameSite: "lax",
      maxAge: SESSION_MS,
      path: "/",
    });
    res.json({ authenticated: true });
  });

  app.post("/api/auth/logout", (_req, res) => {
    res.clearCookie(SESSION_COOKIE, { path: "/" }).json({ authenticated: false });
  });

  app.get("/api/auth/me", (req, res) => {
    res.json({ authenticated: isSignedIn(req) });
  });

  // ---- per-trip user state
  app.get("/api/trips/:slug/state", requireAuth, async (req, res) => {
    const doc = await tripStates.findOne({ ownerId: OWNER_ID, tripSlug: req.params.slug as string });
    if (!doc) throw new HttpError(404, "state_not_found", "No saved state.");
    res.json({ state: doc.state });
  });

  app.put("/api/trips/:slug/state", requireAuth, async (req, res) => {
    const slug = req.params.slug as string;
    const { state } = putStateBodySchema.parse(req.body);
    const problems = stateProblems(state, await findTrip(slug));
    if (problems.length) throw new HttpError(400, "invalid_state", problems.join("; "));

    // Last write wins, but never let an older copy overwrite a newer one.
    const existing = await tripStates.findOne({ ownerId: OWNER_ID, tripSlug: slug });
    if (existing && existing.updatedAt > state.updatedAt) {
      throw new HttpError(409, "conflict", "The server has newer data.", { state: existing.state });
    }
    await tripStates.updateOne(
      { ownerId: OWNER_ID, tripSlug: slug },
      { $set: { state, updatedAt: state.updatedAt } },
      { upsert: true },
    );
    res.json({ state });
  });

  app.use("/api", (_req, _res, next) => next(new HttpError(404, "not_found", "Not found.")));
  app.use(errorHandler);
  return app;
}
