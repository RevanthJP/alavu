"use client";
import { openDB } from "idb";
import { Store, TABLES } from "./repo";

export function idbStore(): Store {
  const dbp = openDB("alavu", 1, {
    upgrade(db) {
      for (const t of TABLES) if (!db.objectStoreNames.contains(t)) db.createObjectStore(t, { keyPath: "id" });
    },
  });
  return {
    all: async (t) => (await dbp).getAll(t),
    get: async (t, id) => (await dbp).get(t, id),
    put: async (t, v) => {
      await (await dbp).put(t, v);
    },
    del: async (t, id) => {
      await (await dbp).delete(t, id);
    },
  };
}
