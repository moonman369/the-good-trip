import { MongoClient, type Collection, type Db } from "mongodb";
import type { Trip, TripState } from "./schemas.js";

export type TripStateDoc = { ownerId: string; tripSlug: string; state: TripState; updatedAt: string };

export function collections(db: Db) {
  return {
    trips: db.collection<Trip>("trips") as Collection<Trip>,
    tripStates: db.collection<TripStateDoc>("tripStates") as Collection<TripStateDoc>,
  };
}

export async function connect(url: string, fallbackDb: string): Promise<{ client: MongoClient; db: Db }> {
  const client = new MongoClient(url, { serverSelectionTimeoutMS: 10_000 });
  await client.connect();
  // Use the database named in the URL path if there is one.
  const db = /^mongodb(\+srv)?:\/\/[^/]+\/[^/?]+/.test(url) ? client.db() : client.db(fallbackDb);
  const { trips, tripStates } = collections(db);
  await trips.createIndex({ slug: 1 }, { unique: true });
  await tripStates.createIndex({ ownerId: 1, tripSlug: 1 }, { unique: true });
  return { client, db };
}
