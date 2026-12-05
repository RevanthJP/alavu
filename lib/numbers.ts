// Parses English and Tamil (romanised) number words, digits, and fractions.

import { FRACTION_PHRASES, FUSED_HALF, HUNDRED_WORDS as HUNDRED, NUMBER_WORDS, POINT_WORDS, TENS_PREFIXES, THOUSAND_WORDS as THOUSAND } from "./lang";

// Every number word comes from the language packs (lib/lang): exact words ("fourteen", "pathinaalu"), tens matched by
// prefix ("irubathi", "muppathu"), hundreds, thousands and fractions ("arai", "and a half").

function wordValue(tok: string): number | null {
  if (tok in NUMBER_WORDS) return NUMBER_WORDS[tok];
  for (const { re, value, join } of TENS_PREFIXES) {
    const m = re.exec(tok);
    if (!m) continue;
    // Tens and unit written as one word ("muppathinaalu" = 34, "irubathiettu" = 28), as Sarvam often returns.
    const rest = tok.slice(m[0].length).replace(join ?? /^$/, "");
    const unit = rest && rest in NUMBER_WORDS && NUMBER_WORDS[rest] < 10 ? NUMBER_WORDS[rest] : 0;
    return value + unit;
  }
  return null;
}

/** A number and "arai" written as one word ("ezharaai" = 7.5), as Sarvam often returns. */
function fusedHalf(tok: string): number | null {
  const m = FUSED_HALF.exec(tok);
  if (!m) return null;
  const v = wordValue(m[1]) ?? wordValue(m[1] + "u");
  return v !== null && v % 1 === 0 ? v + 0.5 : null;
}

export function isNumberWord(tok: string): boolean {
  return /^\d+(\.\d+)?$/.test(tok) || wordValue(tok) !== null || fusedHalf(tok) !== null || HUNDRED.has(tok) || THOUSAND.has(tok);
}

function matchFraction(tokens: string[], i: number): { value: number; len: number } | null {
  for (const [words, v] of FRACTION_PHRASES) {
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
    if (POINT_WORDS.has(t) && any && j + 1 < tokens.length) {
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
