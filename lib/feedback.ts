// Eyes-free feedback: which short sound to play after a step, and the big "last heard" line on Measure.
// Pure functions so they can be tested; the sounds themselves are generated in lib/beep.ts.
import { FIELD_LABELS, FieldKey, Session } from "./types";
import type { Effect } from "./engine";

export type Earcon = "tick" | "check" | "chime";

/** Fields whose entry changed between two session states (a new value, a correction, or a check flag). */
export function changedFields(before: Session | null, after: Session | null): FieldKey[] {
  if (!before || !after) return [];
  return (Object.keys(after.fields) as FieldKey[]).filter((f) => JSON.stringify(after.fields[f]) !== JSON.stringify(before.fields[f]));
}

/** Save -> chime; a value that needs checking -> two-note "check"; a value captured -> tick. */
export function earconFor(before: Session | null, after: Session | null, effects: Effect[]): Earcon | null {
  if (effects.some((e) => e.type === "saved")) return "chime";
  const changed = changedFields(before, after).filter((f) => after!.fields[f]);
  if (!changed.length) return null;
  if (changed.some((f) => after!.fields[f]!.status === "check")) return "check";
  return "tick";
}

/** 34.5 -> "34½", 10.75 -> "10¾", 15.25 -> "15¼"; text values unchanged. */
export function fmtFraction(v: number | string): string {
  if (typeof v === "string") return v;
  const whole = Math.floor(v);
  const frac = Math.round((v - whole) * 100);
  const sym = frac === 25 ? "¼" : frac === 50 ? "½" : frac === 75 ? "¾" : frac === 0 ? "" : null;
  return sym === null ? String(v) : `${whole}${sym}`;
}

/** "Chest 34½ · Waist 29" for the values just captured, "Shoulder 140?" for one that needs checking.
 *  At most the last `max` values, so the line stays big enough to read from arm's length. */
export function heardLine(before: Session | null, after: Session | null, lang: "ta" | "en", max = 2): string {
  const parts = changedFields(before, after)
    .filter((f) => after!.fields[f])
    .map((f) => {
      const e = after!.fields[f]!;
      const v = e.options ? e.options.map(fmtFraction).join(" / ") : fmtFraction(e.value);
      return `${FIELD_LABELS[f][lang]} ${v}${e.status === "check" ? "?" : ""}`;
    });
  return parts.slice(-max).join(" · ");
}

/** The field the screen should bring into view: the one being asked about, else the last one changed. */
export function focusTarget(before: Session | null, after: Session | null): FieldKey | undefined {
  if (after?.awaiting?.k === "field") return after.awaiting.field;
  const ch = changedFields(before, after).filter((f) => after!.fields[f]);
  return ch[ch.length - 1];
}
