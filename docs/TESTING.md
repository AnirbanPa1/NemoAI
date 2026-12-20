# Testing

## Executed checks

| Command or environment | Result |
|---|---|
| `npm run check` | Passed TypeScript for the API and mobile app. |
| `npm run lint` | Passed repository ESLint checks. |
| `npm test` | 23 tests passed. They exercise real PDF.js, real local Tesseract, two synthetic owners, PostgreSQL migrations and route behavior in PGlite, and mocked Groq transport. |
| `npx expo install --check` | Dependencies up to date. Aligned Expo, Router, Notifications and Worklets with Expo's compatible versions. |
| `npx expo-doctor` | 20 of 20 checks passed. |
| `npx expo export --platform android --max-workers 2` | Android Hermes bundle and assets exported successfully. |
| Gradle `assembleRelease` and `apksigner verify` | APK compiled and its v2 signature verified. Both ARM64 and x86_64 are packaged. Installed on an API 36 x86_64 emulator. |
| Live Groq acceptance harness | Eight example questions, four follow-ups and a missing-data case streamed from the real provider. Expected deterministic figures matched. Live Whisper and structured extraction processed synthesized audio. See [full responses](LIVE_AI_EVALUATION.md). |
| Render HTTPS and Supabase REST | Health returned 200 on the new revision. Two synthetic workspaces verified PDF upload, authenticated previews, duplicate rejection, OCR, hosted Whisper and voice extraction, streamed chat and conversation privacy. Private tables returned PostgreSQL permission errors for anonymous and authenticated external roles. |

The backend suite covers exact and overlapping PDFs, debit and credit columns with running balances, separate supported date formats, invalid input, authenticated previews, correction, deduplication, import totals, OCR, failed retry and stale-job recovery. It checks alert thresholds after edits, deduplication and ownership, contribution completion, stored conversations and consent, cancellation, quotas, redaction, and streaming suppression of unsupported monetary claims. The suite re-applies the production migrations and then tests both external database roles.

## Native acceptance

The signed APK installed and launched on a 540 × 1110 API 36 emulator. The native check used the hosted API and an admin-confirmed Supabase account. It verified sign-in and session restoration, name/age/employment persistence after force-stop, local preview of both pages of the December PDF before upload, confirmation of 11 rows, completion of onboarding, and the resulting Home screen. Both the hosted API and Home showed ₹54,000 income, ₹21,899 net expenses and ₹32,101 cash flow. The first Android check exposed the draft-write race that was corrected and re-tested in the final signed APK.

Profile's AI consent toggle enabled the native chat. The text box and send control remained visible with the keyboard open. The hosted chat stream included ₹32,101 of recorded December cash flow, consistent with Home. The conversation appeared in the native history drawer. The read-aloud control changed to its stop state, but emulator audio output was not independently verified.

Use [the synthetic fixtures and metrics](../test/README.md). Verify the signed APK with a fresh account over HTTPS on a physical ARM64 phone. Include the genuine email confirmation round trip, native microphone capture and denial, draft resume after process termination, PDF preview and upload, duplicate imports, spending and savings workflows, real TTS playback, cancellation, notification permissions and taps with the app closed, logout, and account persistence. Notification scheduling, native permissions, and provider availability can differ by device. Remote notification delivery requires Expo push credentials. Synthetic accounts with email confirmed by the operator exercise sign-in without covering email delivery.
