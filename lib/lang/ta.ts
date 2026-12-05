// Tamil (Tanglish): Tamil words as tailors say them, in the Latin spellings speech engines return (Sarvam's
// translit mode), plus a map from Tamil script for engines that write Tamil letters (Chrome ta-IN, Sarvam codemix).
// Spellings marked "Sarvam" were seen in real transcripts; nothing here is a guessed variant.
import { LanguagePack } from "./types";

// Standard Tamil spellings of words the parser knows (the same words in another script, not new meanings).
const WORDS: Record<string, string> = {
  // numbers
  "ஒன்று": "onnu", "ஒண்ணு": "onnu", "ஒன்னு": "onnu",
  "இரண்டு": "rendu", "ரெண்டு": "rendu", "இரெண்டு": "rendu",
  "மூன்று": "moonu", "மூணு": "moonu",
  "நான்கு": "naalu", "நாலு": "naalu",
  "ஐந்து": "anju", "அஞ்சு": "anju",
  "ஆறு": "aaru", "ஏழு": "ezhu", "எட்டு": "ettu", "ஒன்பது": "onbathu", "பத்து": "pathu",
  "பதினொன்று": "pathinonnu", "பதினொண்ணு": "pathinonnu",
  "பன்னிரண்டு": "pannendu", "பன்னெண்டு": "pannendu", "பனிரெண்டு": "pannendu",
  "பதிமூன்று": "pathimoonu", "பதிமூணு": "pathimoonu",
  "பதினான்கு": "pathinaalu", "பதினாலு": "pathinaalu",
  "பதினைந்து": "pathinanju", "பதினஞ்சு": "pathinanju",
  "பதினாறு": "pathinaaru", "பதினேழு": "pathinezhu", "பதினெட்டு": "pathinettu", "பத்தொன்பது": "pathonbathu",
  "இருபது": "irupathu", "இருபத்தி": "irupathu", "இருபத்து": "irupathu",
  "முப்பது": "muppathu", "முப்பத்தி": "muppathu", "முப்பத்து": "muppathu",
  "நாற்பது": "naarpathu", "நாற்பத்தி": "naarpathu", "நாற்பத்து": "naarpathu",
  "ஐம்பது": "aimpathu", "ஐம்பத்தி": "aimpathu", "ஐம்பத்து": "aimpathu",
  "அறுபது": "arupathu", "எழுபது": "ezhupathu", "எண்பது": "enpathu", "தொண்ணூறு": "thonnooru",
  "நூறு": "nooru", "இருநூறு": "irunooru", "முந்நூறு": "munnooru", "நானூறு": "naanooru", "ஐநூறு": "ainooru",
  "அறுநூறு": "arunooru", "எழுநூறு": "ezhunooru", "எண்ணூறு": "ennooru",
  "ஆயிரம்": "aayiram", "ஆயிரத்து": "aayirathu", "ஆயிரத்தி": "aayirathi",
  // fractions
  "அரை": "arai", "கால்": "kaal", "முக்கால்": "mukkal",
  // field names (Tamil words)
  "நீளம்": "neelam", "மார்பு": "maarbu", "இடுப்பு": "iduppu", "தோள்": "thol", "கை": "kai",
  "அக்குள்": "akkul", "கழுத்து": "kazhuthu", "முன்": "mun", "பின்": "pin",
  // field and order words as Chrome writes the English words in Tamil letters
  "செஸ்ட்": "chest", "சேஸ்ட்": "chest", "வெயிஸ்ட்": "waist", "வேஸ்ட்": "waist", "ஷோல்டர்": "shoulder",
  "லென்த்": "length", "லெங்த்": "length", "ஸ்லீவ்": "sleeve", "ஆர்ம்ஹோல்": "armhole", "ரவுண்ட்": "round",
  "ஃப்ரண்ட்": "front", "ப்ரண்ட்": "front", "பேக்": "back", "நெக்": "neck", "டெப்த்": "depth",
  "டெலிவரி": "delivery", "அட்வான்ஸ்": "advance", "டோட்டல்": "total", "மொத்தம்": "motham", "முன்பணம்": "munpanam",
  "காட்டன்": "cotton", "சில்க்": "silk", "பட்டு": "pattu", "லூஸ்": "loose", "டைட்": "tight", "போட்": "boat",
  "ரவிக்கை": "blouse", "பிளவுஸ்": "blouse", "ப்ளவுஸ்": "blouse",
  // commands and little words
  "முடிஞ்சிச்சு": "mudinjichu", "முடிஞ்சுச்சு": "mudinjuchu", "முடிஞ்சது": "mudinjathu", "முடிந்தது": "mudinjathu",
  "சேவ்": "save", "டன்": "done",
  "சரி": "sari", "ஆமா": "aamaa", "ஆமாம்": "aamaa",
  "இல்ல": "illa", "இல்லை": "illa", "வேண்டாம்": "venaam", "வேணாம்": "venaam",
  "விடுங்க": "vidunga", "விடு": "vidu", "தப்பு": "thappu",
  "பழைய": "pazhaya", "அளவு": "alavu", "கொஞ்சம்": "konjam", "ரொம்ப": "romba",
  "இன்னைக்கு": "innaiku", "இன்று": "indru", "நாளைக்கு": "naalaikku", "நாளை": "naalai",
  "வெள்ளி": "velli", "வெள்ளிக்கிழமை": "vellikizhamai", "சனி": "sani", "திங்கள்": "thingal",
  "செவ்வாய்": "sevvai", "புதன்": "budhan", "வியாழன்": "viyazhan", "ஞாயிறு": "gnayiru",
};

