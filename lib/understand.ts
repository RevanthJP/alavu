// Did the rule parser fully understand a transcript? If not, the LLM is asked (see lib/llm.ts).
// The Tanglish diagnosis (docs/tanglish-diagnosis.md) showed that the rules can be wrong without understanding
// *nothing*: "sleeve length then mukkaal" gave sleeve 0.75. So "not fully understood" covers more than "nothing":
// an unknown word, a value outside the field's range, a field named with no value, or a number with no field.
import { factsOf } from "./accuracy";
import { parseUtterance } from "./parse";
import { inRange, Proposal, roundQuarter, validMoney } from "./validate";
import { NUMERIC_FIELDS, NumericField } from "./types";

export type Gap = "nothing" | "unknown-word" | "out-of-range" | "field-without-value" | "number-without-field";

export interface Understanding {
  full: boolean;
  gaps: Gap[];
}

export function ruleUnderstanding(text: string, today = new Date()): Understanding {
  const p = parseUtterance(text, today);
  const gaps = new Set<Gap>();
  if (!p.events.length && /[a-z஀-௿]{2}/i.test(text)) gaps.add("nothing");
  if (p.unknownWords.length) gaps.add("unknown-word");
  p.events.forEach((e, i) => {
    if (e.t === "num" && (NUMERIC_FIELDS as readonly string[]).includes(e.target) && !inRange(e.target as NumericField, e.value)) gaps.add("out-of-range");
    // "elbow sleeve": the style word, then "sleeve" as part of it, not a field waiting for a value.
    const partOfStyle = e.t === "fieldOnly" && p.events[i - 1]?.t === "text" && (p.events[i - 1] as { field: string }).field === "sleeveStyle";
    if (e.t === "fieldOnly" && !partOfStyle && !p.events.slice(i + 1).some((n) => n.t === "num" && n.target === e.field)) gaps.add("field-without-value");
    if (e.t === "orphanNumber") gaps.add("number-without-field");
  });
  return { full: gaps.size === 0, gaps: [...gaps] };
}

export interface Checked {
  proposal: Proposal;
  /** Values the validator refused, e.g. "sleeveLength=0.75 (out of range)". */
  dropped: string[];
}

/** The validator gate: every value the LLM proposes is checked before anything can use it. */
export function checkProposal(p: Proposal): Checked {
  const dropped: string[] = [];
  const fields = p.fields.filter((f) => {
    if ((NUMERIC_FIELDS as readonly string[]).includes(f.field)) {
      if (typeof f.value !== "number" || !Number.isFinite(f.value) || !inRange(f.field as NumericField, roundQuarter(f.value))) {
        dropped.push(`${f.field}=${f.value} (out of range)`);
        return false;
      }
      f.value = roundQuarter(f.value);
      return true;
    }
    if (typeof f.value !== "string" || !f.value.trim() || f.value.length > 80) {
      dropped.push(`${f.field} (not a short text)`);
      return false;
    }
    return true;
  });
  const money = (k: "advance" | "total") => {
    const v = p[k];
    if (v === null) return null;
    if (validMoney(v)) return v;
    dropped.push(`${k}=${v} (not a valid amount)`);
    return null;
  };
  let deliveryDate = p.deliveryDate;
  if (deliveryDate !== null && !/^\d{4}-\d{2}-\d{2}$/.test(deliveryDate)) {
    dropped.push(`deliveryDate=${deliveryDate} (not a date)`);
    deliveryDate = null;
  }
  return { proposal: { ...p, fields, deliveryDate, advance: money("advance"), total: money("total") }, dropped };
}

/** Keep what the rules read right: a numeric field the rules got in range and the LLM left out is added back,
 *  so asking the LLM can only fill gaps, never lose a value. */
export function mergeWithRules(text: string, p: Proposal, today = new Date()): Proposal {
  const have = new Set(p.fields.map((f) => f.field));
  const extra = factsOf(text, today).flatMap((f) => {
    const m = /^(\w+)=([\d.]+)$/.exec(f);
    if (!m || have.has(m[1]) || !(NUMERIC_FIELDS as readonly string[]).includes(m[1])) return [];
    const v = Number(m[2]);
    return inRange(m[1] as NumericField, v) ? [{ field: m[1], value: v, confident: true }] : [];
  });
  return { ...p, fields: [...p.fields, ...extra] };
}
