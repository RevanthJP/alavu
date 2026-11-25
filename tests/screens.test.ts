import { describe, expect, it } from "vitest";
import {
  attachCheckin, chooseCustomer, chooseGarment, confirmSave, Ctx, customerStep, EngineState, handle, proceed, Result,
  setOrderDetails, setStage, startForCustomer, startSession,
} from "@/lib/engine";
import { makeRepo, memoryStore } from "@/lib/repo";

const TODAY = new Date(2026, 10, 24);
const CORE = "length 15, chest 34, waist 29, shoulder 14, sleeve 10";

function setup() {
  let n = 0;
  const repo = makeRepo(memoryStore());
  const ctx: Ctx = { repo, today: TODAY, newId: () => `id${++n}` };
  let st: EngineState = { session: null };
  const said: string[] = [];
  const run = async (f: Result | Promise<Result>) => {
    const r = await f;
    st = r.state;
    if (r.say) said.push(r.say);
    return r;
  };
  const say = (t: string) => run(handle(st, t, ctx));
  return { repo, ctx, say, run, said, get st() { return st; }, get s() { return st.session!; } };
}

async function measured(t: ReturnType<typeof setup>) {
  await t.run(startSession(t.ctx, { id: "q", name: "Priya", phone: "9876543210", consent: true, at: "" }));
  await t.run(chooseGarment(t.st, "blouse"));
  await t.say(CORE);
}

describe("journey: customer -> garment -> measure -> details -> review -> saved", () => {
  it("runs end to end with buttons, speaking only the final confirmation", async () => {
    const t = setup();
    await t.run(startSession(t.ctx));
    expect(customerStep(t.s)).toBe("name");
    await t.run(attachCheckin(t.st, { id: "q", name: "Priya", phone: "9876543210", consent: true, at: "" }, t.ctx));
    expect(customerStep(t.s)).toBeUndefined();
    expect(t.s.garmentChosen).toBeFalsy();
    await t.run(chooseGarment(t.st, "blouse"));
    expect(t.s.stage).toBe("measure");
    await t.say(CORE);
    let r = await t.run(proceed(t.st, t.ctx));
    expect(t.s.stage).toBe("details");
    expect(r.say).toBeUndefined(); // details are on screen, not asked aloud
    await t.run(setOrderDetails(t.st, { deliveryDate: "2026-11-27", total: 1500, advance: 500 }));
    r = await t.run(proceed(t.st, t.ctx));
    expect(t.s.stage).toBe("review");
    expect(r.say).toBe("Priya, blouse, Friday delivery, advance 500, balance 1000. Sariya?");
    r = await t.run(confirmSave(t.st, t.ctx));
    expect(r.state.session).toBeNull();
    expect(r.effects[0]).toMatchObject({ type: "saved", whatsapp: { phone: "9876543210" } });
    expect(t.said).toEqual(["Priya, blouse, Friday delivery, advance 500, balance 1000. Sariya?"]);
  });

  it("'Next' on Measure with a core field missing stays on Measure and asks for it by name", async () => {
    const t = setup();
    await t.run(startSession(t.ctx, { id: "q", name: "Priya", phone: "9876543210", consent: true, at: "" }));
    await t.run(chooseGarment(t.st, "blouse"));
    await t.say("chest 34, waist 29, length 15, sleeve 10");
    const r = await t.run(proceed(t.st, t.ctx));
    expect(r.say).toBe("Shoulder alavu sollunga.");
    expect(t.s.stage).toBe("measure");
  });

  it("saying 'mudinjichu' moves to the details screen silently when delivery is missing", async () => {
    const t = setup();
    await measured(t);
    const r = await t.say("mudinjichu");
    expect(r.say).toBeUndefined();
    expect(r.show).toBe("Delivery date enna?");
    expect(t.s.stage).toBe("details");
  });

  it("details can be spoken on the details screen too", async () => {
    const t = setup();
    await measured(t);
    await t.say("mudinjichu");
    const r = await t.say("delivery Friday advance 500 total 1500");
    expect(t.s.order).toEqual({ deliveryDate: "2026-11-27", advance: 500, total: 1500 });
    expect(r.say).toBe("Priya, blouse, Friday delivery, advance 500, balance 1000. Sariya?");
    expect(t.s.stage).toBe("review");
    expect((await t.say("sari")).state.session).toBeNull();
  });

  it("advance above total goes back to details (shown, not spoken)", async () => {
    const t = setup();
    await measured(t);
    await t.run(setOrderDetails(t.st, { deliveryDate: "2026-11-27", total: 500, advance: 900 }));
    const r = await t.run(proceed(t.st, t.ctx));
    expect(r.say).toBeUndefined();
    expect(t.s.stage).toBe("details");
  });

  it("Save button re-checks: a core field cleared since review is asked for, nothing saved", async () => {
    const t = setup();
    await measured(t);
    await t.run(setOrderDetails(t.st, { deliveryDate: "2026-11-27", total: 1500 }));
    await t.run(proceed(t.st, t.ctx));
    delete t.s.fields.waist;
    const r = await t.run(confirmSave(t.st, t.ctx));
    expect(r.say).toBe("Waist alavu sollunga.");
    expect(t.s.stage).toBe("measure");
    expect(await t.repo.orders()).toEqual([]);
  });

  it("leaving Review with Back cancels the pending 'Sariya?'", async () => {
    const t = setup();
    await measured(t);
    await t.run(setOrderDetails(t.st, { deliveryDate: "2026-11-27", total: 1500 }));
    await t.run(proceed(t.st, t.ctx));
    await t.run(setStage(t.st, "measure"));
    expect(t.s.awaiting).toBeUndefined();
    const r = await t.say("sari");
    expect(r.state.session).not.toBeNull(); // a stray "sari" while measuring doesn't save
  });

  it("bad amounts are ignored, not stored", async () => {
    const t = setup();
    await measured(t);
    await t.run(setOrderDetails(t.st, { total: Number.NaN, advance: -5 }));
    expect(t.s.order.total).toBeUndefined();
    expect(t.s.order.advance).toBeUndefined();
  });
});