// Anything else (names, chatter) is transliterated letter by letter so it still reads sensibly.
const VOWELS: Record<string, string> = { "அ": "a", "ஆ": "aa", "இ": "i", "ஈ": "ee", "உ": "u", "ஊ": "oo", "எ": "e", "ஏ": "e", "ஐ": "ai", "ஒ": "o", "ஓ": "o", "ஔ": "au" };
const SIGNS: Record<string, string> = { "ா": "aa", "ி": "i", "ீ": "ee", "ு": "u", "ூ": "oo", "ெ": "e", "ே": "e", "ை": "ai", "ொ": "o", "ோ": "o", "ௌ": "au" };
const CONS: Record<string, string> = {
  "க": "k", "ங": "ng", "ச": "ch", "ஞ": "nj", "ட": "t", "ண": "n", "த": "th", "ந": "n", "ப": "p", "ம": "m", "ய": "y",
  "ர": "r", "ல": "l", "வ": "v", "ழ": "zh", "ள": "l", "ற": "r", "ன": "n", "ஜ": "j", "ஷ": "sh", "ஸ": "s", "ஹ": "h",
};
const VIRAMA = "்";
const TAMIL = /[஀-௿]/;

/** Letter-by-letter Tamil -> Latin ("மீனா" -> "meenaa"). Used only for words not in the dictionary. */
export function transliterate(word: string): string {
  let out = "";
  const ch = [...word];
  for (let i = 0; i < ch.length; i++) {
    const c = ch[i];
    if (c === "ஃ") { out += ch[i + 1] === "ப" ? "f" : "h"; if (ch[i + 1] === "ப") { i++; if (ch[i + 1] === VIRAMA) i++; } continue; }
    if (VOWELS[c]) { out += VOWELS[c]; continue; }
    if (CONS[c]) {
      out += CONS[c];
      const next = ch[i + 1];
      if (next === VIRAMA) i++;
      else if (next && SIGNS[next]) { out += SIGNS[next]; i++; }
      else out += "a";
      continue;
    }
    out += c;
  }
  return out;
}


