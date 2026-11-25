import { describe, expect, it } from "vitest";
import { handle, startSession, EngineState, Ctx, Result } from "@/lib/engine";
import { makeRepo, memoryStore } from "@/lib/repo";

const TODAY = new Date(2026, 10, 24);

async function session() {
  let n = 0;
  const ctx: Ctx = { repo: makeRepo(memoryStore()), today: TODAY, newId: () => `id${++n}` };
  let st: EngineState = (await startSession(ctx, { id: "c1", name: "Priya", phone: "9876543210", consent: true, at: "" })).state;
  const say = async (t: string): Promise<Result> => {
    const r = await handle(st, t, ctx);
    st = r.state;
    return r;
  };
  return { say, get s() { return st.session!; } };
}

/** All core fields; they must be filled before saving. */
const CORE = "length 15, chest 34, waist 29, shoulder 14, sleeve 10";

describe("a flagged optional field never blocks the session (bug 1)", () => {
  it("mudinjichu after 'armhole 40': asks once, then leaves it blank and continues", async () => {
    const t = await session();
    let r = await t.say(`${CORE}, armhole 40`);
    expect(r.say).toBe("Armhole thirumba sollunga, illa vidunga.");
    await t.say("delivery Friday, advance 500, total 1500");
    r = await t.say("mudinjichu");
    expect(r.say).toBe("Armhole thirumba sollunga, illa vidunga.");
    r = await t.say("mudinjichu");
    expect(r.say).toBe("Armhole blank. Priya, blouse, Friday delivery, advance 500, balance 1000. Sariya?");
    expect(t.s.fields.armhole).toBeUndefined();
    r = await t.say("sari");
    expect(r.show).toBe("Save aachu.");
  });

  it("'vidunga' leaves the flagged optional field blank", async () => {
    const t = await session();
    await t.say("armhole 40");
    const r = await t.say("vidunga");
    expect(r.say).toBeUndefined();
    expect(t.s.fields.armhole).toBeUndefined();
    expect(t.s.awaiting).toBeUndefined();
  });

  it("a new value replaces the flagged one", async () => {
    const t = await session();
    await t.say("shoulder 140");
    await t.say("14");
    expect(t.s.fields.shoulder).toEqual({ value: 14, status: "ok" });
  });

  it("other fields can be given while one is flagged", async () => {
    const t = await session();
    await t.say("shoulder 140");
    await t.say("waist 29, sleeve 10 mukkal");
    expect(t.s.fields.waist).toEqual({ value: 29, status: "ok" });
    expect(t.s.fields.sleeveLength).toEqual({ value: 10.75, status: "ok" });
    expect(t.s.fields.shoulder?.status).toBe("check");
  });

  it("at save, a new answer to the question is used and saving continues", async () => {
    const t = await session();
    await t.say("length 15, chest 34, waist 29, sleeve 10, shoulder 140, delivery Friday, total 1500");
    let r = await t.say("mudinjichu");
    expect(r.say).toBe("Shoulder 140-aa? Romba adhigama irukku. 14-aa?");
    r = await t.say("14");
    expect(t.s.fields.shoulder).toEqual({ value: 14, status: "ok" });
    expect(r.say).toBe("Priya, blouse, Friday delivery, advance 0, balance 1500. Sariya?");
  });

  it("vidunga during the save question continues to the confirmation", async () => {
    const t = await session();
    await t.say(`${CORE}, armhole 40, delivery Friday, total 1500`);
    await t.say("mudinjichu");
    const r = await t.say("vidunga");
    expect(r.say).toBe("Priya, blouse, Friday delivery, advance 0, balance 1500. Sariya?");
  });
});

describe("draft table logged after each utterance (bug 2)", () => {
  it("logs field: value rows, with ? on flagged values", async () => {
    const t = await session();
    await t.say("chest 34 arai, waist 28 illa 29, shoulder 140, boat neck");
    const last = t.s.log[t.s.log.length - 1];
    expect(last.kind).toBe("draft");
    expect(last.rows).toEqual([
      ["Chest", "34.5"],
      ["Waist", "29"],
      ["Shoulder", "140 ?"],
      ["Neck", "boat"],
    ]);
  });
});
