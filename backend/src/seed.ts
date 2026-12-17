import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { Db } from "mongodb";
import { collections } from "./db.js";
import { tripSeedSchema, type TripSeed } from "./schemas.js";

export const SEED_DIR = path.resolve(import.meta.dirname, "../seed");

/** JSON with sorted keys, so content can be compared regardless of key order. */
function stable(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stable).join(",")}]`;
  if (value && typeof value === "object") {
    const obj = value as Record<string, unknown>;
    return `{${Object.keys(obj).sort().map((k) => `${JSON.stringify(k)}:${stable(obj[k])}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export async function loadSeedFiles(dir = SEED_DIR): Promise<TripSeed[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith(".json")).sort();
  return Promise.all(
    files.map(async (file) => {
      const parsed = tripSeedSchema.safeParse(JSON.parse(await readFile(path.join(dir, file), "utf8")));
      if (!parsed.success) {
        throw new Error(`Invalid seed file ${file}: ${parsed.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ")}`);
      }
      return parsed.data;
    }),
  );
}

/**
 * Upserts every seed file by slug. Idempotent: an unchanged trip is not rewritten.
 * Only the `trips` collection is touched; users' own itinerary copies live in tripStates.
 */
export async function seedTrips(db: Db, dir = SEED_DIR): Promise<Record<string, "inserted" | "updated" | "unchanged">> {
  const { trips } = collections(db);
  const result: Record<string, "inserted" | "updated" | "unchanged"> = {};
  for (const trip of await loadSeedFiles(dir)) {
    const existing = await trips.findOne({ slug: trip.slug }, { projection: { _id: 0 } });
    if (existing) {
      const { createdAt: _c, updatedAt: _u, ...content } = existing;
      if (stable(content) === stable(trip)) {
        result[trip.slug] = "unchanged";
        continue;
      }
    }
    const now = new Date().toISOString();
    await trips.replaceOne({ slug: trip.slug }, { ...trip, createdAt: existing?.createdAt ?? now, updatedAt: now }, { upsert: true });
    result[trip.slug] = existing ? "updated" : "inserted";
  }
  return result;
}
