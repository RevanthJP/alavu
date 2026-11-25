import type { CheckIn, Customer, FitNote, MeasurementSet, Order, Session } from "./types";

export type Table = "customers" | "measurements" | "orders" | "fitNotes" | "meta";
export const TABLES: Table[] = ["customers", "measurements", "orders", "fitNotes", "meta"];

/** Minimal key-value store; implemented by IndexedDB in the app and by a Map in tests. */
export interface Store {
  all<T>(table: Table): Promise<T[]>;
  get<T>(table: Table, id: string): Promise<T | undefined>;
  put<T extends { id: string }>(table: Table, value: T): Promise<void>;
  del(table: Table, id: string): Promise<void>;
}

export function memoryStore(): Store {
  const m = new Map<string, Map<string, unknown>>();
  const t = (n: Table) => {
    if (!m.has(n)) m.set(n, new Map());
    return m.get(n)!;
  };
  return {
    async all<T>(n: Table) {
      return [...t(n).values()].map((v) => structuredClone(v)) as T[];
    },
    async get<T>(n: Table, id: string) {
      const v = t(n).get(id);
      return v === undefined ? undefined : (structuredClone(v) as T);
    },
    async put(n, v) {
      t(n).set(v.id, structuredClone(v));
    },
    async del(n, id) {
      t(n).delete(id);
    },
  };
}

const norm = (s: string) => s.trim().toLowerCase();
const byDateDesc = <T extends { date?: string; createdAt?: string }>(a: T, b: T) =>
  (b.date ?? b.createdAt ?? "").localeCompare(a.date ?? a.createdAt ?? "");

export function makeRepo(store: Store) {
  return {
    store,
    async customers() {
      return (await store.all<Customer>("customers")).sort((a, b) => a.name.localeCompare(b.name));
    },
    getCustomer: (id: string) => store.get<Customer>("customers", id),
    async findCustomersByName(name: string) {
      const n = norm(name);
      const first = n.split(" ")[0];
      const all = await store.all<Customer>("customers");
      const exact = all.filter((c) => norm(c.name) === n);
      if (exact.length) return exact;
      return all.filter((c) => norm(c.name).split(" ")[0] === first);
    },
    async findCustomerByPhone(phone: string) {
      const p = phone.replace(/\D/g, "").slice(-10);
      return (await store.all<Customer>("customers")).find((c) => c.phone?.replace(/\D/g, "").slice(-10) === p);
    },
    saveCustomer: (c: Customer) => store.put("customers", c),
    async measurements(customerId: string, garment?: string) {
      return (await store.all<MeasurementSet>("measurements"))
        .filter((m) => m.customerId === customerId && (!garment || m.garment === garment))
        .sort((a, b) => b.version - a.version || byDateDesc(a, b));
    },
    async latestMeasurement(customerId: string, garment: string) {
      return (await this.measurements(customerId, garment))[0];
    },
    saveMeasurement: (m: MeasurementSet) => store.put("measurements", m),
    async orders(customerId?: string) {
      return (await store.all<Order>("orders"))
        .filter((o) => !customerId || o.customerId === customerId)
        .sort(byDateDesc);
    },
    getOrder: (id: string) => store.get<Order>("orders", id),
    async latestOrder(customerId: string, opts: { garment?: string; status?: Order["status"] } = {}) {
      return (await this.orders(customerId)).find(
        (o) => (!opts.garment || o.garment === opts.garment) && (!opts.status || o.status === opts.status),
      );
    },
    async ordersDueOn(iso: string) {
      return (await store.all<Order>("orders")).filter((o) => o.deliveryDate === iso && o.status !== "delivered");
    },
    saveOrder: (o: Order) => store.put("orders", o),
    async fitNotes(customerId: string) {
      return (await store.all<FitNote>("fitNotes")).filter((f) => f.customerId === customerId).sort(byDateDesc);
    },
    async latestFitNote(customerId: string, garment: string, fabric?: string) {
      return (await this.fitNotes(customerId)).find((f) => f.garment === garment && (!fabric || f.fabric === fabric));
    },
    saveFitNote: (f: FitNote) => store.put("fitNotes", f),
    // Draft autosave + misc settings live in "meta".
    async getDraft() {
      return (await store.get<{ id: string; session: Session }>("meta", "draft"))?.session;
    },
    saveDraft: (session: Session) => store.put("meta", { id: "draft", session }),
    clearDraft: () => store.del("meta", "draft"),
    async getMeta<T>(id: string) {
      return (await store.get<{ id: string; value: T }>("meta", id))?.value;
    },
    setMeta: <T,>(id: string, value: T) => store.put("meta", { id, value }),
    async consumedCheckins() {
      return (await this.getMeta<string[]>("consumedCheckins")) ?? [];
    },
    async markCheckinConsumed(c: CheckIn) {
      const list = await this.consumedCheckins();
      await this.setMeta("consumedCheckins", [...list, c.id].slice(-200));
    },
  };
}

export type Repo = ReturnType<typeof makeRepo>;
