// Deterministic Tanglish parser: transcript -> ordered events. Runs on-device (works offline).
import { parseDateAt, isDateStartWord } from "./dates";
import { parseNumberAt } from "./numbers";
import { tamilToRoman } from "./tamil";
import { NumericField, Target, TextField } from "./types";

export type ParseEvent =
  | { t: "num"; target: Target; value: number; options?: number[] }
  | { t: "orphanNumber"; value: number; word?: string }
  | { t: "text"; field: TextField; value: string }
  | { t: "fieldOnly"; field: NumericField }
  | { t: "delivery"; iso: string }
  | { t: "garment"; value: string }
  | { t: "save" }
  | { t: "yes" }
  | { t: "no" }
  | { t: "cancel" }
  | { t: "skip" }
  /** "thappu": undo the last change. */
  | { t: "undo" }
  | { t: "same"; field?: NumericField }
  /** A fraction said on its own ("arai") with no field before it in this utterance. */
  | { t: "fraction"; value: number };

type Kind =
  | { k: "field"; v: NumericField }
  | { k: "money"; v: "advance" | "total" }
  | { k: "neck"; v: string }
  | { k: "sleeveStyle"; v: string }
  | { k: "fabric"; v: string }
  | { k: "fitMod"; v: string }
  | { k: "fit"; v: string }
  | { k: "garment"; v: string }
  | { k: "correction" }
  | { k: "save" }
  | { k: "yes" }
  | { k: "cancel" }
  | { k: "skip" }
  | { k: "undo" }
  | { k: "same" }
  | { k: "delivery" }
  | { k: "note" }
  | { k: "alt" }
  | { k: "filler" };

const FRACTION_WORD = /^(arai|ara|kaal|kal|mukkal|mukal|mukkaal|mukaal|araai|half|quarter)$/;

const P: [string, Kind][] = [];
const add = (phrases: string[], kind: Kind) => phrases.forEach((p) => P.push([p, kind]));

add(["blouse length", "full length", "length", "neelam", "height"], { k: "field", v: "length" });
add(["chest round", "chest", "bust", "maarbu", "marbu", "malbo", "maalbo"], { k: "field", v: "chest" }); // malbo, maalbo: Sarvam, voice test
add(["waist round", "waist", "idupu", "iduppu", "waste", "iruppu", "west"], { k: "field", v: "waist" }); // "waste", "iruppu", "west": Sarvam's spellings in testing (west: Tanglish diagnosis 2026-12-05)
add(["shoulder", "tholpattai", "thol"], { k: "field", v: "shoulder" });
add(["sleeve length", "kai neelam", "sleeve", "sleeves", "kai", "cleve", "cleave"], { k: "field", v: "sleeveLength" }); // cleve, cleave: Sarvam, voice test
add(["sleeve round", "arm round", "kai suthu", "kai round", "sleeve width", "bicep"], { k: "field", v: "sleeveRound" });
add(["armhole", "arm hole", "kakkam", "akkul"], { k: "field", v: "armhole" });
add(["front neck depth", "front neck", "front depth", "munn kazhuthu", "mun kazhuthu", "munkazhuthu", "front"], { k: "field", v: "frontNeck" }); // munkazhuthu: Sarvam, voice test
add(["back neck depth", "back neck", "back depth", "pin kazhuthu", "back"], { k: "field", v: "backNeck" });

for (const s of ["boat", "round", "v", "square", "high", "collar", "sweetheart", "u", "deep", "halter", "keyhole"]) {
  add([`${s} neck`, `neck ${s}`], { k: "neck", v: s });
}
add(["boat", "sweetheart", "halter", "keyhole"], { k: "neck", v: "" });

add(["three quarter sleeve", "3/4 sleeve"], { k: "sleeveStyle", v: "three-quarter" });
add(["elbow"], { k: "sleeveStyle", v: "elbow" });
add(["sleeveless"], { k: "sleeveStyle", v: "sleeveless" });
add(["puff"], { k: "sleeveStyle", v: "puff" });
add(["cap sleeve"], { k: "sleeveStyle", v: "cap" });
add(["short sleeve"], { k: "sleeveStyle", v: "short" });
add(["full sleeve", "long sleeve"], { k: "sleeveStyle", v: "full" });

