# Voice test: Chrome vs Sarvam on 300 clips

Run on 29 Nov 2026. Test set, audio and transcripts are in `voice-test/`; the pipeline is
`scripts/voice-test.ts`; utterances and expected fields are in `lib/voicetest.ts`.

## Headline

| | Chrome Web Speech (`ta-IN`, free) | Sarvam `saaras:v4` (translit) |
|---|---|---|
| Field-level accuracy, 300 clips | **Not measured** (see below) | **73.3%** (253/345 fields) after fixes; 67.5% before |
| Time to text (server round trip, from this Mac) | not measured | median **241 ms**, 90th percentile 312 ms (184–1117 ms) |
| Cost | free | ₹0.49 per minute of audio (billed per second), + GST |

### Why there are no Chrome numbers

Chrome's speech recognition does not take fake-microphone audio, so it could not be run on recorded clips.
What was tried, with Google Chrome on this Mac (headless and with a window):

- `--use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<clip.wav>`, looping and `%noloop`,
  16 kHz and 48 kHz, a plain 44-byte WAV header, and the audio service in-process
  (`--disable-features=AudioServiceOutOfProcess,AudioServiceSandbox`).
- With the audio service in-process, the page's own microphone (`getUserMedia` + `MediaRecorder`) receives the clip
  correctly (speech from 0.6 s to 3.4 s, peak −1.8 dB), so the fake microphone works.
- The same Chrome's `webkitSpeechRecognition` (`ta-IN` with a Tamil voice clip, `en-IN` with an English clip)
  starts, reports `audiostart`, and ends with `no-speech` every time. It never hears the file.
- Headless Chrome never reaches `audiostart`.
- One run (audio service sandboxed, so the page heard pure silence) returned a fluent but unrelated Tamil sentence
  with 0.84 confidence. That run is a false result and was discarded.

So no Chrome accuracy is estimated or invented here. To compare Chrome with Sarvam, use the app's
**Accuracy test** (Settings → Accuracy test), which now has an engine choice ("Sarvam" or "Chrome (free)") and a
speaker name; each person reads the 20 lines once with each engine, and the runs are saved per speaker and engine.

## The test set

- **100 utterances** in 9 categories: English numbers (12), Tamil numbers (12), fractions kaal/arai/mukkal (14),
  corrections illa/maathu and undo thappu (12), Tamil field names (8), design notes (8), order details (10),
  Home shortcuts (12), commands and confirmations (12). Names: Priya, Lakshmi, Kavitha, Selvi, Fathima, Anitha,
  Revathi, Deepa, Malar, Sumathi.
- **46 voices**, spread evenly (2–3 utterances each):
  - Sarvam `bulbul:v3`, all 37 speakers (82 utterances), and `bulbul:v4-flash`, all 4 Tamil personas
    (8 utterances). Tamil words were sent in Tamil script, English words in English letters, numbers as
    English words.
  - Mac voices (free, 10 utterances): Vani (Tamil), Aman, Rishi, Tara (Indian English), Lekha (Hindi).
- **Pitch**: half the utterances shifted by +2 or −2 semitones, made locally (75 utterances each way).
- **3 variants per utterance**, made locally: normal, 1.25× faster, and noisy (machine hum at 50/100 Hz, pink
  noise and reversed chatter from other clips, about 12–20 dB under the speech). 300 clips, 9.5 minutes in all.
- Every clip is labelled with its voice, source, pitch and variant in `voice-test/manifest.json`.
- Scoring: each transcript goes through the app's own parser and Home-shortcut detector, and the expected
  fields are counted (e.g. "delivery Friday, advance 500, total 1500" is 3 fields). Every clean line scores
  100% (`tests/voicetest.test.ts`), so a miss is lost in speech, not in the test.

## Sarvam results (after fixes; before fixes in brackets)

| By source | Accuracy |
|---|---|
| Sarvam `bulbul:v3` voices (246 clips) | 77.2% (71.2%) |
| Sarvam `bulbul:v4-flash` voices (24 clips) | 83.3% (73.3%) |
| Mac voices (30 clips) | 26.7% (26.7%) |

**Home advantage?** Sarvam's own voices did far better than the Mac voices (77–83% vs 27%), but this does not
show a home advantage on its own: the Mac voices are English and Hindi voices reading Tanglish and mispronounce it
(Lekha said "New Delhi-yil" for "mudinjichu"; Rishi said "Aidu aru" for "iduppu"), and Vani reads English
words badly. Real speakers are needed to settle it.

| By pitch | Accuracy | | By speed / noise | Accuracy |
|---|---|---|---|---|
| unchanged | 72.7% (69.1%) | | normal | 77.4% (70.4%) |
| +2 semitones | 79.6% (68.8%) | | 1.25× faster | 75.7% (70.4%) |
| −2 semitones | 67.8% (63.2%) | | noisy | 67.0% (61.7%) |

Pitch has no clear effect (the groups contain different utterances). Speed costs little; noise costs about 10 points.

