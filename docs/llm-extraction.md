# LLM extraction: rules first, then Sarvam's LLM for what the rules did not fully understand

Run on 5 Dec 2026. Script: `scripts/llm-compare.ts`. Every LLM reply is cached in `voice-test/llm-sarvam.json`, and
the scored result is in `voice-test/llm-compare-sarvam.json`. As you asked, Claude Haiku was not tested; it can be
added later with `npx tsx scripts/llm-compare.ts claude` once a key is in `.env`.

## How it works

1. **Rules first** (on the device, instant, offline). `lib/understand.ts` decides whether they *fully* understood
   the transcript. A transcript counts as not fully understood if it has any of these:
   - an unknown word
   - a value outside the field's range
   - a field named with no value
   - a number with no field
   - nothing understood at all

   The old trigger fired only on the last case. The Tanglish diagnosis showed the rules can be wrong without
   understanding nothing.
2. **LLM only then**, only on the Measure and Details screens, and only when online. It runs through
   `/api/extract` → `lib/llm.ts`. The model is Sarvam `sarvam-105b`, called on
   `https://api.sarvam.ai/v2/chat/completions` with structured JSON output (`PROPOSAL_JSON_SCHEMA`), temperature 0
   and reasoning off.
3. **The LLM only proposes.**
   - Its JSON is parsed against `ProposalSchema`.
   - `mergeWithRules` adds back any in-range value the rules had and the LLM left out.
   - `checkProposal` (the validator) drops anything out of range, non-numeric, a bad amount or a bad date. It runs
     on the server and again on the device.
   - What is left is turned into plain words and applied through the same engine as speech, so the engine's own
     checks run too.

   If the LLM fails, times out or says "unclear", the rules' result stands.

**Reasoning must be off.** With `reasoning_effort: "low"`, one short utterance spent all 1,500 output tokens
thinking and returned no JSON. With `"none"`, replies take about 0.2 s and about 40 tokens.

## Result on the transcripts Sarvam returned (synthetic voices)

The test used 390 transcripts: the 300 clips from the voice test plus the 90 from the Tanglish diagnosis.
That is 435 expected fields.

| | Rules only | Rules + `sarvam-105b` |
|---|---|---|
| Field accuracy, all 435 fields | 78.9% | **82.8%** |
| Clips sent to the LLM | none | 86 of 390 (65 distinct transcripts) |
| Time added when the LLM is asked | 0 | median **191 ms**, 90th percentile 283 ms (worst 1.6 s) |
| Cost per LLM call | free | about **₹0.002** (841 input tokens, mostly cached, and 39 output tokens; GST included) |

| By category | Rules only | Rules + LLM |
|---|---|---|
| Fractions | 57.1% | 71.4% |
| Tamil field names | 50.0% | 75.0% |
| Tamil numbers | 76.9% | 84.6% |
| Order details | 85.7% | 92.9% |
| Commands | 69.4% | 72.2% |
| Corrections | 77.8% | **72.2%** (worse; see below) |
| English numbers, design notes | unchanged | unchanged |
| Home shortcuts | 58.3% | 58.3% (the LLM is not used on Home) |

The LLM got 19 clips right that the rules missed. Examples:

| Transcript | LLM reading |
|---|---|
| "Kaimeezham ten arai." | sleeve length 10.5 |
| "Pin kazhuthu naai arai." | back neck 9.5 |
| "Sleeve tenukkal." | sleeve length 10.75 |
| "Advance on thousand." | advance 1000 |
| "Aakula sixteen." | armhole 16 |
| "Front neck seven arrive." | front neck 7.5 |

**It made 2 clips worse.** For "Armhole fifteen, are matrum sixteen." it answered 15.5, reading "are" as arai. The
rules had 16, which is right. The prompt was not tuned on these transcripts, so the numbers are not fitted to the test.

## Cost per order

Assume an order has about 10 utterances, and 22% of them (86 of 390 here) are not fully understood. That is about
2 LLM calls per order, or **₹0.005 per order**. Speech-to-text costs about ₹0.5 per minute, so the LLM adds almost
nothing.

## Against the 90% target

On synthetic voices the target is not reached: 82.8% overall. Leaving out Home, where the LLM is not used, it is
85.0% (rules only: 80.7%). Real Tanglish voices will be different, possibly harder. Step 4's accuracy test measures that.
