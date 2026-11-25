# Alavu · அளவு

A voice measurement book for neighbourhood tailors. It's a PWA (Next.js + TypeScript) that can be deployed to Vercel.

## Run

```bash
npm install
cp .env.example .env   # fill in keys you have; everything is optional
npm test               # parser + engine tests
npm run build && npm start
```

Use `npm run build && npm start` to test install and offline use, because the service worker only registers in a production build.

## Keys (`.env`, git-ignored)

| Key | Without it |
|---|---|
| `SARVAM_API_KEY` | Mic shows "Speech not configured"; use the "Type transcript" box. Voice replies use the browser's Tamil voice. |
| `ANTHROPIC_API_KEY` | No AI fallback; only the on-device Tanglish rules are used. |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Check-ins are kept in server memory (works in `next start`, not reliable on Vercel). Run `supabase/migrations/001_checkins.sql` first. |

## How it fits together

- `lib/parse.ts`: Tanglish rules that turn a transcript into events (numbers, kaal/arai/mukkal, corrections, dates, commands). They run on the phone, so they work offline.
- `lib/engine.ts`: the session state machine (check-in, draft, ambiguity and range checks, the save checklist, confirmation, saving, recall, trial notes, ready). It is pure and tested in `tests/`.
- `lib/recorder.ts`: the mic. It captures raw audio with 300 ms of pre-roll, cuts a chunk at each pause, and uploads 16 kHz WAV (Sarvam rejects the WebM/Opus that phone browsers record).
- `lib/repo.ts` + `lib/idb.ts`: IndexedDB storage. The draft is autosaved after every utterance.
- `app/api/*`: Sarvam speech-to-text and text-to-speech, the Claude fallback extractor (`/api/extract`, proposes JSON that the app re-validates), and the check-in relay.

## Valid ranges (inches), outside of which a value is flagged yellow

| Field | Min | Max |
|---|---|---|
| Length | 10 | 26 |
| Chest | 20 | 60 (from spec) |
| Waist | 18 | 60 |
| Shoulder | 10 | 20 |
| Sleeve length | 2 | 25 |
| Sleeve round | 6 | 24 |
| Armhole | 10 | 26 |
| Front neck depth | 3 | 14 |
| Back neck depth | 3 | 16 |
