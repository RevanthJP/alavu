// "Finish and go to save" words: the same as "mudinjichu", but only on their own or at the end of a sentence.
import { describe, expect, it } from "vitest";
import { chooseGarment, Ctx, EngineState, handle, Result, startSession } from "@/lib/engine";
import { parseUtterance } from "@/lib/parse";
import { makeRepo, memoryStore } from "@/lib/repo";

const TODAY = new Date(2026, 10, 30);
const WORDS = ["save", "save pannu", "save pannunga", "mudichitten", "mudinjathu", "mudinjiduchu", "done", "finish", "over", "that's all", "avlo thaan"];
const saves = (text: string) => parseUtterance(text, TODAY).events.filter((e) => e.t === "save").length;

async function measuring() {
  let n = 0;
  const ctx: Ctx = { repo: makeRepo(memoryStore()), today: TODAY, newId: () => `id${++n}` };
  let st: EngineState = { session: null };
  const run = async (f: Result | Promise<Result>) => ((st = (await f).state), st);
  await run(startSession(ctx, { name: "Priya", phone: "9876543210", consent: true }));
  await run(chooseGarment(st, "blouse"));
  await run(handle(st, "length 15, chest 34, waist 29, shoulder 14, sleeve 10", ctx));
  return { ctx, get st() { return st; }, say: (t: string) => run(handle(st, t, ctx)) };
}

describe("finish words", () => {
  it.each(WORDS)("'%s' on its own is a save", (w) => expect(saves(w)).toBe(1));

  it.each(WORDS)("'%s' at the end of a sentence is a save, and the value before it is kept", (w) => {
    const ev = parseUtterance(`sleeve 10 mukkal, ${w}`, TODAY).events;
    expect(ev.filter((e) => e.t === "save")).toHaveLength(1);
    expect(ev).toContainEqual({ t: "num", target: "sleeveLength", value: 10.75 });
  });

  it.each(WORDS)("'%s' inside a measurement is not a save", (w) => {
    expect(saves(`${w} waist 28`)).toBe(0);
    expect(saves(`chest 34 ${w} waist 28 arai`)).toBe(0);
    expect(saves(`${w} boat neck`)).toBe(0);
  });

  it("accepts the curly apostrophe speech engines write", () => expect(saves("that’s all")).toBe(1));

  it.each(WORDS)("'%s' does exactly what 'mudinjichu' does on Measure", async (w) => {
    const a = await measuring();
    const b = await measuring();
    await a.say("mudinjichu");
    await b.say(w);
    expect(b.st.session?.stage).toBe(a.st.session?.stage);
    expect(b.st.session?.stage).toBe("details");
  });

  it("'done, waist 28' changes the waist and stays on Measure", async () => {
    const t = await measuring();
    await t.say("done, waist 28");
    expect(t.st.session?.stage).toBe("measure");
    expect(t.st.session?.fields.waist?.value).toBe(28);
  });
});