for (const f of ["cotton", "silk", "polyester", "georgette", "chiffon", "linen", "synthetic", "net", "velvet", "crepe", "rayon", "organza", "khadi", "satin"]) {
  add([f], { k: "fabric", v: f });
}
add(["pattu"], { k: "fabric", v: "silk" });

add(["konjam", "slightly", "little", "kொஞ்சம்", "lightly", "koncham"], { k: "fitMod", v: "slightly" });
add(["romba", "very", "too"], { k: "fitMod", v: "very" });
add(["loose", "lose", "lūz"], { k: "fit", v: "loose" });
add(["tight", "tite", "fitting"], { k: "fit", v: "tight" });
add(["regular fit", "normal fit", "perfect fit", "regular"], { k: "fit", v: "regular" });

for (const g of ["blouse", "kurti", "salwar", "lehenga", "frock", "nighty", "shirt"]) add([g], { k: "garment", v: g });
add(["chudi", "churidar", "chudidhar", "chudithar"], { k: "garment", v: "churidar" });
add(["kurta"], { k: "garment", v: "kurti" });
add(["pavadai", "paavadai", "skirt"], { k: "garment", v: "pavadai" });
add(["pant", "pants"], { k: "garment", v: "pant" });

add(["illa", "illai", "no", "wait", "maathu", "maaththu", "mathu", "change", "sorry", "alla", "ille", "ila", "ilath", "ilaiyam", "matrum", "mattu", "matru"], { k: "correction" }); // ila..matru: Sarvam, voice test 2026-11-29
add(["mudinjichu", "mudinjuchu", "mudinjiduchu", "mudinjidichu", "mudinjiruchu", "mudinjidhu", "mudinjathu", "mudinchu", "mudichachu", "done", "save", "save pannu", "finish"], { k: "save" });
// "Finish and go to save", as the shop asked (2026-11-30). Counted only alone or at the end of a sentence (see below).
add(["save pannunga", "mudichitten", "over", "that's all", "thats all", "avlo thaan"], { k: "save" });
add(["sari", "seri", "correct", "aamaa", "aama", "ama", "aam", "yes", "yeah"], { k: "yes" });
add(["vidunga", "vidungo", "viduga", "vidu", "vittudunga", "vittudu", "skip", "leave it", "blank"], { k: "skip" });
add(["pazhaya alavu", "pazhaiya alavu", "palaya alavu", "pazhaya", "pazhaiya", "palaya", "old measurement", "old alavu", "same"], { k: "same" });
add(["thappu", "undo"], { k: "undo" }); // only the word the shop asked for; no guessed variants
add(["venaam", "vendam", "venam", "vendaam", "cancel"], { k: "cancel" });
add(["delivery", "deliver", "kudukkanum", "trial date"], { k: "delivery" });
add(["advance", "munpanam", "adv", "paid"], { k: "money", v: "advance" });
add(["total", "motham", "mottham", "rate", "amount", "price", "charge", "kooli"], { k: "money", v: "total" });
add(["note", "notes", "kurippu"], { k: "note" });
add(["aa", "or", "illana", "illanna", "ah"], { k: "alt" });
add(
  ["inch", "inches", "inchu", "um", "umm", "uh", "ok", "okay", "and", "is", "the", "then", "aprom", "apram", "next", "rs", "rupees", "rupee", "ku", "la", "vandhu", "measurement", "alavu", "madam", "amma", "akka", "sir", "ji"],
  { k: "filler" },
);

// Longest phrases first.
const PHRASES = P.map(([p, kind]) => ({ words: p.split(" "), kind })).sort((a, b) => b.words.length - a.words.length);

export const VOCAB = new Set(P.flatMap(([p]) => p.split(" ")));

