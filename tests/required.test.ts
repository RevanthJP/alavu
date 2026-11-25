import { describe, expect, it } from "vitest";
import { Ctx, EngineState, handle, Result, startSession } from "@/lib/engine";
import { makeRepo, memoryStore } from "@/lib/repo";
import { toSpoken } from "@/lib/spoken";
import { CORE_FIELDS } from "@/lib/types";

const TODAY = new Date(2026, 10, 24);

async function session(confidence?: number) {
  let n = 0;
  const repo = makeRepo(memoryStore());
  const ctx: Ctx = { repo, today: TODAY, newId: () => `id${++n}` };
  let st: EngineState = (await startSession(ctx, { id: "c1", name: "Priya", phone: "9876543210", consent: false, at: "" })).state;
  const say = async (t: string, conf = confidence): Promise<Result> => {
    const r = await handle(st, t, { ...ctx, confidence: conf });
    st = r.state;
    return r;
  };
  return { repo, say, get s() { return st.session!; } };
}

describe("core fields are required (change 2)", () => {
  it("core = chest, waist, shoulder, length, sleeve length", () => {
    expect([...CORE_FIELDS].sort()).toEqual(["chest", "length", "shoulder", "sleeveLength", "waist"]);
  });

  it("at save, asks for each missing one by name and doesn't save until all are filled", async () => {
    const t = await session();
    await t.say("chest 34, delivery Friday, total 1000");
    let r = await t.say("mudinjichu");
    expect(r.say).toBe("Waist alavu sollunga.");
    r = await t.say("29");
    expect(r.say).toBe("Shoulder alavu sollunga.");
    r = await t.say("14");
    expect(r.say).toBe("Length alavu sollunga.");
    r = await t.say("mudinjichu"); // asking again to save doesn't skip it
    expect(r.say).toBe("Length alavu sollunga.");
    r = await t.say("15");
    expect(r.say).toBe("Sleeve length alavu sollunga.");
    r = await t.say("10 arai");
    expect(r.say).toBe("Priya, blouse, Friday delivery, advance 0, balance 1000. Sariya?");
    expect(await t.repo.orders()).toEqual([]);
    expect((await t.say("sari")).show).toBe("Save aachu.");
    expect((await t.repo.measurements((await t.repo.customers())[0].id))[0].fields).toMatchObject({
      chest: 34, waist: 29, shoulder: 14, length: 15, sleeveLength: 10.5,
    });
  });

  it("'vidunga' does not skip a core field", async () => {
    const t = await session();
    await t.say("chest 34, waist 29, length 15, sleeve 10, delivery Friday, total 1000");
    await t.say("mudinjichu");
    let r = await t.say("vidunga");
    expect(r.say).toBe("Shoulder kandippa venum. Shoulder alavu sollunga.");
    r = await t.say("vidunga");
    expect(r.say).toBe("Shoulder kandippa venum. Shoulder alavu sollunga.");
    expect(t.s.awaiting).toEqual({ k: "field", field: "shoulder" });
    expect(await t.repo.orders()).toEqual([]);
    r = await t.say("14");
    expect(r.say).toMatch(/Sariya\?$/);
  });

  it("'vidunga' on a flagged core value is refused and the flag stays", async () => {
    const t = await session();
    await t.say("shoulder 140");
    const r = await t.say("vidunga");
    expect(r.say).toBe("Shoulder kandippa venum. Shoulder alavu sollunga.");
    expect(t.s.fields.shoulder).toMatchObject({ value: 140, status: "check" });
  });

  it("a flagged core value is asked again at every save, never left blank", async () => {
    const t = await session();
    await t.say("chest 34, waist 29, length 15, sleeve 10, shoulder 140, delivery Friday, total 1000");
    for (let i = 0; i < 3; i++) expect((await t.say("mudinjichu")).say).toBe("Shoulder 140-aa? Romba adhigama irukku. 14-aa?");
    expect(t.s.skipped ?? []).toEqual([]);
  });

  it("optional fields can still be skipped with 'vidunga'", async () => {
    const t = await session();
    await t.say("armhole 40");
    expect((await t.say("vidunga")).say).toBeUndefined();
  });
});

