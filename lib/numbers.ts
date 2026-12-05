// Parses English and Tamil (romanised) number words, digits, and fractions.

const EN_SMALL: Record<string, number> = {
  zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19,
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

// Romanised Tamil. "oru" (a/one) is left out on purpose: it is mostly used as an article.
const TA_EXACT: Record<string, number> = {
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
};

// Tamil tens have many spellings; match by prefix.
const TA_TENS: [RegExp, number][] = [
  [/^(iru[pb]a(th|dh|t)?|irup?pa)/, 20],
  [/^(mup?pa(th|dh|t)|mupa)/, 30],
  [/^(naa?r?pa(th|dh|t)|naapa|narpa)/, 40],
  [/^(ai[mn]?[pb]a(th|dh|t)|amba(th|dh|t))/, 50],
  [/^(aru[pb]a(th|dh|t))/, 60],
  [/^(ezhu[pb]a(th|dh|t)|elu[pb]a)/, 70],
  [/^(en[pb]a(th|dh|t))/, 80],
  [/^(thonnoo?ru|thonnu)/, 90],
];

const HUNDRED = new Set(["hundred", "nooru"]);
const THOUSAND = new Set(["thousand", "aayiram", "ayiram", "aayirathu", "aayirathi", "aayiraththi", "ayirathu", "ayirathi", "ayiraththu", "aayiraththu"]);

const FRACTIONS: [string[], number][] = [
  [["and", "a", "half"], 0.5],
  [["and", "half"], 0.5],
  [["and", "a", "quarter"], 0.25],
  [["and", "quarter"], 0.25],
  [["and", "three", "quarter"], 0.75],
  [["and", "three", "quarters"], 0.75],
  [["three", "quarter"], 0.75],
  [["three", "quarters"], 0.75],
  [["arai"], 0.5],
  [["ara"], 0.5],
  [["half"], 0.5],
  [["kaal"], 0.25],
  [["kal"], 0.25],
  [["quarter"], 0.25],
  [["mukkal"], 0.75],
  [["mukal"], 0.75],
  [["mukkaal"], 0.75],
  [["mukaal"], 0.75],
  [["araai"], 0.5],
  [["araikku"], 0.5], // Sarvam, voice test 2026-11-29 ("ten araikku")
  [["1/2"], 0.5],
  [["1/4"], 0.25],
  [["3/4"], 0.75],
];

function wordValue(tok: string): number | null {
  if (tok in EN_SMALL) return EN_SMALL[tok];
  if (tok in TA_EXACT) return TA_EXACT[tok];
  for (const [re, v] of TA_TENS) {
    const m = re.exec(tok);
    if (!m) continue;
    // Tens and unit written as one word ("muppathinaalu" = 34, "irubathiettu" = 28), as Sarvam often returns.
    const rest = tok.slice(m[0].length).replace(/^[iu]/, "");
    const unit = rest && rest in TA_EXACT && TA_EXACT[rest] < 10 ? TA_EXACT[rest] : 0;
    return v + unit;
  }
  return null;
}

/** A number and "arai" written as one word ("ezharaai" = 7.5), as Sarvam often returns. */
function fusedHalf(tok: string): number | null {
  const m = /^(.+?)(araai|arai)$/.exec(tok);
  if (!m) return null;
  const v = wordValue(m[1]) ?? wordValue(m[1] + "u");
  return v !== null && v % 1 === 0 ? v + 0.5 : null;
}

export function isNumberWord(tok: string): boolean {
  return /^\d+(\.\d+)?$/.test(tok) || wordValue(tok) !== null || fusedHalf(tok) !== null || HUNDRED.has(tok) || THOUSAND.has(tok);
}

function matchFraction(tokens: string[], i: number): { value: number; len: number } | null {
  for (const [words, v] of FRACTIONS) {
    if (words.every((w, k) => tokens[i + k] === w)) return { value: v, len: words.length };
  }
  return null;
}

export interface ParsedNumber {
  value: number;
  len: number;
}

/**
 * Parse a number starting at tokens[i]. Handles "34", "34.5", "thirty four",
 * "muppathu naalu", "fifteen hundred", "aayirathi ainooru", "34 arai", and a bare
 * fraction such as "arai" (0.5). Two separate numbers ("34 44") are NOT merged.
 */
export function parseNumberAt(tokens: string[], i: number): ParsedNumber | null {
  let j = i;
  let total = 0;
  let current = 0;
  let any = false;
  let lastWasDigit = false;

  // "point five" style decimals
  const place = (n: number) =>
    n === 0 ? Infinity : n % 1000 === 0 ? 1000 : n % 100 === 0 ? 100 : n % 10 === 0 ? 10 : 1;

  while (j < tokens.length) {
    const t = tokens[j];
    if (/^\d+(\.\d+)?$/.test(t)) {
      if (any) break; // digits never join a previous number
      current = parseFloat(t);
      any = true;
      lastWasDigit = true;
      j++;
      continue;
    }
    if (HUNDRED.has(t) && any) {
      current = (current || 1) * 100;
      j++;
      lastWasDigit = false;
      continue;
    }
    if (THOUSAND.has(t)) {
      total += (current || 1) * 1000;
      current = 0;
      any = true;
      j++;
      lastWasDigit = false;
      continue;
    }
    if (t === "point" && any && j + 1 < tokens.length) {
      const d = tokens[j + 1];
      const dv = /^\d+$/.test(d) ? d : wordValue(d) !== null && wordValue(d)! < 10 ? String(wordValue(d)) : null;
      if (dv !== null) {
        current = parseFloat(`${Math.floor(current)}.${dv}`);
        j += 2;
        break;
      }
    }
    const half = !any ? fusedHalf(t) : null;
    if (half !== null) {
      current = half;
      any = true;
      j++;
      break;
    }
    const v = wordValue(t);
    if (v !== null) {
      if (lastWasDigit) break;
      const combined = total + current;
      if (any && !(v < place(combined))) break;
      current += v;
      any = true;
      j++;
      continue;
    }
    break;
  }

  let value = total + current;
  const frac = matchFraction(tokens, j);
  if (frac && value % 1 === 0) {
    value += frac.value;
    j += frac.len;
    any = true;
  }
  if (!any) return null;
  return { value, len: j - i };
}
