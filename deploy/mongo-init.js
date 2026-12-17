// Runs once, by mongosh, when the mongo container starts with an EMPTY data volume.
// Creates the least-privilege application user: readWrite on the app database only.
// Values come from the mongo service environment in docker-compose.yml.
const dbName = process.env.MONGO_DB || "the-good-trip";
const user = process.env.MONGO_APP_USER;
const pwd = process.env.MONGO_APP_PASSWORD;

if (!user || !pwd) {
  throw new Error("MONGO_APP_USER and MONGO_APP_PASSWORD must be set");
}

const appDb = db.getSiblingDB(dbName);
if (appDb.getUser(user)) {
  print(`[mongo-init] user ${user} already exists on ${dbName}`);
} else {
  appDb.createUser({ user, pwd, roles: [{ role: "readWrite", db: dbName }] });
  print(`[mongo-init] created user ${user} with readWrite on ${dbName}`);
}
