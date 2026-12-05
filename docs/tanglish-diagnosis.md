# Tanglish diagnosis: what Sarvam returns and where the parser failed

Run on 5 Dec 2026. Script: `scripts/tanglish-diag.ts`. Audio and every transcript: `voice-test/tanglish-diag/`.
Cost: ₹3.91 including GST (ledger in `voice-test/tanglish-diag/cost.json`; cap was ₹5).

**Method.** 5 phrases, each spoken by 6 Sarvam Tamil voices (`bulbul:v3` kavitha and mani; `bulbul:v4-flash`
aravind_ta_ads, aravind_ta_suspense, gokul_ta_narration and vijay_ta_narration). That makes 30 clips. Each clip
went through Sarvam `saaras:v4` speech-to-text in three modes, with the app's own settings and keyterms:

- `translit`: romanised. This is what the app uses today.
- `transcribe`: Tamil script.
- `codemix`: English words in English letters and Tamil words in Tamil script.

Every transcript then went through the app's parser. These are synthetic voices. Real voices come next (step 4).

## What Sarvam returned

| Said | `translit` (romanised, app today) | `transcribe` (Tamil script) | `codemix` |
|---|---|---|---|
| shoulder 14 inch | Shoulder fourteen inch. ×6 | ஷோல்டர் 14 இன்ச். ×6 | shoulder 14 inch. ×6 |
| chest 34 arai inch | Chest thirty four arai inch. ×6 | செஸ்ட் 34 அரை இன்ச். / செஸ்ட் 34.5 இன்ச். | chest 34 அரை inch. / chest 34.5 inch. |
| waist irupathi ezhu | Waist irubathi ezhu. ×4, **West** irubathi ezhu. ×2 | வேஸ்ட் 27. ×6 | waist 27. / waste 27. |
| sleeve length 10 mukkal | Sleeve length ten mukkal/mukkaal. ×4, Sleeve length **then** mukkaal. ×2 | ஸ்லீவ் லென்த் 10 முக்கால். ×5, … **தென்** முக்கால். ×1 | sleeve length 10 முக்கால். ×5, … **தென்** முக்கால். ×1 |
| shoulder pathinaalu inch | Shoulder padhinaalu inch. ×6 | ஷோல்டர் 14 இன்ச். ×6 | shoulder 14 inch. ×6 |

Sarvam writes "inch" in every mode. It always keeps "shoulder", "chest", "waist" and "sleeve length" as
words. In `transcribe` and `codemix` it turns Tamil and English number words into digits itself ("irupathi ezhu" became
"27", "pathinaalu" became "14"), and sometimes it folds "arai" into ".5".

## Where the parser failed (before the fixes)

| Mode | Right | Misses | Why |
|---|---|---|---|
| `translit` | 26/30 | 2× "West irubathi ezhu", 2× "Sleeve length then mukkaal" | "west" was not a field word. "then" is a filler word, so the value became 0.75 |
| `transcribe` | 29/30 | 1× "… தென் முக்கால்" | same "then" (the voice itself said "then") |
| `codemix` | 29/30 | 1× "… தென் முக்கால்" | same |

The parser had no trouble with "inch", "arai inch", Tamil number words, "sleeve length" or Tamil script.

While reading the code I also found a real bug. `pathimoonu` and `padhimoonu` (13) had been commented out by
mistake in an earlier edit, so the parser could not read 13 in Tamil. It is fixed and tested.

## Fixes (only spellings Sarvam actually returned)

- `west` → waist (heard 2×).
- `then` is read as "ten" only right after a field name that has no value yet and right before a fraction word
  ("sleeve length then mukkaal" → 10¾). Everywhere else it stays a filler ("chest 34 then waist 28" is unchanged).
- `pathimoonu` / `padhimoonu` = 13 restored.

After the fixes, all 90 transcripts give the right value (`tests/tanglish.test.ts` checks every one).

**Not changed:** `pathinalu` (with one "a") is still not read as 14. Sarvam never returned it; it wrote `padhinaalu`.

## What this means for the next steps

1. **The failures are near-misses, not missing words.** "West" and "then" are real English words, so adding
   every possible mishearing as a rule does not scale. This is what the LLM step is for.
2. **The LLM trigger must not wait for "understood nothing".** Today Claude is called only when the rules
   understood nothing. "Sleeve length then mukkaal" gave the rules a *wrong value* (0.75), not nothing, so that
   trigger would never fire. The LLM step should also run when a value fails the validator's range for its field,
   when unknown words sit next to a field or number, or when a field is named but gets no value.
3. **`codemix` scored best on these clips (29/30 vs 26/30 for `translit`)**, because Sarvam does the number words
   itself. The mode is not switched on this evidence alone. Instead the accuracy test (step 4) lets each speaker
   record with both modes, so real voices decide.
