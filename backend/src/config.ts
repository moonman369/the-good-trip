export type Config = {
  isProduction: boolean;
  port: number;
  mongoUrl: string;
  /** Used only when MONGO_URL has no database path. */
  mongoDb: string;
  /** Empty means sign-in is disabled. */
  ownerPassword: string;
  sessionSecret: string;
  seedOnStart: boolean;
};

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const isProduction = env.NODE_ENV === "production";
  const sessionSecret = env.SESSION_SECRET ?? (isProduction ? "" : "dev-only-session-secret-change-me-0123456789");
  if (sessionSecret.length < 32) throw new Error("SESSION_SECRET must be at least 32 characters");
  const mongoUrl = env.MONGO_URL ?? (isProduction ? "" : "mongodb://127.0.0.1:27017/the-good-trip");
  if (!mongoUrl) throw new Error("MONGO_URL must be set");

  return {
    isProduction,
    port: Number(env.PORT ?? 4000),
    mongoUrl,
    mongoDb: env.MONGO_DB ?? "the-good-trip",
    ownerPassword: env.OWNER_PASSWORD ?? "",
    sessionSecret,
    seedOnStart: env.SEED_ON_START === "true",
  };
}
