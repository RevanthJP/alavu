# Alavu · அளவு

**A voice assistant for neighbourhood tailors.** Theme: *Livelihoods and small business.*

A tailor in Tamil Nadu takes a blouse measurement with a tape in both hands and calls the numbers out
in Tanglish: "chest 34 arai, waist 28, illa 29". Today those numbers go into a paper notebook that gets
lost, smudged or misread. Alavu listens, fills in the measurement card, asks only when something sounds
wrong ("Shoulder 140-aa? Romba adhigama irukku. 14-aa?"), takes the delivery date and money, and sends the
customer their order on WhatsApp. Everything is stored on the phone and works offline; only speech uses
the internet.

<p>
  <img src="screenshots/current/01-home.jpg" width="250" alt="Home: a large mic with the hint “Try saying: 'Priya, new blouse'”, then Due today, To stitch and Ready counts and today's deliveries">
  <img src="screenshots/current/03-measure.jpg" width="250" alt="Measure: step indicator, a large “Heard” line, and the measurement list with Length 15, Chest 34½, Waist 29, Shoulder 14, Sleeve length 10¾">
  <img src="screenshots/current/05-review.jpg" width="250" alt="Review: the order read back with measurements and a full-width Save button">
</p>

More screens (customer, order details, saved) are in [`screenshots/current/`](screenshots/current/).

## Run it (one command)

```bash
docker compose up --build
```

Then open **http://localhost:3000 in Chrome**. No `.env` and no API keys are needed.

Without Docker: `npm ci && npm run build && npm start` (Node 22), then open http://localhost:3000.

## What works without any keys

| | With no keys | With `SARVAM_API_KEY` |
|---|---|---|
| Speech to text | Chrome's built-in speech recognition (`ta-IN`). The app shows "Demo mode: basic speech (no Sarvam key)". | Sarvam `saaras` (Tanglish), with noise handling and hold-to-talk |
| Spoken replies | The browser's own voice (`speechSynthesis`) | Sarvam `bulbul` Tamil voice |
| Typing | The **Type what you'd say** box (Home, and the **Type** button on Measure) always works. If the browser has no speech at all, it opens by default and the app says "Speech key not set". | Same |
| Everything else | Customers, orders, measurements, fit notes, deliveries, WhatsApp messages: all on the phone (IndexedDB) | Same |

Chrome's recogniser needs internet and a microphone permission. Firefox and Safari have no Tamil speech
recognition, so use the typed box there.

If Sarvam runs out of credit (HTTP 402) or rate-limits (429), Alavu switches by itself to Chrome's speech and the
browser voice for the rest of the visit and shows a small "Basic speech mode" note, instead of an error.

## Try this (about two minutes)

**Voice first:** Home's big mic takes shortcuts: "Priya, new blouse" (or "Priya blouse alavu") starts an
order and goes straight to Measure; "Priya order ready", "Priya delivered", "Innaiku delivery enna?". The
same words can be typed in Home's **Type what you'd say** box.

1. A short tour opens the first time. Its last step offers **Try a practice order** or **Skip**; practice is
   optional (it is also in Settings ⚙), and Skip goes straight to Home. Then tap the round
   **+ New order** button in the bottom bar.
   The screens start in Tamil on a Tamil phone and in English otherwise; the **தமிழ் | English** switch at the
   top changes it, and that choice is remembered. Browser auto-translation is turned off so it can't garble
   the labels; the switch does the translating.
2. Type a name (e.g. *Meena*) and a 10-digit mobile number on the pad (e.g. *98765 43210*), tick
   "Send on WhatsApp?" if you like, tap **Next: garment**, then **Blouse**. The steps (Customer, Garment,
   Measure, Details, Review) show under the title, and each step's main button is at the bottom.
3. Tap the mic and say, or tap **Type** (beside the mic) and type:
   - `chest 34 arai, waist 28, illa 29` → chest 34½, waist 29 (the correction wins)
   - `length 15, shoulder 140` → Alavu asks "Shoulder 140-aa? … 14-aa?"; answer `aamaa`
   - `sleeve 10 mukkal, boat neck, cotton`
   - `thappu` undoes the last change; tap any field to type a value instead
   - `mudinjichu` (done). Also understood on their own or at the end of a sentence: `save`, `save pannu`,
     `save pannunga`, `mudichitten`, `mudinjathu`, `done`, `finish`, `over`, `that's all`, `avlo thaan`
4. On **Order details** pick *Friday*, total `1500`, advance `500`; then **Next: review** and **Save**
   (or say `sari`).
5. The saved screen shows the WhatsApp message and a **Send on WhatsApp** button if you ticked the box.
   Back on Home the order is in today's deliveries (when due today) and on the customer's page, where you can
   mark it ready or add a fit note ("waist arai inch loose").

Tamil script works too: `செஸ்ட் முப்பத்தி நான்கு அரை` is chest 34½.

## Keys (optional, in `.env`, never committed)