export function tokenize(text: string): string[] {
  return tamilToRoman(text) // Tamil script (Chrome's ta-IN recogniser, or typed Tamil) -> the romanised words below
    .toLowerCase()
    .replace(/[’‘]/g, "'") // "that’s all" from speech engines -> "that's all"
    .replace(/₹\s*/g, " ")
    .replace(/(\d{4})[-_](\d{2})[-_](\d{2})/g, "$1_$2_$3")
    .replace(/(\d),(\d{3})/g, "$1$2")
    .replace(/(\d)\s*\/\s*(\d)/g, "$1/$2")
    .replace(/(\d)(st|nd|rd|th)\b/g, "$1$2")
    .replace(/[,!?;:"“”()…]/g, " ")
    .replace(/\.{2,}/g, " ")
    .replace(/(\d)\.(?!\d)/g, "$1 ")
    .replace(/([^\d])\.(?!\d)/g, "$1 ")
    .replace(/(\d)-(?=[a-z])/g, "$1 ")
    .replace(/-/g, " ")
    .split(/\s+/)
    .map((t) => t.replace(/^\.+|\.+$/g, ""))
    .filter(Boolean);
}

function matchPhrase(tokens: string[], i: number) {
  for (const p of PHRASES) {
    if (p.words.every((w, k) => tokens[i + k] === w)) return p;
  }
  return null;
}

export interface ParseResult {
  events: ParseEvent[];
  /** Words not in the vocabulary (possible names / unknown field names). */
  unknownWords: string[];
  tokens: string[];
}

export function parseUtterance(text: string, today: Date): ParseResult {
  const tokens = tokenize(text);
  const events: ParseEvent[] = [];
  const unknownWords: string[] = [];
  let cur: Target | null = null;
  let lastAssigned: Target | null = null;
  let correction = false;
  let deliveryCtx = false;
  let fitMod = "";
  let lastNumEnd = -1; // token index right after the previous number
  let altSinceLastNum = false;
  let unknownBeforeNum: string | undefined;

  let i = 0;
  while (i < tokens.length) {
    const tok = tokens[i];

    // Dates: after "delivery", or a weekday/today/tomorrow word anywhere.
    if (deliveryCtx || isDateStartWord(tok) || /^\d{4}_\d{2}_\d{2}$/.test(tok)) {
      const d = parseDateAt(tokens, i, today, deliveryCtx);
      if (d) {
        events.push({ t: "delivery", iso: d.iso });
        deliveryCtx = false;
        i += d.len;
        continue;
      }
    }

    const ph = matchPhrase(tokens, i);
    // Numbers (a fraction word like "arai" also parses as a number).
    // "sleeve length then mukkaal": Sarvam heard "ten" as "then" (Tanglish diagnosis 2026-12-05). Read as ten only
    // right after a field name with no value yet and right before a fraction word.
    const thenTen = tok === "then" && FRACTION_WORD.test(tokens[i + 1] ?? "") && events.at(-1)?.t === "fieldOnly";
    const num = thenTen
      ? parseNumberAt([...tokens.slice(0, i), "ten", ...tokens.slice(i + 1)], i)
      : ph && ph.kind.k !== "alt" && !FRACTION_WORD.test(tok) ? null : parseNumberAt(tokens, i);
    if (num) {
      const value = num.value;
      const target: Target | null = cur ?? (correction ? lastAssigned : null);
      const prev = events[events.length - 1];
      const adjacent = lastNumEnd === i || altSinceLastNum;
      if (
        target &&
        !correction &&
        prev &&
        prev.t === "num" &&
        prev.target === target &&
        adjacent &&
        prev.value !== value
      ) {
        // "chest 34 44" or "34-aa 44-aa" -> ambiguous, ask.
        prev.options = [...(prev.options ?? [prev.value]), value];
      } else if (target) {
        events.push({ t: "num", target, value });
        lastAssigned = target;
      } else if (value < 1 && FRACTION_WORD.test(tok)) {
        events.push({ t: "fraction", value });
      } else {
        events.push({ t: "orphanNumber", value, word: unknownBeforeNum });
      }
      correction = false;
      altSinceLastNum = false;
      unknownBeforeNum = undefined;
      i += num.len;
      lastNumEnd = i;
      continue;
    }

    if (!ph) {
      // Unknown word: possible name or unknown field. Breaks the current field context.
      if (/^[a-z஀-௿]+$/.test(tok)) unknownWords.push(tok);
      unknownBeforeNum = tok;
      cur = null;
      i++;
      continue;
    }

    const kind = ph.kind;
    const n = ph.words.length;
    if (kind.k !== "alt") altSinceLastNum = false;
    if (kind.k !== "filler" && kind.k !== "alt") unknownBeforeNum = undefined;
    switch (kind.k) {
      case "field":
        cur = kind.v;
        deliveryCtx = false;
        events.push({ t: "fieldOnly", field: kind.v });
        break;
      case "money":
        cur = kind.v;
        deliveryCtx = false;
        break;
      case "neck":
        events.push({ t: "text", field: "neckStyle", value: kind.v || ph.words[0] });
        cur = null;
        break;
      case "sleeveStyle":
        events.push({ t: "text", field: "sleeveStyle", value: kind.v });
        break;
      case "fabric":
        events.push({ t: "text", field: "fabric", value: kind.v });
        cur = null;
        break;
      case "fitMod":
        fitMod = kind.v;
        break;
      case "fit":
        events.push({ t: "text", field: "fit", value: fitMod ? `${fitMod} ${kind.v}` : kind.v });
        fitMod = "";
        cur = null;
        break;
      case "garment":
        events.push({ t: "garment", value: kind.v });
        cur = null;
        break;
      case "correction":
        correction = true;
        events.push({ t: "no" });
        break;
      case "save":
        events.push({ t: "save" });
        break;
      case "yes":
        events.push({ t: "yes" });
        break;
      case "cancel":
        events.push({ t: "cancel" });
        break;
      case "skip":
        events.push({ t: "skip" });
        break;
      case "undo":
        events.push({ t: "undo" });
        break;
      case "same":
        events.push(cur && cur !== "advance" && cur !== "total" ? { t: "same", field: cur } : { t: "same" });
        cur = null;
        break;
      case "delivery":
        deliveryCtx = true;
        cur = null;
        break;
      case "note": {
        const rest = tokens.slice(i + n).join(" ");
        if (rest) events.push({ t: "text", field: "notes", value: rest });
        i = tokens.length;
        continue;
      }
      case "alt":
        altSinceLastNum = lastNumEnd === i;
        break;
      case "filler":
        if (lastNumEnd === i) lastNumEnd = i + n; // "34 inch 44" still adjacent
        break;
    }
    i += n;
  }
  // "Finish and save" words count only on their own or at the end: never when a measurement, amount, style, date or
  // fraction follows them in the same sentence ("done, waist 28" is not a save).
  const AFTER_SAVE_BLOCKS = new Set<ParseEvent["t"]>(["num", "orphanNumber", "text", "fieldOnly", "fraction", "delivery", "same"]);
  const kept = events.filter((e, i) => e.t !== "save" || !events.slice(i + 1).some((x) => AFTER_SAVE_BLOCKS.has(x.t)));
  return { events: kept, unknownWords, tokens };
}

/** Words likely to be a customer's name: unknown words, title-cased. */
export function extractName(unknownWords: string[]): string | undefined {
  const skip = new Set(["enna", "evvalavu", "edukkalama", "order", "ready", "delivered", "new", "pudhu", "customer", "peyar", "per", "name", "innaiku", "today", "trial", "after", "ku", "oda", "kitta", "ready-aa", "aachu", "aagidichu", "mudinjidichu"]);
  const words = unknownWords.filter((w) => !skip.has(w) && /^[a-z]+$/.test(w));
  if (!words.length) return undefined;
  return words
    .slice(0, 2)
    .map((w) => w[0].toUpperCase() + w.slice(1))
    .join(" ");
}

export const CANNED = {
  puriyala: "Puriyala, thirumba sollunga",
  whichField: "Idhu endha alavu?",
  askName: "Customer per enna?",
  nameFirst: "Mudhalla customer per sollunga.",
  askPhone: "Phone number type pannunga.",
  badPhone: "Phone number sariya illa. 10 digit number type pannunga.",
  deliveryQ: "Delivery date enna?",
  totalQ: "Total evvalavu?",
  measureQ: "Alavu edhuvum illa. Alavu sollunga.",
  cancelQ: "Draft cancel pannalama?",
  cancelled: "Sari, draft cancel aachu.",
  notSaved: "Save pannala. Enna maathanum?",
};
