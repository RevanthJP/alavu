import { describe, expect, it } from "vitest";
import { chooseCustomer, customerStep, Ctx, EngineState, handle, newCustomer, resetCustomer, Result, setPhone, startSession } from "@/lib/engine";
import { makeRepo, memoryStore } from "@/lib/repo";
import { toSpoken } from "@/lib/spoken";

const TODAY = new Date(2026, 10, 24);
const CORE = "length 15, chest 34, waist 29, shoulder 14, sleeve 10";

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
  return { repo, ctx, say, run, get st() { return st; }, get s() { return st.session!; } };
}

describe("customer first (change 1)", () => {
  it("typed name, phone and WhatsApp consent set the customer at once; the record (with consent) is saved with the order", async () => {
    const t = setup();
    const r = await t.run(startSession(t.ctx, { name: "Priya", phone: "9876543210", consent: true }));
    expect(r.say).toBeUndefined();
    expect(customerStep(t.s)).toBeUndefined();
    expect(await t.repo.customers()).toEqual([]); // nothing stored until the order is saved
    await t.say(`${CORE}, delivery Friday, total 900`);
    await t.say("mudinjichu");
    await t.say("sari");
    expect((await t.repo.customers())[0]).toMatchObject({ name: "Priya", phone: "9876543210", whatsappConsent: true });
  });

  it("option B: asks the name; measurements before a customer is set are not taken", async () => {
    const t = setup();
    let r = await t.run(startSession(t.ctx));
    expect(r.show).toBe("Customer per enna?");
    expect(customerStep(t.s)).toBe("name");
    r = await t.say("chest 34");
    expect(r.show).toBe("Mudhalla customer per sollunga.");
    expect(t.s.fields).toEqual({});
  });

  it("option B: name, then 10-digit phone on the pad; then measuring; saved customer has the phone", async () => {
    const t = setup();
    await t.run(startSession(t.ctx));
    let r = await t.say("Meena");
    expect(r.show).toBe("Phone number type pannunga.");
    expect(customerStep(t.s)).toBe("phone");
    r = await t.say("chest 34");
    expect(r.show).toBe("Phone number type pannunga.");
    expect(t.s.fields).toEqual({});
    r = await t.run(setPhone(t.st, "12345", t.ctx));
    expect(r.show).toBe("Phone number sariya illa. 10 digit number type pannunga.");
    r = await t.run(setPhone(t.st, "0123456789", t.ctx));
    expect(r.show).toBe("Phone number sariya illa. 10 digit number type pannunga.");
    r = await t.run(setPhone(t.st, "98765 01234", t.ctx));
    expect(r.say).toBeUndefined();
    expect(customerStep(t.s)).toBeUndefined();
    await t.say(`${CORE}, delivery Friday, total 900`);
    await t.say("mudinjichu");
    expect((await t.say("sari")).show).toBe("Save aachu.");
    expect(await t.repo.customers()).toMatchObject([{ name: "Meena", phone: "9876501234", whatsappConsent: false }]);
  });

  it("the phone can also be typed in the transcript box", async () => {
    const t = setup();
    await t.run(startSession(t.ctx));
    await t.say("Meena");
    const r = await t.say("9876501234");
    expect(r.say).toBeUndefined();
    expect(t.s.customerPhone).toBe("9876501234");
  });

  it("a name that matches an existing customer offers them to pick", async () => {
    const t = setup();
    await t.repo.saveCustomer({ id: "p1", name: "Priya", phone: "9000001111", whatsappConsent: true, createdAt: "1" });
    await t.run(startSession(t.ctx));
    const r = await t.say("Priya");
    expect(r.show).toBe("Endha Priya? Screen la pick pannunga.");
    expect(r.effects).toEqual([{ type: "chooseCustomer", candidateIds: ["p1"] }]);
    expect(customerStep(t.s)).toBe("pick");
    const c = await t.run(chooseCustomer(t.st, "p1", t.ctx));
    expect(c.say).toBeUndefined();
    expect(t.s.customerId).toBe("p1");
  });

  it("…or the tailor says it's a new customer with the same name, then types the phone", async () => {
    const t = setup();
    await t.repo.saveCustomer({ id: "p1", name: "Priya", phone: "9000001111", whatsappConsent: true, createdAt: "1" });
    await t.run(startSession(t.ctx));
    await t.say("Priya");
    let r = await t.run(newCustomer(t.st));
    expect(r.show).toBe("Phone number type pannunga.");
    r = await t.run(setPhone(t.st, "9000002222", t.ctx));
    expect(t.s.customerId).toBeUndefined();
    await t.say(`${CORE}, delivery Friday, total 900`);
    await t.say("mudinjichu");
    await t.say("sari");
    expect((await t.repo.customers()).map((c) => c.phone).sort()).toEqual(["9000001111", "9000002222"]);
  });

  it("saying 'pudhu' at the pick question also means a new customer", async () => {
    const t = setup();
    await t.repo.saveCustomer({ id: "p1", name: "Priya", phone: "9000001111", whatsappConsent: true, createdAt: "1" });
    await t.run(startSession(t.ctx));
    await t.say("Priya");
    const r = await t.say("pudhu customer");
    expect(r.show).toBe("Phone number type pannunga.");
    expect(customerStep(t.s)).toBe("phone");
  });

  it("a phone number that already belongs to a customer attaches that customer", async () => {
    const t = setup();
    await t.repo.saveCustomer({ id: "p1", name: "Priya", phone: "9000001111", whatsappConsent: true, createdAt: "1" });
    await t.run(startSession(t.ctx));
    await t.say("Divya");
    const r = await t.run(setPhone(t.st, "9000001111", t.ctx));
    expect(r.show).toBe("Indha number Priya per la irukku.");
    expect(t.s.customerId).toBe("p1");
  });

  it("change name goes back to the name step; cancel works before measuring", async () => {
    const t = setup();
    await t.run(startSession(t.ctx));
    await t.say("Meena");
    let r = await t.run(resetCustomer(t.st));
    expect(r.show).toBe("Customer per enna?");
    expect(customerStep(t.s)).toBe("name");
    r = await t.say("cancel");
    expect(r.say).toBe("Draft cancel pannalama?");
    r = await t.say("aamaa");
    expect(r.state.session).toBeNull();
  });

  it("with no order open, stray words don't start one", async () => {
    const t = setup();
    const r = await t.say("Meena chest 34");
    expect(r.state.session).toBeNull();
    expect(r.effects).toEqual([{ type: "needOrder" }]);
    expect(r.say).toBeUndefined();
  });

  it("the voice says per/mudhalla the Tamil way and keeps English words English", () => {
    expect(toSpoken("Customer per enna?")).toBe("Customer பேர் என்ன?");
    expect(toSpoken("Mudhalla customer per sollunga.")).toBe("முதல்ல customer பேர் சொல்லுங்க.");
  });
});