Copy `.env.example` to `.env` and fill in what you have. Placeholder values count as "not set".

| Variable | What it does | Without it |
|---|---|---|
| `SARVAM_API_KEY` | Sarvam speech-to-text and Tamil voice | Chrome speech + browser voice, or typing |
| `SARVAM_STT_MODEL`, `SARVAM_STT_MODE`, `SARVAM_TTS_MODEL`, `SARVAM_TTS_SPEAKER` | Sarvam model choices | Defaults: `saaras:v4`, `translit`, `bulbul:v3`, `kavitha` |
| `LLM_PROVIDER`, `SARVAM_LLM_MODEL`, `SARVAM_LLM_REASONING` | An LLM (Sarvam `sarvam-105b` by default, with the Sarvam key) reads a sentence the on-device rules did not fully understand; the validator checks every value it proposes | Only the on-device Tanglish rules are used |
| `ANTHROPIC_API_KEY`, `ANTHROPIC_MODEL` | Optional: Claude as the LLM instead (`LLM_PROVIDER=claude`) | Sarvam's LLM, or rules only |

## Measuring recognition accuracy

Gear (⚙) → **Accuracy test** shows 30 Tanglish lines one at a time: English field names with "inch",
Tamil and English numbers, kaal/arai/mukkal, Tamil field names, corrections, commands and natural phrasing.
It records what the speech engine heard. Each reading is scored **rules only** and **rules + each LLM**
(Sarvam's LLM; Claude Haiku if a key is set) from the same transcript. With Sarvam, the same audio is also sent
through Sarvam's codemix mode, so one reading compares both modes. Runs are saved on the phone per speaker, and
**Download all runs** exports them as JSON for `scripts/accuracy-report.ts`. How to record:
[`docs/accuracy-test.md`](docs/accuracy-test.md).

**Recorded voice test.** `voice-test/` holds 300 clips (100 tailor utterances × normal / 1.25× faster / noisy,
in 46 voices: every Sarvam Tamil voice plus the Mac's Tamil and Indian-English voices, some pitch-shifted), with
the cached transcripts and scores. `npx tsx scripts/voice-test.ts report` re-scores them; the results are in
[`docs/voice-test-report.md`](docs/voice-test-report.md). The utterances and their expected fields are in
`lib/voicetest.ts`.

## Look and feel

Light theme by default (dark is in Settings). Text is 18px, Tamil one step larger, and follows the phone's text
size. On Measure, a large "Heard" line shows what was understood ("Chest 34½"), the field being filled scrolls
into view, and short sounds made in code tell the tailor without looking: a tick when a value is captured, two
notes when one needs checking, a chime on save (plus a short vibration).

## How it fits together

- `lib/lang/`: one language pack per language (`en.ts`, `ta.ts`) holding every word Alavu recognises: numbers,
  fractions, field names, style words, commands, confirmations, dates, Home words and Tamil script. To add a
  language (Hindi next), write `lib/lang/hi.ts` with the same shape (`lib/lang/types.ts`) and add it to `PACKS`.
- `lib/parse.ts`, `lib/numbers.ts`, `lib/dates.ts`: the on-device rules. They know no words of their own; they
  read the packs and turn a transcript into events.
- `lib/understand.ts` + `lib/llm.ts`: when the rules did not fully understand a sentence, an LLM (Sarvam
  `sarvam-105b`) proposes the fields; the validator checks every value before anything is applied.
- `lib/engine.ts`: the order state machine: customer, garment, measure, details, review, save; range
  checks with the ÷10 suggestion; required fields; undo; fit notes. Pure and tested.
- `lib/recorder.ts` + `lib/vad.ts`: the Sarvam mic path (voice activity detection, echo pause, noise meter).
  `lib/webspeech.ts`: the no-key Chrome fallback with the same pause/stop behaviour.
- `lib/repo.ts` + `lib/idb.ts`: IndexedDB storage; the open order is autosaved after every step.
- `app/api/*`: Sarvam speech-to-text and text-to-speech, the LLM extractor (`lib/llm.ts`; Sarvam or Claude), and `/api/config`.
- `components/`: the screens.

Tests: `npm test` (parser, engine, language packs, LLM step and validator, Tamil script, finish words, voice-test set and observed Sarvam spellings,
Sarvam 402/429 fallback, language, design rules and contrast, no-key mode).

## Valid ranges (inches)

Values outside these are flagged with a "?" and the word "Check"; core fields (chest, waist, shoulder,
length, sleeve length) must be filled before saving.

| Field | Min | Max |
|---|---|---|
| Length | 10 | 26 |
| Chest | 20 | 60 |
| Waist | 18 | 60 |
| Shoulder | 10 | 20 |
| Sleeve length | 2 | 25 |
| Sleeve round | 6 | 24 |
| Armhole | 10 | 26 |
| Front neck depth | 3 | 14 |
| Back neck depth | 3 | 16 |

## Product docs

- [User stories and acceptance criteria](docs/alavu-user-stories.md)