describe("customer page and search", () => {
  async function returning() {
    const t = setup();
    await measured(t);
    await t.say("armhole 16, delivery Friday, total 1000");
    await t.say("mudinjichu");
    await t.say("sari");
    return { t, id: (await t.repo.customers())[0].id };
  }

  it("'New order, same measurements' copies the last measurements and opens order details", async () => {
    const { t, id } = await returning();
    await t.run(startForCustomer(t.ctx, id, true));
    expect(t.s.customerId).toBe(id);
    expect(t.s.stage).toBe("details");
    expect(t.s.fields.shoulder).toEqual({ value: 14, status: "ok" });
    expect(t.s.fields.armhole).toEqual({ value: 16, status: "ok" });
    await t.run(setOrderDetails(t.st, { deliveryDate: "2026-11-28", total: 1200 }));
    await t.run(proceed(t.st, t.ctx));
    const r = await t.run(confirmSave(t.st, t.ctx));
    expect(r.effects[0]).toMatchObject({ type: "saved" });
    expect(await t.repo.orders(id)).toHaveLength(2);
  });

  it("'Re-measure' starts empty, last values only as suggestions, garment screen first", async () => {
    const { t, id } = await returning();
    await t.run(startForCustomer(t.ctx, id, false));
    expect(t.s.fields).toEqual({});
    expect(t.s.previous?.chest).toBe(34);
    expect(t.s.garmentChosen).toBeFalsy();
  });

  it("picking a returning customer from search sets the customer", async () => {
    const t = setup();
    await t.repo.saveCustomer({ id: "p1", name: "Priya", phone: "9000001111", whatsappConsent: true, createdAt: "1" });
    await t.run(startSession(t.ctx));
    await t.run(chooseCustomer(t.st, "p1", t.ctx));
    expect(t.s.customerId).toBe("p1");
    expect(customerStep(t.s)).toBeUndefined();
  });
});

describe("voice tone: Alavu speaks only when it needs something", () => {
  it("no greeting, no acknowledgements, no filler", async () => {
    const t = setup();
    await t.run(startSession(t.ctx));
    await t.say("Meena");
    await t.say("9876501234");
    await t.run(chooseGarment(t.st, "blouse"));
    await t.say(CORE);
    await t.say("armhole 40");          // doubtful -> spoken
    await t.say("vidunga");             // skip -> silent
    await t.say("shoulder 140");        // out of range -> spoken
    await t.say("aamaa");               // accepted -> silent
    await t.say("cancel");              // cancel question -> spoken
    await t.say("illa");                // keep going -> silent
    expect(t.said).toEqual([
      "Armhole thirumba sollunga, illa vidunga.",
      "Shoulder 140-aa? Romba adhigama irukku. 14-aa?",
      "Draft cancel pannalama?",
    ]);
  });
});
