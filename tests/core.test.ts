import { describe, expect, it } from "vitest";
import { parseNumberAt } from "@/lib/numbers";
import { parseUtterance, tokenize } from "@/lib/parse";
import { handle, startSession, chooseCustomer, EngineState, Ctx } from "@/lib/engine";
import { makeRepo, memoryStore } from "@/lib/repo";

// Monday 24 Nov 2026
const TODAY = new Date(2026, 10, 24);
const num = (s: string) => parseNumberAt(tokenize(s), 0)?.value;

describe("numbers", () => {
  it.each([
    ["34", 34], ["34 arai", 34.5], ["thirty four", 34], ["muppathu naalu", 34], ["10 mukkal", 10.75],
    ["28 kaal", 28.25], ["34 and a half", 34.5], ["fifteen hundred", 1500], ["aayirathi ainooru", 1500],
    ["one thousand five hundred", 1500], ["ainooru", 500], ["irubathu ettu", 28], ["arai", 0.5], ["34.5", 34.5],
  ])("%s -> %d", (s, v) => expect(num(s)).toBe(v));
  it("does not merge two numbers", () => expect(num("34 44")).toBe(34));
});

describe("parser", () => {
  it("handles the prompt's example", () => {
    const { events } = parseUtterance(
      "chest 34 arai... waist 28... sleeve 11, illa, elbow sleeve, 10 mukkal... boat neck, cotton, konjam loose",
      TODAY,
    );
    const nums = events.filter((e) => e.t === "num");
    expect(nums).toEqual([
      { t: "num", target: "chest", value: 34.5 },
      { t: "num", target: "waist", value: 28 },
      { t: "num", target: "sleeveLength", value: 11 },
      { t: "num", target: "sleeveLength", value: 10.75 },
    ]);
    const texts = events.filter((e) => e.t === "text").map((e) => e.t === "text" && [e.field, e.value]);
    expect(texts).toEqual([["sleeveStyle", "elbow"], ["neckStyle", "boat"], ["fabric", "cotton"], ["fit", "slightly loose"]]);
  });
  it("order details with relative date", () => {
    const { events } = parseUtterance("Delivery Friday, advance 500, total 1500", TODAY);
    expect(events).toContainEqual({ t: "delivery", iso: "2026-11-27" });
    expect(events).toContainEqual({ t: "num", target: "advance", value: 500 });
    expect(events).toContainEqual({ t: "num", target: "total", value: 1500 });
  });
  it("ambiguous numbers keep both options", () => {
    const { events } = parseUtterance("chest 34-aa 44-aa", TODAY);
    expect(events.find((e) => e.t === "num")).toMatchObject({ target: "chest", value: 34, options: [34, 44] });
  });
  it("unknown field name -> orphan number", () => {
    const { events } = parseUtterance("hip 36", TODAY);
    expect(events).toEqual([{ t: "orphanNumber", value: 36, word: "hip" }]);
  });
});

function setup() {
  let n = 0;
  const repo = makeRepo(memoryStore());
  const ctx: Ctx = { repo, today: TODAY, newId: () => `id${++n}` };
  let st: EngineState = { session: null };
  const said: (string | undefined)[] = [];
  const effects: unknown[] = [];
  const say = async (t: string) => {
    const r = await handle(st, t, ctx);
    st = r.state;
    said.push(r.say);
    effects.push(...r.effects);
    return r;
  };
  return { repo, ctx, say, said, effects, get st() { return st; }, set st(v) { st = v; } };
}

