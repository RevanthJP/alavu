// Voice test: 100 realistic tailor utterances and a scorer for any transcript of them.
// The scorer runs the transcript through the app's own parser (and its Home-shortcut detector), so it measures
// the whole speech -> words -> fields path. Expected facts are written by hand; tests/voicetest.test.ts checks that
// each clean text produces exactly them.
import { factsOf } from "./accuracy";
import { parseUtterance } from "./parse";
import { detectGlobal, isTodayQuery } from "./engine";

export type Category = "numbers" | "tamil-numbers" | "fractions" | "corrections" | "tamil-fields" | "design" | "order" | "home" | "commands";

export interface Utterance {
  id: number;
  text: string;      // what the voice says (Tanglish, as a tailor would say it)
  cat: Category;
  expect: string[];  // facts, e.g. "chest=34.5", "fabric=cotton", "cmd:save", "intent:newOrder:priya"
}

const U = (cat: Category, text: string, ...expect: string[]) => ({ cat, text, expect });

const LIST: Omit<Utterance, "id">[] = [
  // English numbers (digits / English words)
  U("numbers", "chest 36", "chest=36"),
  U("numbers", "waist 30", "waist=30"),
  U("numbers", "length 15, shoulder 14", "length=15", "shoulder=14"),
  U("numbers", "sleeve 11", "sleeveLength=11"),
  U("numbers", "armhole 17", "armhole=17"),
  U("numbers", "chest thirty eight", "chest=38"),
  U("numbers", "waist thirty two, length sixteen", "waist=32", "length=16"),
  U("numbers", "front neck 8, back neck 10", "frontNeck=8", "backNeck=10"),
  U("numbers", "sleeve round 12", "sleeveRound=12"),
  U("numbers", "shoulder thirteen", "shoulder=13"),
  U("numbers", "chest 40, waist 34", "chest=40", "waist=34"),
  U("numbers", "length fourteen", "length=14"),
  // Tamil numbers
  U("tamil-numbers", "chest muppathi aaru", "chest=36"),
  U("tamil-numbers", "waist irupathi ettu", "waist=28"),
  U("tamil-numbers", "length pathinanju", "length=15"),
  U("tamil-numbers", "shoulder pathinaalu", "shoulder=14"),
  U("tamil-numbers", "sleeve pannendu", "sleeveLength=12"),
  U("tamil-numbers", "armhole pathinaaru", "armhole=16"),
  U("tamil-numbers", "chest muppathi naalu, waist muppathu", "chest=34", "waist=30"),
  U("tamil-numbers", "front neck ettu", "frontNeck=8"),
  U("tamil-numbers", "back neck pathu", "backNeck=10"),
  U("tamil-numbers", "chest naarpathu", "chest=40"),
  U("tamil-numbers", "waist irupathi onbathu", "waist=29"),
  U("tamil-numbers", "sleeve round pathinonnu", "sleeveRound=11"),
  // Fractions
  U("fractions", "chest 34 arai", "chest=34.5"),
  U("fractions", "length 15 kaal", "length=15.25"),
  U("fractions", "sleeve 10 mukkal", "sleeveLength=10.75"),
  U("fractions", "waist 28 arai", "waist=28.5"),
  U("fractions", "shoulder 13 mukkal", "shoulder=13.75"),
  U("fractions", "front neck 7 arai", "frontNeck=7.5"),
  U("fractions", "back neck 9 kaal", "backNeck=9.25"),
  U("fractions", "armhole 16 arai", "armhole=16.5"),
  U("fractions", "chest muppathi aaru arai", "chest=36.5"),
  U("fractions", "waist irupathi ezhu kaal", "waist=27.25"),
  U("fractions", "sleeve round 11 mukkal", "sleeveRound=11.75"),
  U("fractions", "length fifteen and a half", "length=15.5"),
  U("fractions", "chest 38 and a half", "chest=38.5"),
  U("fractions", "shoulder pathinaalu arai", "shoulder=14.5"),
  // Corrections (illa / maathu) and undo (thappu)
  U("corrections", "waist 28, illa 29", "waist=29"),
  U("corrections", "chest 34, illa 35", "chest=35"),
  U("corrections", "shoulder 13, illa 14 arai", "shoulder=14.5"),
  U("corrections", "length 16, maathu, 15", "length=15"),
  U("corrections", "sleeve 10, illa illa 11", "sleeveLength=11"),
  U("corrections", "armhole 15 arai, maathu 16", "armhole=16"),
  U("corrections", "front neck 8, sorry 7", "frontNeck=7"),
  U("corrections", "waist muppathu, illa irupathi onbathu", "waist=29"),
  U("corrections", "thappu", "cmd:undo"),
  U("corrections", "adhu thappu", "cmd:undo"),
  U("corrections", "back neck 11, illa 10 arai", "backNeck=10.5"),
  U("corrections", "chest 36 kaal, maathu 36 arai", "chest=36.5"),
  // Tamil field names
  U("tamil-fields", "maarbu 34", "chest=34"),
  U("tamil-fields", "iduppu 29", "waist=29"),
  U("tamil-fields", "thol 14", "shoulder=14"),
  U("tamil-fields", "neelam 15", "length=15"),
  U("tamil-fields", "kai neelam 10 arai", "sleeveLength=10.5"),
  U("tamil-fields", "akkul 16", "armhole=16"),
  U("tamil-fields", "mun kazhuthu 7", "frontNeck=7"),
  U("tamil-fields", "pin kazhuthu 9 arai", "backNeck=9.5"),
  // Design notes
  U("design", "boat neck, cotton", "neckStyle=boat", "fabric=cotton"),
  U("design", "konjam loose", "fit=slightly loose"),
  U("design", "puff sleeve", "sleeveStyle=puff"),
  U("design", "silk, sweetheart neck", "fabric=silk", "neckStyle=sweetheart"),
  U("design", "elbow sleeve, romba tight", "sleeveStyle=elbow", "fit=very tight"),
  U("design", "pattu, halter neck", "fabric=silk", "neckStyle=halter"),
  U("design", "sleeveless, konjam tight", "sleeveStyle=sleeveless", "fit=slightly tight"),
  U("design", "keyhole neck, three quarter sleeve", "neckStyle=keyhole", "sleeveStyle=three-quarter"),
  // Order details
  U("order", "delivery Friday", "delivery"),
  U("order", "advance 500", "advance=500"),
  U("order", "total 1500", "total=1500"),
  U("order", "delivery Friday, advance 500, total 1500", "delivery", "advance=500", "total=1500"),
  U("order", "total 1200, advance 300", "total=1200", "advance=300"),
  U("order", "naalaikku delivery", "delivery"),
  U("order", "delivery Monday, total 900", "delivery", "total=900"),
  U("order", "advance 1000", "advance=1000"),
  U("order", "motham 2000", "total=2000"),
  U("order", "munpanam 700", "advance=700"),
  // Home shortcuts
  U("home", "Priya, new blouse", "intent:newOrder:priya"),
  U("home", "Lakshmi blouse alavu", "intent:newOrder:lakshmi"),
  U("home", "Kavitha order ready", "intent:ready:kavitha"),
  U("home", "Selvi delivered", "intent:delivered:selvi"),
  U("home", "Innaiku delivery enna?", "intent:today"),
  U("home", "Fathima, new blouse", "intent:newOrder:fathima"),
  U("home", "Anitha order ready", "intent:ready:anitha"),
  U("home", "Revathi delivered", "intent:delivered:revathi"),
  U("home", "Deepa pudhu blouse", "intent:newOrder:deepa"),
  U("home", "Malar blouse ready", "intent:ready:malar"),
  U("home", "today delivery enna", "intent:today"),
  U("home", "Sumathi, new blouse", "intent:newOrder:sumathi"),
  // Commands and confirmations
  U("commands", "mudinjichu", "cmd:save"),
  U("commands", "aamaa", "cmd:yes"),
  U("commands", "sari", "cmd:yes"),
  U("commands", "save pannu", "cmd:save"),
  U("commands", "vidunga", "cmd:skip"),
  U("commands", "venaam", "cmd:cancel"),
  U("commands", "pazhaya alavu", "cmd:same"),
  U("commands", "aama, sari", "cmd:yes"),
  U("commands", "done", "cmd:save"),
  U("commands", "skip", "cmd:skip"),
  U("commands", "same", "cmd:same"),
  U("commands", "yes", "cmd:yes"),
];

export const UTTERANCES: Utterance[] = LIST.map((u, i) => ({ id: i + 1, ...u }));

/** Facts in a transcript: fields, amounts, style words, delivery, commands, and Home shortcuts. */
export function voiceFacts(text: string, today = new Date()): string[] {
  const out = new Set(factsOf(text, today));
  const p = parseUtterance(text, today);
  if (p.events.some((e) => e.t === "same")) out.add("cmd:same");
  if (isTodayQuery(p)) out.add("intent:today");
  const g = detectGlobal(p);
  if (g && (g.k === "newOrder" || g.k === "ready" || g.k === "delivered")) out.add(`intent:${g.k}:${g.name.toLowerCase()}`);
  return [...out];
}

export interface Scored {
  expected: string[];
  got: string[];
  correct: number;
}

/** Field-level score: how many of the expected facts the transcript produced. */
export function scoreTranscript(u: Utterance, transcript: string, today = new Date()): Scored {
  const got = voiceFacts(transcript, today);
  return { expected: u.expect, got, correct: u.expect.filter((f) => got.includes(f)).length };
}
