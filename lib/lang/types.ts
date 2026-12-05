// A language pack: every word Alavu recognises in one language (numbers, fractions, field names, style words,
// commands, confirmations, dates, Home words). The parser, number reader, date reader and engine know no words of
// their own; they read the active packs (lib/lang/index.ts). To add Hindi later: write lib/lang/hi.ts with this
// shape and add it to PACKS. Words are lower-case, in Latin letters, as the speech engine writes them; a pack whose
// speech engine writes its own script also gives a map from that script to Latin (`script`).
import { NumericField } from "../types";

export interface LanguagePack {
  code: string; // "en", "ta"
  name: string;
  numbers: {
    /** Whole words with their value ("fourteen": 14, "pathinaalu": 14). */
    exact: Record<string, number>;
    /** Tens matched by prefix, because they have many spellings; a unit may follow in the same word. */
    tens?: [RegExp, number][];
    /** Joining vowel between tens and a unit written as one word ("irubath-i-ettu"). */
    tensJoin?: RegExp;
    hundred?: string[];
    thousand?: string[];
    /** Fractions after a number or alone ("arai", "and a half"), longest first is not required. */
    fractions: [string[], number][];
    /** A number and "half" written as one word ("ezharaai"): the half suffixes. */
    fusedHalf?: string[];
    /** "point" for decimals ("ten point five"). */
    point?: string[];
    /** A number a speech engine wrote as another word ("then" for ten). Read as the number only right after a
     *  field name with no value and right before a fraction word ("sleeve length then mukkaal"). */
    misheard?: Record<string, string>;
  };
  fields: Partial<Record<NumericField, string[]>>;
  money: { advance: string[]; total: string[] };
  /** Neck style names: each also matches as "<name> neck" and "neck <name>". */
  neckStyles: string[];
  /** Neck styles that are unambiguous on their own, without "neck". */
  neckAlone: string[];
  sleeveStyles: Record<string, string[]>; // value -> phrases
  fabrics: Record<string, string[]>;
  fitModifiers: Record<string, string[]>; // "slightly" -> ["konjam", ...]
  fits: Record<string, string[]>; // "loose" -> [...]
  garments: Record<string, string[]>;
  commands: {
    correction: string[]; // "illa", "no": the next value replaces the last one
    save: string[]; // finish and go to save (only alone or at the end of a sentence)
    yes: string[];
    skip: string[];
    same: string[]; // the old measurement
    undo: string[];
    cancel: string[];
  };
  delivery: string[];
  note: string[];
  /** "34 aa 44": an either/or between two numbers. */
  alternative: string[];
  /** Words with no meaning of their own here ("inch", "um", "madam"). */
  fillers: string[];
  dates: {
    weekdays: Record<string, number>; // 0 = Sunday
    today: string[];
    tomorrow: string[];
    dayAfter: string[];
    /** "next Friday", "varra velli" (after "delivery") */
    next: string[];
    /** Of those, the ones that start a date anywhere in a sentence. */
    nextStartsDate?: string[];
    /** Multi-word "day after tomorrow". */
    dayAfterPhrase?: string[];
    days: string[]; // "3 days", "3 naal"
    dateWord: string[]; // "12 date", "12 thethi"
    one: string[]; // "one week", "oru vaaram"
    week: string[];
    weekdaySuffix?: string[]; // "velli kizhamai"
  };
  home: {
    newOrder: string[]; // "Priya, new blouse", "Priya blouse alavu"
    newCustomer: string[]; // "a new customer" when the name matched someone already saved
    ready: string[];
    delivered: string[];
    recall: string[]; // "Priya alavu": show her measurements
    /** "Innaiku delivery enna?": a today word plus a word starting with one of these. */
    deliveriesPrefix: string[];
    /** Unknown words that are never a customer's name. */
    notNames: string[];
  };
  /** Words sent to the speech engine as key terms (spelling hints). */
  keyterms: string[];
  /** For a language written in its own script: its words to Latin, and a letter-by-letter fallback. */
  script?: { test: RegExp; words: Record<string, string>; toLatin: (word: string) => string };
}
