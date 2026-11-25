// Prepares a reply for the voice: Tamil words go into Tamil script so they're said the Tamil way;
// English words (blouse, delivery, balance, names) stay in English letters so they're said the English way.
// The screen keeps showing the original Tanglish text.

const TAMIL: Record<string, string> = {
  alavu: "அளவு",
  edukkalama: "எடுக்கலாமா",
  sariya: "சரியா",
  sari: "சரி",
  thirumba: "திரும்ப",
  sollunga: "சொல்லுங்க",
  theriyala: "தெரியல",
  puriyala: "புரியல",
  illa: "இல்ல",
  irukku: "இருக்கு",
  la: "ல",
  aachu: "ஆச்சு",
  endha: "எந்த",
  andha: "அந்த",
  idhu: "இது",
  enna: "என்ன",
  evvalavu: "எவ்வளவு",
  peyar: "பெயர்",
  per: "பேர்",
  mudhalla: "முதல்ல",
  indha: "இந்த",
  kandippa: "கண்டிப்பா",
  venum: "வேணும்",
  adhigama: "அதிகமா",
  edhuvum: "எதுவும்",
  maathanum: "மாத்தணும்",
  pannalama: "பண்ணலாமா",
  pannalam: "பண்ணலாம்",
  pannala: "பண்ணல",
  pannunga: "பண்ணுங்க",
  mudinjichu: "முடிஞ்சிச்சு",
  innaiku: "இன்னைக்கு",
  naalaikku: "நாளைக்கு",
  adhigam: "அதிகம்",
  vida: "விட",
  pudhu: "புது",
  romba: "ரொம்ப",
  sathama: "சத்தமா",
  pakkathula: "பக்கத்துல",
  pesunga: "பேசுங்க",
  vechukonga: "வெச்சுக்கோங்க",
  pazhaya: "பழைய",
  venumna: "வேணும்னா",
  vidunga: "விடுங்க",
  arai: "அரை",
  kaal: "கால்",
  mukkal: "முக்கால்",
};

// Tamil suffixes glued to English words or numbers with a hyphen: "34-aa", "total-ai".
const SUFFIX: Record<string, string> = { aa: "ஆ", ah: "ஆ", ai: "ஐ", la: "ல", ku: "க்கு" };

// 34.5 -> "34 arai": tailors say fractions the Tamil way.
function fractions(text: string): string {
  return text
    .replace(/\b(\d+)\.5\b/g, "$1 arai")
    .replace(/\b(\d+)\.25\b/g, "$1 kaal")
    .replace(/\b(\d+)\.75\b/g, "$1 mukkal");
}

export function toSpoken(text: string): string {
  const withNumSuffix = fractions(text).replace(/(\d)-(aa|ai)\b/gi, (_, d: string, s: string) => `${d} ${SUFFIX[s.toLowerCase()]}`);
  return withNumSuffix.replace(/[A-Za-z]+(?:-[A-Za-z]+)?/g, (w) => {
    const [base, suf] = w.split("-");
    const t = TAMIL[base.toLowerCase()];
    const head = t ?? base;
    if (suf === undefined) return head;
    const s = SUFFIX[suf.toLowerCase()];
    return s ? `${head} ${s}` : w;
  });
}

export const TAMIL_WORDS = Object.keys(TAMIL);
