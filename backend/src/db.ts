import dns from "node:dns";
import { MongoClient, type Collection, type Db } from "mongodb";
import type { Trip, TripState } from "./schemas.js";

export type TripStateDoc = { ownerId: string; tripSlug: string; state: TripState; updatedAt: string };

export function collections(db: Db) {
  return {
    trips: db.collection<Trip>("trips") as Collection<Trip>,
    tripStates: db.collection<TripStateDoc>("tripStates") as Collection<TripStateDoc>,
  };
}

// Optional DNS override. A mongodb+srv:// URL does a DNS SRV lookup before it connects,
// and some resolvers refuse it ("querySrv ECONNREFUSED"). Set MONGO_DNS_SERVERS to
// e.g. "8.8.8.8,1.1.1.1" to fix that. Leave it empty in Docker/production.
function applyDnsOverride() {
  const servers = (process.env.MONGO_DNS_SERVERS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  if (servers.length === 0) return;
  dns.setServers(servers);
  console.log("DNS override applied:", servers.join(", "));
}

export async function connect(url: string, fallbackDb: string): Promise<{ client: MongoClient; db: Db }> {
  applyDnsOverride(); // must run before the client connects
  const timeoutMs = Number(process.env.MONGO_TIMEOUT_MS) || 10_000;
  const client = new MongoClient(url, {
    serverSelectionTimeoutMS: timeoutMs,
    connectTimeoutMS: timeoutMs,
  });
  await client.connect();
  // Use the database named in the URL path if there is one.
  const db = /^mongodb(\+srv)?:\/\/[^/]+\/[^/?]+/.test(url) ? client.db() : client.db(fallbackDb);
  const { trips, tripStates } = collections(db);
  await trips.createIndex({ slug: 1 }, { unique: true });
  await tripStates.createIndex({ ownerId: 1, tripSlug: 1 }, { unique: true });
  return { client, db };
}