export const ta: LanguagePack = {
  code: "ta",
  name: "Tamil",
  numbers: {
    // "oru" (a/one) is left out on purpose: it is mostly used as an article.
    exact: {
  onnu: 1, ondru: 1, onru: 1, rendu: 2, randu: 2, irandu: 2, moonu: 3, munu: 3, moondru: 3,
  naalu: 4, nalu: 4, naangu: 4, anju: 5, ainthu: 5, aindhu: 5, aaru: 6, ezhu: 7, elu: 7, yezhu: 7,
  ettu: 8, onbathu: 9, ombodhu: 9, ombathu: 9, onbadhu: 9, pathu: 10, paththu: 10, padhu: 10, patthu: 10, // patthu: Sarvam, voice test 2026-11-29
  pathinonnu: 11, padhinonnu: 11, pannendu: 12, pannandu: 12, pannirendu: 12, // pannirendu: Sarvam, voice test
  pathimoonu: 13, padhimoonu: 13,
  pathinaalu: 14, padhinaalu: 14, pathinanju: 15, padhinanju: 15, pathinaaru: 16, padhinaaru: 16, padinaaru: 16,
  pathinezhu: 17, padhinezhu: 17, pathinettu: 18, padhinettu: 18, pathonbathu: 19, patthonbathu: 19,
  nooru: 100, nuru: 100, irunooru: 200, munnooru: 300, naanooru: 400, ainooru: 500, ainnooru: 500, ainuru: 500, arunooru: 600,
  ezhunooru: 700, ennooru: 800, tholaayiram: 900,
  // Spellings Sarvam returned for real (synthetic Tamil voice) test audio, Nov 2026:
  padhinaangu: 14, pathinaangu: 14, padhinaindhu: 15, pathinaindhu: 15,
  padhinondru: 11, pathinondru: 11, padhinmoondru: 13, pathinmoondru: 13, patha: 10,
},
    // Tamil tens have many spellings; matched by prefix.
    tens: [
  [/^(iru[pb]a(th|dh|t)?|irup?pa)/, 20],
  [/^(mup?pa(th|dh|t)|mupa)/, 30],
  [/^(naa?r?pa(th|dh|t)|naapa|narpa)/, 40],
  [/^(ai[mn]?[pb]a(th|dh|t)|amba(th|dh|t))/, 50],
  [/^(aru[pb]a(th|dh|t))/, 60],
  [/^(ezhu[pb]a(th|dh|t)|elu[pb]a)/, 70],
  [/^(en[pb]a(th|dh|t))/, 80],
  [/^(thonnoo?ru|thonnu)/, 90],
],
    tensJoin: /^[iu]/,
    hundred: ["nooru"],
    thousand: ["aayiram", "ayiram", "aayirathu", "aayirathi", "aayiraththi", "ayirathu", "ayirathi", "ayiraththu", "aayiraththu"],
    fractions: [
      [["arai"], 0.5],
      [["ara"], 0.5],
      [["kaal"], 0.25],
      [["kal"], 0.25],
      [["mukkal"], 0.75],
      [["mukal"], 0.75],
      [["mukkaal"], 0.75],
      [["mukaal"], 0.75],
      [["araai"], 0.5],
      [["araikku"], 0.5], // Sarvam, voice test 2026-11-29 ("ten araikku")
    ],
    fusedHalf: ["araai", "arai"],
  },
  fields: {
    length: ["neelam"],
    chest: ["maarbu", "marbu", "malbo", "maalbo"], // malbo, maalbo: Sarvam, voice test
    waist: ["idupu", "iduppu", "iruppu"], // iruppu: Sarvam, testing
    shoulder: ["tholpattai", "thol"],
    sleeveLength: ["kai neelam", "kai"],
    sleeveRound: ["kai suthu", "kai round"],
    armhole: ["kakkam", "akkul"],
    frontNeck: ["munn kazhuthu", "mun kazhuthu", "munkazhuthu"], // munkazhuthu: Sarvam, voice test
    backNeck: ["pin kazhuthu"],
  },
  money: { advance: ["munpanam"], total: ["motham", "mottham", "kooli"] },
  neckStyles: [],
  neckAlone: [],
  sleeveStyles: {},
  fabrics: { silk: ["pattu"] },
  fitModifiers: { slightly: ["konjam", "kொஞ்சம்", "koncham"], very: ["romba"] },
  fits: {},
  garments: { pavadai: ["pavadai", "paavadai"] },
  commands: {
    // ila..matru: Sarvam, voice test 2026-11-29
    correction: ["illa", "illai", "maathu", "maaththu", "mathu", "alla", "ille", "ila", "ilath", "ilaiyam", "matrum", "mattu", "matru"],
    save: [
      "mudinjichu", "mudinjuchu", "mudinjiduchu", "mudinjidichu", "mudinjiruchu", "mudinjidhu", "mudinjathu", "mudinchu", "mudichachu", "save pannu",
      // "Finish and go to save", as the shop asked (2026-11-30). Counted only alone or at the end of a sentence.
      "save pannunga", "mudichitten", "avlo thaan",
    ],
    yes: ["sari", "seri", "aamaa", "aama", "ama", "aam"],
    skip: ["vidunga", "vidungo", "viduga", "vidu", "vittudunga", "vittudu"],
    same: ["pazhaya alavu", "pazhaiya alavu", "palaya alavu", "pazhaya", "pazhaiya", "palaya", "old alavu"],
    undo: ["thappu"], // only the word the shop asked for; no guessed variants
    cancel: ["venaam", "vendam", "venam", "vendaam"],
  },
  delivery: ["kudukkanum"],
  note: ["kurippu"],
  alternative: ["aa", "illana", "illanna", "ah"],
  fillers: ["inchu", "aprom", "apram", "ku", "la", "vandhu", "alavu", "amma", "akka", "ji"],
  dates: {
    weekdays: {
      gnayiru: 0, nyayiru: 0, nyaayiru: 0, gnayiru_kizhamai: 0, thingal: 1, thingakizhamai: 1, sevvai: 2, chevvai: 2,
      budhan: 3, bhudhan: 3, puthan: 3, budhankizhamai: 3, viyazhan: 4, vyazhan: 4, viyalan: 4,
      velli: 5, vellikizhamai: 5, sani: 6, sanikizhamai: 6,
    },
    today: ["innaiku", "inniki", "innaikku", "indru", "inaiku"],
    tomorrow: ["naalaikku", "nalaiku", "naalaiku", "naalai", "nalaikku"],
    dayAfter: ["naalanniki", "naalannaikku", "nalanniki", "maruNaal"],
    next: ["varra", "adutha"],
    days: ["naal", "naala", "naalil"],
    dateWord: ["thethi"],
    one: ["oru"],
    week: ["vaaram"],
    weekdaySuffix: ["kizhamai"],
  },
  home: {
    newOrder: ["pudhu", "alavu"],
    newCustomer: ["pudhu", "puthu"],
    ready: [],
    delivered: [],
    recall: ["alavu"],
    deliveriesPrefix: [],
    notNames: ["enna", "evvalavu", "edukkalama", "pudhu", "peyar", "per", "innaiku", "ku", "oda", "kitta", "ready-aa", "aachu", "aagidichu", "mudinjidichu"],
  },
  keyterms: ["arai", "kaal", "mukkal", "mudinjichu", "illa"],
  script: { test: /[஀-௿]/, words: WORDS, toLatin: transliterate },
};
