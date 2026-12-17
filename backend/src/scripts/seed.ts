// npm run seed — upserts backend/seed/*.json into the trips collection (idempotent).
import { loadMongoConfig } from "../config.js";
import { connect } from "../db.js";
import { seedTrips } from "../seed.js";

if (process.env.NODE_ENV !== "production") {
  try {
    process.loadEnvFile(".env");
  } catch {}
}

const config = loadMongoConfig();
const { client, db } = await connect(config.mongoUrl, config.mongoDb);
try {
  console.log(await seedTrips(db));
} finally {
  await client.close();
}
