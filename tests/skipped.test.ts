import { describe, expect, it } from "vitest";
import { handle, startSession, EngineState, Ctx, Result } from "@/lib/engine";
import { makeRepo, memoryStore } from "@/lib/repo";
import type { CheckIn } from "@/lib/types";

const TODAY = new Date(2026, 10, 24);
const PRIYA: CheckIn = { id: "c1", name: "Priya", phone: "9876543210", consent: false, at: "" };

/** Every core field except chest (core fields can't be skipped, so each order gives them). */
const CORE = "length 15, waist 29, shoulder 14, sleeve 10";

/** A returning customer: first order saved the core fields plus armhole 16 and front neck 6. */
async function returning() {
  let n = 0;
  const ctx: Ctx = { repo: makeRepo(memoryStore()), today: TODAY, newId: () => `id${++n}` };
  let st: EngineState = { session: null };
  const say = async (t: string): Promise<Result> => {
    const r = await handle(st, t, ctx);
    st = r.state;
    return r;
  };
  st = (await startSession(ctx, PRIYA)).state;
  await say(`chest 34, ${CORE}, armhole 16, front neck 6, delivery Friday, total 1000`);
  await say("mudinjichu");
  expect((await say("sari")).show).toBe("Save aachu.");
  // second order
  st = (await startSession(ctx, PRIYA)).state;
  const latest = async () => (await ctx.repo.latestMeasurement(st.session?.customerId ?? (await ctx.repo.findCustomerByPhone("9876543210"))!.id, "blouse"))!;
  return { ctx, say, latest, get s() { return st.session!; } };
}

describe("skipped fields stay blank; old value only on 'same'", () => {
  it("vidunga leaves it blank, shows the old value as a suggestion, and saves it blank", async () => {
    const t = await returning();
    expect(t.s.previous?.armhole).toBe(16);
    await t.say(`chest 35, ${CORE}, armhole 40`);
    const r = await t.say("vidunga");
    expect(r.say).toBeUndefined();
    expect(t.s.fields.armhole).toBeUndefined();
    const draft = t.s.log[t.s.log.length - 1];
    expect(draft.rows).toContainEqual(["Armhole", "blank (last time 16)"]);
    await t.say("delivery Friday, total 1200");
    await t.say("mudinjichu");
    expect((await t.say("sari")).show).toBe("Save aachu.");
    const m = await t.latest();
    expect(m.version).toBe(2);
    expect(m.fields.armhole).toBeUndefined(); // not silently filled from version 1
    expect(m.fields.chest).toBe(35);
    expect(m.fields.frontNeck).toBe(6); // optional fields never mentioned still carry over
  });

  it("left blank at save is not filled either", async () => {
    const t = await returning();
    await t.say(`chest 35, ${CORE}, armhole 40, delivery Friday, total 1200`);
    await t.say("mudinjichu");
    const r = await t.say("mudinjichu");
    expect(r.say).toMatch(/^Armhole blank\. /);
    await t.say("sari");
    expect((await t.latest()).fields.armhole).toBeUndefined();
  });

  it("'same' after skipping uses the old value", async () => {
    const t = await returning();
    await t.say("armhole 40");
    await t.say("vidunga");
    const r = await t.say("same");
    expect(r.say).toBeUndefined();
    expect(t.s.fields.armhole).toEqual({ value: 16, status: "ok" });
    expect(t.s.skipped).toEqual([]);
    await t.say(`chest 35, ${CORE}, delivery Friday, total 1200`);
    await t.say("mudinjichu");
    await t.say("sari");
    expect((await t.latest()).fields.armhole).toBe(16);
  });

  it("'pazhaya alavu' answers the flag question", async () => {
    const t = await returning();
    await t.say("shoulder 140");
    await t.say("pazhaya alavu");
    expect(t.s.fields.shoulder).toEqual({ value: 14, status: "ok" });
    expect(t.s.awaiting).toBeUndefined();
  });

  it("'waist same' names the field", async () => {
    const t = await returning();
    await t.say("waist same");
    expect(t.s.fields.waist).toEqual({ value: 29, status: "ok" });
  });

  it("'same' at the save question uses the old value and continues", async () => {
    const t = await returning();
    await t.say(`chest 35, ${CORE}, armhole 40, delivery Friday, total 1200`);
    await t.say("mudinjichu");
    const r = await t.say("same");
    expect(t.s.fields.armhole).toEqual({ value: 16, status: "ok" });
    expect(r.say).toBe("Priya, blouse, Friday delivery, advance 0, balance 1200. Sariya?");
  });

  it("a missing core field at save: 'same' fills it from last time", async () => {
    const t = await returning();
    await t.say("length 15, chest 35, waist 29, sleeve 10, delivery Friday, total 1200");
    let r = await t.say("mudinjichu");
    expect(r.say).toBe("Shoulder alavu sollunga. Pazhaya alavu venumna 'same' sollunga.");
    r = await t.say("same");
    expect(t.s.fields.shoulder).toEqual({ value: 14, status: "ok" });
    expect(r.say).toBe("Priya, blouse, Friday delivery, advance 0, balance 1200. Sariya?");
  });

  it("no old value: says so and changes nothing", async () => {
    const t = await returning();
    await t.say("sleeve round 40"); // out of range, flagged
    const r = await t.say("same");
    expect(r.show).toBe("Sleeve round pazhaya alavu illa.");
    expect(t.s.fields.sleeveRound?.status).toBe("check");
  });
});
