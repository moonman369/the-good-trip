import { createApp } from "./app.js";
import { loadConfig } from "./config.js";
import { connect } from "./db.js";
import { seedTrips } from "./seed.js";

if (process.env.NODE_ENV !== "production") {
  try {
    process.loadEnvFile(".env"); // optional backend/.env for local dev
  } catch {}
}

const config = loadConfig();
const { client, db } = await connect(config.mongoUrl, config.mongoDb);
console.log("[startup] connected to MongoDB");

if (config.seedOnStart) console.log("[startup] seed:", await seedTrips(db));
if (!config.ownerPassword) console.warn("[startup] OWNER_PASSWORD is not set; sign-in is disabled");

const server = createApp(db, config).listen(config.port, () => {
  console.log(`[startup] API listening on :${config.port}`);
});

function shutdown(signal: string) {
  console.log(`[shutdown] ${signal} received`);
  server.close(async () => {
    await client.close();
    process.exit(0);
  });
  setTimeout(() => process.exit(1), 10_000).unref();
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
