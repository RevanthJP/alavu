import { describe, expect, it } from "vitest";
import { handle, startSession, EngineState, Ctx, Result } from "@/lib/engine";
import { parseUtterance } from "@/lib/parse";
import { makeRepo, memoryStore } from "@/lib/repo";

const TODAY = new Date(2026, 10, 24);

async function session() {
  let n = 0;
  const ctx: Ctx = { repo: makeRepo(memoryStore()), today: TODAY, newId: () => `id${++n}` };
  let st: EngineState = (await startSession(ctx, { id: "c1", name: "Priya", phone: "9876543210", consent: false, at: "" })).state;
  const say = async (t: string): Promise<Result> => {
    const r = await handle(st, t, ctx);
    st = r.state;
    return r;
  };
  return { say, get s() { return st.session!; } };
}

describe("lone fractions (change 3)", () => {
  it("parser: a fraction alone is a fraction event, not an orphan number", () => {
    expect(parseUtterance("arai", TODAY).events).toEqual([{ t: "fraction", value: 0.5 }]);
    expect(parseUtterance("Arai.", TODAY).events).toEqual([{ t: "fraction", value: 0.5 }]);
    expect(parseUtterance("mukkal", TODAY).events).toEqual([{ t: "fraction", value: 0.75 }]);
    // with a field or number in the same breath it is unchanged
    expect(parseUtterance("chest 30 arai", TODAY).events).toContainEqual({ t: "num", target: "chest", value: 30.5 });
  });

  it("'chest 30' then 'arai' gives chest 30.5, silently", async () => {
    const t = await session();
    await t.say("chest 30");
    const r = await t.say("arai");
    expect(t.s.fields.chest).toEqual({ value: 30.5, status: "ok" });
    expect(r.say).toBeUndefined();
    expect(t.s.log.at(-1)?.rows).toContainEqual(["Chest", "30.5"]);
  });

  it("kaal and mukkal work too, and replace an earlier fraction", async () => {
    const t = await session();
    await t.say("waist 28");
    await t.say("kaal");
    expect(t.s.fields.waist?.value).toBe(28.25);
    await t.say("mukkal");
    expect(t.s.fields.waist?.value).toBe(28.75);
  });

  it("adds to the most recent field, not the first", async () => {
    const t = await session();
    await t.say("chest 34, waist 28");
    await t.say("arai");
    expect(t.s.fields.chest?.value).toBe(34);
    expect(t.s.fields.waist?.value).toBe(28.5);
  });

  it("no field yet in this session: asks 'Idhu endha alavu?'", async () => {
    const t = await session();
    const r = await t.say("arai");
    expect(r.say).toBe("Idhu endha alavu?");
  });

  it("result is still range-checked", async () => {
    const t = await session();
    await t.say("shoulder 20"); // max 20
    const r = await t.say("arai");
    expect(t.s.fields.shoulder).toMatchObject({ value: 20.5, status: "check" });
    expect(r.say).toBe("Shoulder thirumba sollunga.");
  });
});
