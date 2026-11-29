// Tamil script -> the romanised words the parser already understands.
// Chrome's Web Speech recogniser with lang "ta-IN" writes Tamil script ("அரை", "முப்பத்தி நான்கு"), and it
// often writes English words in Tamil letters too ("செஸ்ட்" for chest). Sarvam's translit mode returns romanised
// Tanglish, so this layer is only needed for the browser fallback and for typing in Tamil.
//
// 1. A dictionary of standard Tamil spellings for words the parser already knows (numbers, fractions, field
//    names, commands, order words). These are the same words in another script, not new meanings.
// 2. Anything else (names, chatter) is transliterated letter by letter so it still reads sensibly.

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

/** Replace Tamil-script words with romanised ones the parser knows. Latin text passes through unchanged. */
export function tamilToRoman(text: string): string {
  if (!TAMIL.test(text)) return text;
  return text.replace(/[஀-௿]+/g, (w) => WORDS[w] ?? transliterate(w));
}

export const TAMIL_DICTIONARY_SIZE = Object.keys(WORDS).length;
/** Tamil script -> romanised words (read only; the voice test inverts it to speak Tamil words in Tamil script). */
export const TAMIL_WORDS: Readonly<Record<string, string>> = WORDS;
