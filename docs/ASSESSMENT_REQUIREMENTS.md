# Assessment traceability

The primary source is the 16-page PDF in [assessment](../assessment). The walkthrough shows account setup and paycheck frequency around 0:00–0:13, the dashboard around 0:27–0:33, and financial chat around 0:40. The reference also shows human-advisor matching and a subscription upsell. The written assessment leaves those outside the required scope.

The rows below track the original requirements. Verified rows passed an authoritative integration check for the stated requirement. Where a row also requires a mobile or live-provider journey, it stays Implemented or In progress until that journey is checked. The scoped unit counts are counts of these requirements. Submission remains outside the current work at the user's direction.

| ID | Original section | Page | Requirement | Status | Implementation | Associated checks | Verification and limitation |
|---|---|---:|---|---|---|---|---|
| A01 | 1 | 4 | Native splash and animated introduction | Verified | `app.json`, `app/index.tsx`, `src/ui.tsx` | Android emulator cold launch and visual inspection | x86_64 Android emulator; physical phones and iOS remain unverified |
| A02 | 2 | 4 | Register, verify email, log in and restore a session | Implemented | `app/auth.tsx`, `src/client.tsx` | Maestro welcome and workspace flows | Live Supabase and email delivery unverified |
| A03 | 2 | 4 | Private workspace with verified ownership | Verified | `server.ts`, `db.ts` | `api.test.ts` | Injected auth verifier, real routes and isolated PostgreSQL |
| A04 | 3 | 4 | Name, age, employment and occupation | Implemented | `src/setup.tsx`, `contracts/src/index.ts` | `api.test.ts` profile round trip | Mobile interaction unverified |
| A05 | 3 | 5 | Primary and additional income, amounts and pay frequency | Implemented | `src/setup.tsx`, `finance.ts` | `finance.test.ts`, `api.test.ts` | Stored and normalized in tests; onboarding UI unverified |
| A06 | 3 | 5 | Expense category estimates, savings, debt and commitments | Implemented | `src/setup.tsx`, `finance.ts` | `finance.test.ts`, `api.test.ts` | Tests verify unknown amounts and commitment exclusions |
| A07 | 3 | 5–6 | Financial intentions and challenges | Implemented | `src/setup.tsx`, `server.ts` | `api.test.ts` profile round trip | Live personalization unverified |
| A08 | 3 | 6–7 | Manual setup without statement, save, resume and edit | Implemented | `app/setup.tsx`, `src/setup.tsx`, `server.ts` | `api.test.ts` progress and completion | Device restart unverified; progress saves at explicit checkpoints |
| A09 | 3 | 7 | Voice setup with editable extraction | Implemented | `src/voice.tsx`, `ai/assistant.ts`, `ai/groq.ts` | `provider.test.ts` mocked extraction | Live Groq transcription and microphone permission unverified |
| A10 | 3 | 6 | Actual PDF upload, status and readable failures | Verified | `statements.ts`, `app/statements.tsx` | `api.test.ts` multipart, queued, ready and failed | API lifecycle verified; device picker and progress unverified |
| A11 | 3 | 6 | Preview the actual selected bank PDF | In progress | `statements.ts`, `app/statements.tsx` | `api.test.ts` protected page PNG | Preview is available once uploaded; pre-upload native rendering is pending |
| A12 | 3 | 6 | Extract date, description, amount, direction and category | Verified | `statements.ts`, `statement-ocr.ts` | `api.test.ts`, `finance.test.ts` | Both text and scanned PDF fixtures use supported row formats. Scans use local English OCR. |
| A13 | 3 | 6 | Review, correct and import data into the financial workspace | Verified | `statements.ts`, `server.ts`, `app/statements.tsx` | `api.test.ts` correction, confirmation and overlapping imports | Verified across upload, review API, ledger and summary; device UI unverified |
| A14 | 4 | 7 | Dashboard, recorded figures, estimates, savings, spending, activity, budgets and goals | Implemented | `home.tsx`, `finance.ts` | `finance.test.ts`, `api.test.ts` | Financial totals tested; native UI unverified |
| A15 | 5 | 8 | Add, edit and remove income | Verified | `activity.tsx`, `server.ts` | `api.test.ts` | API CRUD and recalculation verified |
| A16 | 5 | 8 | Expense CRUD and category/date activity filters | Verified | `activity.tsx`, `server.ts` | `api.test.ts` | API CRUD, ownership and filtering verified |
| A17 | 5 | 8 | Monthly and category budgets, spending and remainder | Verified | `plan.tsx`, `finance.ts` | `api.test.ts`, `finance.test.ts` | Budget CRUD and category overspend calculations verified |
| A18 | 5 | 8 | Savings targets, contributions and progress | Verified | `plan.tsx`, `finance.ts`, `server.ts` | `api.test.ts`, `finance.test.ts` | Contributions and ownership verified; device celebration unverified |
| A19 | 5 | 8 | Updates reflected in dashboard and AI | Implemented | `finance.ts`, `server.ts`, `ai/assistant.ts` | Recalculation and mocked tool tests | Live-model answers after changes unverified |
| A20 | 6 | 3, 8–9 | Recognizable supplied mascot, animation, expressions and reactions | Implemented | `assets/nemo-*.png`, `src/ui.tsx` | Expo export, source review | Three expressions, animated motion and supplied savings pose; no native visual pass yet |
| A21 | 7 | 9–11 | Natural grounded chat, example questions, follow-ups, next steps and clarification | Implemented | `ai/groq.ts`, `ai/assistant.ts`, `server.ts`, `nemo.tsx` | `provider.test.ts` | The tested Groq transport uses mock responses. Live answer quality and native read aloud remain unverified. |
| A22 | 7 | 10 | Personalized financial insights | Implemented | `finance.ts`, `home.tsx` | Financial tests | Dashboard uses deterministic recorded spending, budget and subscription conditions |
| A23 | 7 | 10–11 | Saved conversations, view, continue, create and delete | Implemented | `server.ts`, `nemo.tsx` | `api.test.ts`, `provider.test.ts` | Backend read/delete isolation tested; live creation and continuation unverified |
| A24 | 8 | 11 | Budget and savings reminders, spending alerts, monthly summaries, preferences and deep links | In progress | `reminders.ts`, `profile.tsx`, `app/_layout.tsx` | `api.test.ts` preferences | Local reminder links open the corresponding view. Budget threshold alerts depend on a refresh. Monthly notification links to previous month. Closed-app delivery unverified |
| A25 | 9 | 11–12 | Main navigation, personal and financial settings, privacy and logout | Implemented | `app/(tabs)`, `profile.tsx`, `src/setup.tsx` | Expo export, Maestro workspace flow | Native usability and live account management unverified |
| A26 | Technology | 12–14 | Expo, React Native, Node and database prototype | Implemented | `apps/mobile`, `apps/api`, `packages/contracts` | TypeScript, lint, backend integration and Expo export | Full live-provider user journey unverified |
| A27 | Submission | 14–15 | APK or TestFlight, walkthrough video and submission | Blocked | `eas.json`, `docs/DEMO_SCRIPT.md` | Deferred | Deferred at the user's direction |

## Coverage

Of 26 in-scope rows, 9 are Verified (34.6%), 15 are Implemented with full verification still pending (57.7%), and 2 are In progress (7.7%). Row A27 is deferred and excluded from the denominator. These percentages measure the rows in this matrix. Full mobile workflows require separate device verification.

## Additional brief requirements

The companion implements a purchase impact calculator, streams Groq output, and stores conversation turns only after a completed answer. Expo Speech reads answers aloud through the device engine. The selected PDF preview is server-rendered after upload and statement parsing has explicit format limits. Voice and chat use a server-side Groq key and require Zero Data Retention confirmation.
