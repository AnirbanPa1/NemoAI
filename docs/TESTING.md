# Testing

| Check | Result |
|---|---|
| `npm run check` | TypeScript passed for the API and Expo app |
| `npm run lint` | Source lint passed after excluding generated exports |
| `npm test` | 19 tests passed, including real offline OCR, Groq transport mocks and PostgreSQL integration subtests |
| `npx expo export --platform web --output-dir dist-web` | Web bundle succeeded. The welcome screen rendered in headless Chrome. |
| `npx expo export --platform android --output-dir dist --max-workers 2` | Android JavaScript bundle succeeded with the Groq-era client and Expo Speech. |
| `npx expo prebuild --platform android --no-install` | Android project generated successfully |
| `npx expo-doctor` | 19 of 20 checks passed. The remaining warning concerns the generated local Android directory. The SVG dependency is deduplicated. |
| Android Gradle build | `gradlew :app:assembleRelease -PreactNativeArchitectures=x86_64` rebuilt the local APK and linked the native Expo Speech module. |
| Android emulator smoke | The earlier APK installed and cold-launched on the API 36 emulator. The welcome and create-account screens and navigation were visually checked. Playback in the updated APK still needs device verification. |

The integration suite applies the production SQL migration to an isolated PostgreSQL engine. It covers missing credentials, separate accounts, resumable draft state, preferences, income and expense CRUD, category and month filtering, budget uniqueness, goal contributions, genuine PDF upload and rendering, multi-page extraction, review and correction, overlapping import deduplication, summary recalculation, streaming transport, and conversation persistence and deletion. Synthetic auth tokens exercise the API ownership boundary without a live Supabase project.

Calculation tests cover integer amounts, formatting, date rollover, frequency normalization, transfers, refunds, budget remainder, savings progress, missing values, purchase impact and statement ambiguity. The AI tests send all eight example questions through the tool transport and check follow-up context and derived facts. The test model outputs are synthetic. Live language-model evaluation remains pending.

The Groq tests also verify the configured endpoint, strict extraction format, stream usage accounting, bounded retry and cancellation, quota reservations, and the data-control gate. The raster fixture verifies that local OCR finds both transactions and leaves them out of the ledger until confirmed. A Groq Free project key, configured data controls and a native speech-capable device are needed for live provider and audio verification.

## Native acceptance pass

The two Maestro flows in `apps/mobile/.maestro` cover the welcome and auth controls and an established user's workspace. The workspace flow requires a disposable, fully onboarded synthetic user supplied via `NEMO_E2E_EMAIL` and `NEMO_E2E_PASSWORD`. Maestro and live services are needed for the full run.

For a device acceptance pass, use a clean installation and a fresh account. Verify email confirmation, first login, progress restoration after termination, and manual setup with an unknown expense. Restart setup with voice and check denial, recording, transcript review and selective acceptance. Import the valid multi-page fixture, inspect both pages, fix an extracted category, then reimport the overlapping fixture. Inspect Home and Activity, add income and expense records, edit and remove them, and create a monthly budget, category budget and a goal. Add a contribution and verify the celebration. Ask the eight assessment questions and a follow-up, check the figures against the UI, reopen and delete the thread, then test reminders with the app closed and verify their destinations. Update the profile, log out and back in, and check persistence.
