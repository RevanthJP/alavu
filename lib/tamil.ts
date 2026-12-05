// Tamil script -> Latin words. The words and the letter-by-letter fallback now live in the Tamil language pack
// (lib/lang/ta.ts); this file keeps the old names for the code and tests that use them.
import { toLatin } from "./lang";
import { ta, transliterate } from "./lang/ta";

export { transliterate };
/** Replace Tamil-script words with romanised ones the parser knows. Latin text passes through unchanged. */
export const tamilToRoman = (text: string): string => toLatin(text);
/** Tamil script -> romanised words (read only; the voice test inverts it to speak Tamil words in Tamil script). */
export const TAMIL_WORDS: Readonly<Record<string, string>> = ta.script!.words;
export const TAMIL_DICTIONARY_SIZE = Object.keys(TAMIL_WORDS).length;
