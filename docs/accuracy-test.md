# Recording the real-voice Tanglish test

**What it measures.** Reading 30 Tanglish lines aloud scores every field three ways from the same recording:

- **Sarvam romanised** (`translit`, what the app uses today) and **Sarvam codemix** (same audio, sent twice)
- **rules only** and **rules + Sarvam LLM** for each

Claude Haiku can be added later as a third reader from the saved transcripts, without re-recording.

## For each speaker (about 3 minutes)

1. Open the app in Chrome on the phone (the live site or `localhost:3000`).
2. Go to **Settings (gear) → Accuracy test**.
3. Type the **speaker's name**.
4. Leave **Sarvam** selected. Leave **Sarvam LLM** ticked; Claude Haiku stays off until there is a key.
5. Pick **Quiet** or **Background noise**. It helps to have one run of each per person, ideally with the machine
   running for the noisy one.
6. Tap the mic and read each line the way you would say it in the shop. The next line appears when it has been
   heard. If a line is badly cut off, tap **Skip line**; skipped lines count as misses.
7. At the end you see the scores. Tap **Next speaker / run again** and hand the phone to the next person.

Each Sarvam run costs about **₹2** (30 lines sent twice, about 2.5 s each, plus about ₹0.01 of LLM calls).
Five people with two conditions each is about ₹20.

## Sending the results

On the same screen, tap **Download all runs (N) as JSON**. It saves `alavu-accuracy-YYYY-MM-DD.json`, and every
run on that phone is in it. Send me that file, one per phone if several phones were used. Then I run:

```bash
npx tsx scripts/accuracy-report.ts alavu-accuracy-*.json
```

That writes `voice-test/real/report.json` and the comparison table for each combination of engine and reader:

- field accuracy against the 90% target
- time to result (speech-to-text plus the LLM when it is asked)
- cost per order
- results by speaker and by kind of line

## The 30 lines

| Lines | What they cover |
|---|---|
| 1–10 | English field names with "inch", English and Tamil numbers, kaal/arai/mukkal, three fields in one breath |
| 11–15 | Tamil field names (maarbu, iduppu, kai neelam, akkul, mun/pin kazhuthu) |
| 16–21 | Corrections (illa, maathu, "no no", sorry) and undo (thappu) |
| 22–25 | Style words, delivery, advance and total, including amounts in Tamil |
| 26–29 | Commands: pazhaya alavu, sari, vidunga, mudinjichu |
| 30 | Natural phrasing with filler words ("ok madam, shoulder pathinanju inch, …") |

Read perfectly, every line scores 100% with the rules alone (`tests/accuracy.test.ts`). Any miss therefore comes
from what the speech engine heard.
