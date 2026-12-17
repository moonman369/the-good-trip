export type MongoConfig = {
  mongoUrl: string;
  /** Used only when MONGO_URL has no database path. */
  mongoDb: string;
};

export type Config = MongoConfig & {
  port: number;
  ownerUsername: string;
  ownerPassword: string;
  jwtSecret: string;
  seedOnStart: boolean;
  /** Browser origins allowed to call the API from another domain (e.g. the Vercel frontend). */
  corsOrigins: string[];
};

/** Mongo settings only (enough for `npm run seed`). */
export function loadMongoConfig(env: NodeJS.ProcessEnv = process.env): MongoConfig {
  const mongoUrl = env.MONGO_URL || (env.NODE_ENV === "production" ? "" : "mongodb://127.0.0.1:27017/the-good-trip");
  if (!mongoUrl) throw new Error("MONGO_URL must be set");
  return { mongoUrl, mongoDb: env.MONGO_DB || "the-good-trip" };
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const jwtSecret = env.JWT_SECRET ?? "";
  if (jwtSecret.length < 32) throw new Error("JWT_SECRET must be set to at least 32 characters");
  const ownerUsername = env.OWNER_USERNAME ?? "";
  const ownerPassword = env.OWNER_PASSWORD ?? "";
  if (!ownerUsername || !ownerPassword) throw new Error("OWNER_USERNAME and OWNER_PASSWORD must be set");

  return {
    ...loadMongoConfig(env),
    port: Number(env.PORT || 4000),
    ownerUsername,
    ownerPassword,
    jwtSecret,
    seedOnStart: env.SEED_ON_START === "true",
    corsOrigins: (env.CORS_ORIGIN ?? "").split(",").map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean),
  };
}