describe("out-of-range values: suggest the tenth (change 2)", () => {
  it("'shoulder 140' suggests 14; 'aamaa' accepts it", async () => {
    const t = await session();
    let r = await t.say("shoulder 140");
    expect(r.say).toBe("Shoulder 140-aa? Romba adhigama irukku. 14-aa?");
    expect(t.s.fields.shoulder).toEqual({ value: 140, status: "check", suggest: 14 });
    expect(t.s.log.at(-1)?.rows).toContainEqual(["Shoulder", "140 ?"]);
    r = await t.say("aamaa");
    expect(r.say).toBeUndefined();
    expect(t.s.fields.shoulder).toEqual({ value: 14, status: "ok" });
    expect(t.s.awaiting).toBeUndefined();
  });

  it("'sari' accepts it too, and a quarter-inch tenth is kept (145 -> 14.5)", async () => {
    const t = await session();
    await t.say("shoulder 145");
    await t.say("sari");
    expect(t.s.fields.shoulder).toEqual({ value: 14.5, status: "ok" });
  });

  it("'illa' asks again; the next number is used", async () => {
    const t = await session();
    await t.say("shoulder 140");
    let r = await t.say("illa");
    expect(r.say).toBe("Shoulder thirumba sollunga.");
    r = await t.say("15");
    expect(t.s.fields.shoulder).toEqual({ value: 15, status: "ok" });
  });

  it("a new number instead of yes replaces it", async () => {
    const t = await session();
    await t.say("shoulder 140");
    await t.say("13 arai");
    expect(t.s.fields.shoulder).toEqual({ value: 13.5, status: "ok" });
  });

  it("'mudinjichu' is not taken as a yes to the suggestion", async () => {
    const t = await session();
    await t.say("chest 34, waist 29, length 15, sleeve 10, shoulder 140");
    const r = await t.say("mudinjichu");
    expect(r.say).toBe("Shoulder 140-aa? Romba adhigama irukku. 14-aa?");
    expect(t.s.fields.shoulder?.status).toBe("check");
  });

  it("a yes at the save question accepts the suggestion and saving continues", async () => {
    const t = await session();
    await t.say("chest 34, waist 29, length 15, sleeve 10, shoulder 140, delivery Friday, total 1000");
    await t.say("mudinjichu");
    const r = await t.say("aamaa");
    expect(t.s.fields.shoulder).toEqual({ value: 14, status: "ok" });
    expect(r.say).toBe("Priya, blouse, Friday delivery, advance 0, balance 1000. Sariya?");
  });

  it("no tenth in range: 'thirumba sollunga' (optional fields add 'illa vidunga')", async () => {
    const t = await session();
    expect((await t.say("chest 80")).say).toBe("Chest thirumba sollunga.");
    expect(t.s.fields.chest).toEqual({ value: 80, status: "check" });
    expect((await t.say("armhole 40")).say).toBe("Armhole thirumba sollunga, illa vidunga.");
    expect((await t.say("armhole 160")).say).toBe("Armhole 160-aa? Romba adhigama irukku. 16-aa?");
  });

  it("an in-range value is never questioned", async () => {
    const t = await session();
    expect((await t.say("shoulder 14")).say).toBeUndefined();
  });

  it("a yes confirms a value that was heard unclearly ('Chest 34-aa?')", async () => {
    const t = await session(0.4);
    expect((await t.say("chest 34")).say).toBe("Chest 34-aa?");
    await t.say("sari", 0.9);
    expect(t.s.fields.chest).toEqual({ value: 34, status: "ok" });
  });

  it("the voice: Tamil words in Tamil, the numbers and field names as they are", () => {
    expect(toSpoken("Shoulder 140-aa? Romba adhigama irukku. 14-aa?")).toBe("Shoulder 140 ஆ? ரொம்ப அதிகமா இருக்கு. 14 ஆ?");
    expect(toSpoken("Shoulder kandippa venum. Shoulder alavu sollunga.")).toBe("Shoulder கண்டிப்பா வேணும். Shoulder அளவு சொல்லுங்க.");
  });
});
