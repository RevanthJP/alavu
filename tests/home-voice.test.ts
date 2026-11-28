import { describe, expect, it } from "vitest";
import { Ctx, customerStep, EngineState, handle, Result, setNewCustomer } from "@/lib/engine";
import { makeRepo, memoryStore } from "@/lib/repo";

// Home mic: voice shortcuts when no order is open.
const TODAY = new Date(2026, 10, 24);

function setup() {
  let n = 0;
  const repo = makeRepo(memoryStore());
  const ctx: Ctx = { repo, today: TODAY, newId: () => `id${++n}` };
  let st: EngineState = { session: null };
  const run = async (f: Promise<Result>) => {
    const r = await f;
    st = r.state;
    return r;
  };
  const say = (t: string) => run(handle(st, t, ctx));
  return { repo, ctx, say, run, get st() { return st; }, get s() { return st.session; } };
}

async function withOrder(t: ReturnType<typeof setup>, status: "pending" | "ready" = "pending", consent = true) {
  await t.repo.saveCustomer({ id: "p1", name: "Priya", phone: "9876543210", whatsappConsent: consent, createdAt: "1" });
  await t.repo.saveOrder({ id: "o1", customerId: "p1", garment: "blouse", measurementSetId: "m1", deliveryDate: "2026-11-24", total: 1500, advance: 500, balance: 1000, status, createdAt: "2026-11-20", synced: false });
}

describe("Home mic voice shortcuts", () => {
  it("'Priya, new blouse' for a known customer goes straight to Measure with her attached", async () => {
    const t = setup();
    await withOrder(t);
    const r = await t.say("Priya, new blouse");
    expect(r.say).toBeUndefined();
    expect(t.s).toMatchObject({ customerId: "p1", garment: "blouse", garmentChosen: true, stage: "measure" });
    expect(customerStep(t.s!)).toBeUndefined();
    await t.say("chest 34 arai");
    expect(t.s!.fields.chest?.value).toBe(34.5);
  });

  it("'Meena blouse alavu' for a new customer asks for the phone, then Measure", async () => {
    const t = setup();
    const r = await t.say("Meena blouse alavu");
    expect(r.show).toBe("Phone number type pannunga.");
    expect(customerStep(t.s!)).toBe("phone");
    expect(t.s).toMatchObject({ customerName: "Meena", garmentChosen: true, stage: "measure" });
    await t.run(setNewCustomer(t.st, { name: "Meena", phone: "9123456780", consent: false }, t.ctx));
    expect(customerStep(t.s!)).toBeUndefined();
    expect(t.s!.stage).toBe("measure");
  });

  it("two customers with the same name: asks which one, then the order starts for the one picked", async () => {
    const t = setup();
    await t.repo.saveCustomer({ id: "a", name: "Priya", phone: "9000001111", whatsappConsent: false, createdAt: "1" });
    await t.repo.saveCustomer({ id: "b", name: "Priya", phone: "9000002222", whatsappConsent: false, createdAt: "2" });
    const r = await t.say("Priya new blouse");
    expect(r.effects).toEqual([{ type: "chooseCustomer", candidateIds: ["a", "b"] }]);
    await t.say("2222");
    expect(t.s).toMatchObject({ customerId: "b", stage: "measure" });
  });

  it("'Priya order ready' marks her latest pending order ready and offers WhatsApp", async () => {
    const t = setup();
    await withOrder(t);
    const r = await t.say("Priya order ready");
    expect(r.effects[0]).toMatchObject({ type: "ready", orderId: "o1", whatsapp: { phone: "9876543210" } });
    expect((await t.repo.getOrder("o1"))?.status).toBe("ready");
    expect(r.say).toBeUndefined(); // shown, not spoken
  });

  it("'Priya delivered' marks the order delivered", async () => {
    const t = setup();
    await withOrder(t, "ready");
    const r = await t.say("Priya delivered");
    expect(r.effects).toEqual([{ type: "delivered", orderId: "o1" }]);
    expect((await t.repo.getOrder("o1"))?.status).toBe("delivered");
    expect((await t.say("Priya delivered")).show).toBe("Priya order edhuvum illa.");
  });

  it("'Innaiku delivery enna?' lists today's deliveries", async () => {
    const t = setup();
    await withOrder(t);
    const r = await t.say("Innaiku delivery enna?");
    expect(r.effects).toEqual([{ type: "today", orderIds: ["o1"] }]);
  });

  it("other words on Home don't start an order", async () => {
    const t = setup();
    const r = await t.say("chest 34");
    expect(r.state.session).toBeNull();
    expect(r.effects).toEqual([{ type: "needOrder" }]);
  });

  it("Tamil script works on Home too", async () => {
    const t = setup();
    await withOrder(t);
    await t.say("Priya new ரவிக்கை");
    expect(t.s).toMatchObject({ customerId: "p1", stage: "measure" });
  });
});