describe("engine core loop", () => {
  it("check-in -> measure -> correct -> order -> save -> recall", async () => {
    const t = setup();
    const start = await startSession(t.ctx, { name: "Priya", phone: "9876543210", consent: true });
    expect(start.say).toBeUndefined();
    t.st = start.state;

    await t.say("length 15, shoulder 14, chest 34 arai... waist 28... illa 29... sleeve 11, illa, elbow sleeve, 10 mukkal... boat neck, cotton, konjam loose");
    const f = t.st.session!.fields;
    expect(f.chest?.value).toBe(34.5);
    expect(f.waist?.value).toBe(29);
    expect(f.sleeveLength?.value).toBe(10.75);
    expect(f.fit?.value).toBe("slightly loose");

    let r = await t.say("mudinjichu");
    expect(r.show).toBe("Delivery date enna?");
    r = await t.say("Friday");
    expect(r.show).toBe("Total evvalavu?");
    r = await t.say("advance 500 total 1500");
    expect(r.say).toBe("Priya, blouse, Friday delivery, advance 500, balance 1000. Sariya?");
    expect(r.say).not.toContain("34");

    r = await t.say("hmm");
    expect(r.state.session).not.toBeNull(); // unclear -> not saved
    r = await t.say("save");
    expect(r.say).toBe("Priya, blouse, Friday delivery, advance 500, balance 1000. Sariya?");
    r = await t.say("sari");
    expect(r.show).toBe("Save aachu.");
    expect(r.state.session).toBeNull();
    const saved = r.effects[0] as { type: string; whatsapp?: { text: string } };
    expect(saved.type).toBe("saved");
    expect(saved.whatsapp?.text).toContain("Chest: 34.5");
    expect(saved.whatsapp?.text).toContain("Balance: Rs 1000");

    r = await t.say("Priya alavu?"); // with a garment word ("Priya blouse alavu") it now starts a new order
    expect(r.effects[0]).toMatchObject({ type: "recall" });

    // trial note, then fit hint on next cotton blouse
    r = await t.say("Priya waist arai inch loose");
    expect(r.effects[0]).toMatchObject({ type: "fitNote" });
    const notes = await t.repo.fitNotes(saved && (r.effects[0] as { customerId: string }).customerId);
    expect(notes[0]).toMatchObject({ adjustment: "waist 0.5 inch loose", fabric: "cotton" });

    r = await t.say("Priya order ready");
    expect(r.show).toBe("Priya blouse ready. Balance 1000.");
    expect((r.effects[0] as { whatsapp?: { text: string } }).whatsapp?.text).toBe("Your blouse is ready. Balance Rs 1000.");

    t.st = (await startSession(t.ctx, { name: "Priya", phone: "9876543210", consent: true })).state;
    r = await t.say("cotton");
    expect(r.state.session!.fitHint).toBe("Last cotton blouse: waist 0.5 inch loose after trial.");
  });

  it("asks about out-of-range, ambiguous and unknown fields; ignores chatter", async () => {
    const t = setup();
    t.st = (await startSession(t.ctx)).state;
    await t.say("Meena");
    await t.say("9876500001");
    let r = await t.say("chest 80");
    expect(r.say).toBe("Chest thirumba sollunga.");
    expect(r.state.session!.fields.chest?.status).toBe("check");
    r = await t.say("38");
    expect(r.state.session!.fields.chest).toMatchObject({ value: 38, status: "ok" });

    r = await t.say("waist 28 38");
    expect(r.say).toBe("Waist 28-aa 38-aa?");
    r = await t.say("28");
    expect(r.state.session!.fields.waist).toMatchObject({ value: 28, status: "ok" });

    r = await t.say("hip 16");
    expect(r.say).toBe("Idhu endha alavu?");
    r = await t.say("armhole");
    expect(r.state.session!.fields.armhole?.value).toBe(16);

    const before = JSON.stringify(r.state.session!.fields);
    r = await t.say("anna tea kudunga");
    expect(r.say).toBeUndefined();
    expect(JSON.stringify(r.state.session!.fields)).toBe(before);

    r = await t.say("...");
    expect(r.show).toBe("Puriyala, thirumba sollunga");

    r = await t.say("venaam");
    expect(r.say).toBe("Draft cancel pannalama?");
    r = await t.say("aamaa");
    expect(r.state.session).toBeNull();
  });

  it("same name -> asks last four digits", async () => {
    const t = setup();
    await t.repo.saveCustomer({ id: "a", name: "Priya", phone: "9000001111", whatsappConsent: false, createdAt: "1" });
    await t.repo.saveCustomer({ id: "b", name: "Priya", phone: "9000002222", whatsappConsent: false, createdAt: "2" });
    t.st = (await startSession(t.ctx)).state;
    let r = await t.say("Priya");
    expect(r.show).toBe("Endha Priya? Screen la pick pannunga.");
    r = await t.say("2222");
    expect(r.state.session!.customerId).toBe("b");
    // UI tap path too
    const t2 = setup();
    await t2.repo.saveCustomer({ id: "a", name: "Priya", phone: "9000001111", whatsappConsent: false, createdAt: "1" });
    await t2.repo.saveCustomer({ id: "b", name: "Priya", phone: "9000002222", whatsappConsent: false, createdAt: "2" });
    t2.st = (await startSession(t2.ctx)).state;
    await t2.say("Priya");
    const c = await chooseCustomer(t2.st, "a", t2.ctx);
    expect(c.state.session!.customerId).toBe("a");
  });

  it("versions measurements and today's deliveries", async () => {
    const t = setup();
    for (const [chest, who] of [["34", "9876500002"], ["35", "0002"]]) {
      t.st = (await startSession(t.ctx)).state;
      await t.say("Kavya");
      await t.say(who); // first time: phone on the pad; second time: pick the existing Kavya by last four digits
      await t.say(`length 15, shoulder 14, waist 29, sleeve 10, chest ${chest} delivery innaiku total 800 save`);
      await t.say("correct");
    }
    const cust = (await t.repo.customers())[0];
    const sets = await t.repo.measurements(cust.id);
    expect(sets.map((s) => [s.version, s.fields.chest])).toEqual([[2, 35], [1, 34]]);
    const r = await t.say("Innaiku delivery enna?");
    expect(r.show).toBe("Innaiku 2 delivery: Kavya blouse, Kavya blouse.");
  });
});

describe("practice", () => {
  it("runs the script and saves nothing", async () => {
    const t = setup();
    t.st = (await startSession(t.ctx, undefined, "practice")).state;
    for (const line of ["chest 34 arai", "waist 28 illa 29", "length 15, shoulder 14", "sleeve 10 mukkal, boat neck, cotton", "delivery Friday, advance 500, total 1500", "mudinjichu"])
      await t.say(line);
    const r = await t.say("sari");
    expect(r.effects).toEqual([{ type: "practiceDone" }]);
    expect(await t.repo.customers()).toEqual([]);
    expect(await t.repo.orders()).toEqual([]);
  });
});
