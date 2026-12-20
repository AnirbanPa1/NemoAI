# Nemo assessment release report

## Changes and source files

| Area | Implementation |
|---|---|
| Character | [nemo.tsx](../apps/mobile/src/nemo.tsx) contains the 2.5D rig. [nemo-rig.png](../apps/mobile/assets/nemo-rig.png) preserves the supplied body, cheeks, hands and shading. The eyes, brows and mouth render separately. |
| Setup and voice | [setup.tsx](../apps/mobile/src/setup.tsx), [setup-draft.ts](../apps/mobile/src/setup-draft.ts), [voice.tsx](../apps/mobile/src/voice.tsx), and [voice-review.tsx](../apps/mobile/src/voice-review.tsx) persist unfinished work on the current device, format extracted amounts, and require one-by-one conflict decisions. Setup review includes confirmed statement imports. |
| Statements | [statements.ts](../apps/api/src/statements.ts), [statements.tsx](../apps/mobile/app/statements.tsx), and [pdf-preview.tsx](../apps/mobile/src/pdf-preview.tsx) add local pre-upload viewing, supported debit/credit and running-balance layouts, draft corrections, duplicate hints, retry and protected previews. [Synthetic PDFs](../test/README.md) provide repeatable inputs and expected results. |
| Notifications | [budget-alerts.ts](../apps/api/src/budget-alerts.ts) evaluates recorded changes before transaction commit. [push.ts](../apps/api/src/push.ts) implements an optional persistent Expo queue. [reminders.ts](../apps/mobile/src/reminders.ts), [spending-alerts.ts](../apps/mobile/src/spending-alerts.ts), and [monthly-summary.tsx](../apps/mobile/app/monthly-summary.tsx) handle device schedules, alert routing and recorded financial summaries. |
| AI | [assistant.ts](../apps/api/src/ai/assistant.ts) converts decimal voice amounts, uses current financial facts, and renders deterministic leads for common questions. It validates model monetary references before displaying or persisting them. [groq.ts](../apps/api/src/ai/groq.ts) retains the provider boundary, bounded retries, cancellation and usage tracking. |
| Financial and account UX | Home shows an active savings goal, distinguishes estimates from recorded cash flow, and links to relevant activity and budgets. Plan uses the server-confirmed completion transition for celebration. Profile opens the same conversation history as chat. |
| Security and deployment | [0003.sql](../apps/api/migrations/0003.sql) adds an alert uniqueness index, protected notification tables and direct API role revocations. [db.ts](../apps/api/src/db.ts) limits PostgreSQL to five connections per instance. [render.yaml](../render.yaml) uses a single free service with startup migrations and readiness checks. |

## Character behavior

Nemo supports idle, welcoming, happy, listening, thinking, responding, speaking, encouraging, concerned, celebrating, and recovery. Subtle breath, blinks and gaze use native animation drivers. Facial transitions respect reduce-motion settings. The rig stops looping when the app is backgrounded or its screen loses focus. Speech playback callbacks start and stop the mouth animation. This is visual speech approximation. When a new contribution crosses its goal target, Nemo plays a one-time squash-and-stretch reaction with restrained success feedback.

## Coverage and test evidence

The [27-row assessment matrix](ASSESSMENT_REQUIREMENTS.md) gives the original page and section, current status, verifications, and limitations. [Testing](TESTING.md) records executed commands. All eight assessment questions and four follow-ups were exercised with the actual Groq reasoning model. A synthetic recording exercised live Whisper and structured financial extraction. The [annotated live responses](LIVE_AI_EVALUATION.md) include tool arguments and expected figures, with qualifications for model commentary.

## Deployment

Render served the assessment backend revision `65c05bbdce47f08ed3ed52957735d8bdc8e667cb` at [Nemo API health](https://nemo-api-fa76.onrender.com/health). The live endpoint returned 200 with its matching revision header. Two disposable Supabase workspaces verified hosted PDF preview and import, exact-file rejection, real OCR, voice transcription and currency conversion, grounded chat, conversation saving and deletion, and cross-account isolation. An anonymous request to the protected summary returned 401. A live Supabase REST check returned permission errors for both external roles on all seven private tables, including the newly migrated notification tables.

Render uses the hosted PostgreSQL connection, Supabase project URL and public key for authentication, the Supabase service key for account deletion, and the backend-only Groq key. Optional model names and the data-controls flag remain server configuration. The mobile release uses only the public HTTPS base URL and public Supabase configuration. Do not enable Expo push until an EAS project and the Android or iOS push credentials have been provisioned.

Render Free may pause an idle instance and has 512 MB of RAM. The PDF worker processes one statement at a time per Render process, caps PDFs at 10 MB and 30 pages, and bounds OCR to 90 seconds. A 1,700-by-2,400-pixel RGBA render holds about 16 MB before PDF.js and Tesseract overhead. The small scanned fixture passed on Render. Peak production OCR memory with large or unusually shaped pages remains unmeasured. Groq Free limits apply per model, and an AI turn usually takes two requests. Manual financial management remains available during Groq rate limits. See the single [developer note](EVALUATION_NOTE.md).

## Android and iOS release status

The [signed assessment APK](../artifacts/Nemo-1.0.0-final.apk) is 64,424,548 bytes. Android package `app.nemofinance.mobile` version 1.0.0 includes `arm64-v8a` and `x86_64` and was verified with `apksigner` using APK Signature Scheme v2. It uses the existing Android Debug certificate for evaluator sideloading. The embedded bundle was checked for the Render HTTPS address and for the absence of server credential patterns. SHA-256 `57206d9f7e5aa1293e3f3c5fd5a8b78aa6c66641149c4b4bd30be587bd7380d8`.

An API 36 x86_64 emulator exercised the welcome and loading screens, live sign-in with an admin-confirmed synthetic account, session restoration, manual draft restoration after process termination, and local preview, upload, review and confirmation of the two-page statement. After completing setup, Home displayed 11 imported records and ₹32,101 in recorded December cash flow. Nemo chat streamed the same figure, with the Android composer and send control visible above the keyboard. The first emulator build surfaced a file-write race. The rebuilt APK passed draft restoration after switching to synchronous local writes. Evidence is stored locally under `.browser-test/final-live/`.

The iOS bundle identifier and EAS profile are prepared. Building and verifying TestFlight requires an iOS device or simulator, Apple signing, and appropriate EAS credentials.

## Submission decision

A physical ARM64 acceptance pass and the final walkthrough video are required before sending the APK to evaluators. The [demo script](DEMO_SCRIPT.md) uses synthetic data, includes a real PDF and a real AI question, and provides a truthful quota-exhaustion path.
