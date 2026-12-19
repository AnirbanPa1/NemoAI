# Nemo engineering report

## Implementation

The Expo application includes welcome and authentication, guided manual and voice setup, PDF statement selection, upload and review, a monthly dashboard, filtered transaction activity, budgets, goals and contributions, streamed Nemo chat and history, a purchase calculator, and profile and notification preferences. New accounts start empty. The [assessment matrix](ASSESSMENT_REQUIREMENTS.md) links the original PDF page numbers to code, tests, and outstanding verification.

The Fastify API uses Drizzle over PostgreSQL. Migration `0001.sql` creates account-scoped storage for financial records, private PDF bytes and conversational turns. Statement work is claimed from the database and confirmed imports update the ledger atomically. Financial amounts use integer minor units. Recorded income and net expenses, recurring estimates and savings contributions remain distinct.

Nemo uses the supplied savings illustration and generated sprites derived from the supplied waving pose. The matching sprites have individual listening and concern expressions. The runtime animates the sprite, shadow and listening indicator, respecting reduced-motion settings. The native splash and launcher use the mascot.

## AI, privacy and security

Supabase issues user sessions, the API verifies their subject, and native storage uses Secure Store. Development requires a configured Supabase project. Statement bytes stay in account-scoped PostgreSQL storage behind authenticated routes. AI consent gates Groq voice transcription and chat. Groq receives audio for voice setup, minimized summary facts for chat, and generic keywords for optional statement categorization. Model output streams through the API, and completed answers are persisted.

The tool uses the same financial calculation service as Home. A deterministic purchase scenario includes recorded and estimated remainder plus any relevant budget constraints. Provider transport tests use synthetic responses. A live AI evaluation is still required to establish answer accuracy, clarification behavior and grounding in realistic conversations.

## Verification and gaps

See [testing](TESTING.md) for executed commands and the distinction between live and synthetic checks. PDF.js handles selectable text and locally renders likely scanned pages for English Tesseract OCR. Both paths use explicit row layouts. The actual page preview appears after upload and before import confirmation. Automated checks validate PDF rendering and record totals. Native picker behavior still needs device testing.

The first two Android package attempts hit the Windows path-length limit in generated gesture-handler object files. The Expo config plugin now stages native objects at the workspace root on Windows and sets a 250-character CMake object-path limit. The longest measured generated path in the emulator build was 248 characters. The project also pins one version of the SVG native module. [CMake object path limits](https://cmake.org/cmake/help/latest/variable/CMAKE_OBJECT_PATH_MAX.html)

Gradle subsequently built the [local x86_64 Android emulator APK](../apps/mobile/android/app/build/outputs/apk/release/app-release.apk). The earlier build installed and cold-launched on an API 36 emulator. The welcome screen rendered with the supplied visual identity, and tapping Get started opened account creation. The current APK has been rebuilt with the native Expo Speech module. Live Groq calls and device speech playback still need verification. The local package uses the development signing key and has no hosted API configuration. ARM phone installation and production signing remain pending.

Local reminders can be scheduled for budgets, goals and monthly reviews. A threshold alert is evaluated on refreshed budget data. Real notification delivery and deep links still need a device check. The current monthly reminder opens the previous month's financial review.

## Configuration and deployment

The API uses `DATABASE_URL`, `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Account deletion also uses `SUPABASE_SERVICE_ROLE_KEY`. AI uses `GROQ_API_KEY` and requires `GROQ_DATA_CONTROLS_CONFIRMED=true` after enabling Groq Zero Data Retention. See [AI architecture](AI_ARCHITECTURE.md) for model and quota configuration. `PORT` defaults to 3000. Set `WEB_ORIGIN` to permit an approved web origin during development.

The app uses `EXPO_PUBLIC_API_URL`, `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_ANON_KEY`. Configure `nemofinance://auth` as a Supabase callback. Follow the [setup guide](../README.md) to apply the migration and run the API and Expo app. The original brief specifies public API hosting and a signed assessment build. Those submission steps are deferred. For later TestFlight, the bundle ID and production EAS profile are present. Apple signing, an iOS build and TestFlight verification remain pending.