| By category | Accuracy |
|---|---|
| Design notes (neck, sleeve, fabric, fit) | 88.1% (88.1%) |
| Order details (delivery, advance, total) | 85.7% (85.7%) |
| English numbers | 83.3% (83.3%) |
| Corrections (illa / maathu / thappu) | 77.8% (44.4%) |
| Tamil numbers | 76.9% (64.1%) |
| Commands and confirmations | 69.4% (69.4%) |
| Home shortcuts | 58.3% (58.3%) |
| Fractions (kaal / arai / mukkal) | 57.1% (57.1%) |
| Tamil field names | 50.0% (37.5%) |

Time to text is the same in every group (median 225–261 ms). It is Sarvam's processing plus the network from
this Mac, measured per request; on a phone add upload time for the chunk.

Per voice: 13 voices scored 100% (amit, ishita, shreya, sumit, anand, mani, vijay, shruti, suhani, kavitha,
rehan, rupali, aravind_ta_ads); the weakest were varun (0%), kabir and tanya (33%), ritu (42%) and rohan (44%),
each on only 2–3 utterances, so per-voice numbers are noisy.

## What was fixed (only spellings Sarvam actually returned)

Added to the parser, each with its real transcript as a test in `tests/voicefix.test.ts`:

| Heard | Now read as | Seen in |
|---|---|---|
| `patthu` | 10 | "Back neck patthu." |
| `pannirendu` | 12 | "Cleave pannirendu." ×3 |
| `araikku` | ½ | "Back neck eleven illa ten araikku." ×2 |
| `ila`, `ilath`, `ilaiyam` | correction (illa) | "Waist muppathu, ila irupathi onbathu." ×3, "…ilath thirty five" ×2, "…ilaiyam twenty nine" ×2 |
| `matrum`, `mattu`, `matru` | correction (maathu) | "Chest thirty six kaal matrum thirty six arai." ×2, "Length sixteen mattu fifteen.", "…are matru sixteen." |
| `malbo`, `maalbo` | chest (maarbu) | "Malbo thirty four.", "Maalbo thirty four." |
| `cleve`, `cleave` | sleeve | "Cleve pannirendu.", "Cleave pannirendu." ×2 |
| `munkazhuthu` | front neck | "Munkazhuthu seven." |

"matrum" also means "and"; a correction word never moves a value to a field that was named after it
("chest 34 matrum waist 28" still gives both), which is tested.

Not changed, and why:

- **"are" / "array" for arai** ("fourteen are" ×2, "fifteen, are matrum sixteen"): an everyday English word;
  reading it as ½ could misread other sentences.
- **Name spellings** ("Fatima" for Fathima, "Anita" for Anitha ×3, "Selfie" for Selvi): the app matches
  customer names exactly, so these are scored as misses. Looser name matching would help the Home shortcuts, but
  it is a behaviour change, so it is left for you to decide.
- **Mispronunciations by the synthetic voices** ("Shoulder thirty mukkal" for 13¾, "ezhubathi" for irupathi,
  "Off sleeve" for puff, "New Delhi-yil"): the audio was wrong, not the recognition.
- **One-off garbles** ("Sleeve tenukkal", "Arai olavu" for pazhaya alavu, "Rendaam" for venaam): seen once,
  no clear word to add.

## Cost of this test

Ledger in `voice-test/cost.json` (it rounds each clip up to a whole second, so it slightly over-counts):

| | Amount | Price | Cost |
|---|---|---|---|
| Text to speech, `bulbul:v3` | 1,678 characters | ₹3 per 1,000 | ₹5.03 |
| Text to speech, `bulbul:v4-flash` | 155 characters | ₹2 per 1,000 | ₹0.31 |
| Speech to text, `saaras:v4` | 568 s of audio (709 s as counted) | ₹0.49 per minute | ₹4.64–5.79 |
| **Total incl. 18% GST** | | | **about ₹13 at most** (cap was ₹30) |

All audio and transcripts are cached; re-scoring (`npx tsx scripts/voice-test.ts report`) costs nothing.

## Recommendation

**Keep Sarvam as the primary engine and Chrome's built-in speech as the fallback**, as the app does now.
This is not switched or changed by this report.

- **Sarvam** reads 73% of fields right on 300 synthetic clips across 41 of its voices plus 5 Mac voices
  (77–83% on its own voices), with fixes made from what it actually returned. It returns Tanglish in Latin
  letters, which the parser reads directly, and answers in about a quarter of a second.
- **Chrome** could not be measured on recordings (it ignores fake-microphone audio), so there is no number to
  compare. It works only in Chrome, needs Google's servers, and returns Tamil script that Alavu converts. It is
  already the automatic fallback when there is no key, or when Sarvam returns 402 (credits) or 429 (rate limit).
- **Cost difference**: Chrome is free. Sarvam speech-to-text is ₹0.49 per minute of speech sent (the mic only
  sends speech, not silence). If an order means about a minute of speech plus a few short spoken replies
  (a few hundred characters at ₹3 per 1,000), that is roughly ₹1 per order including GST.
- **Before deciding finally**, run the in-app Accuracy test with 3–5 real tailors or customers, once with each
  engine, in quiet and with the machine running. That is the only fair Chrome vs Sarvam comparison available.
