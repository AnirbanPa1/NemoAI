# Developer note for evaluation

Nemo is a zero-budget evaluation project configured for Render Free, Supabase, and Groq’s free tier. The demo uses synthetic financial data.

- **First launch after inactivity.** Render Free spins the API down after 15 idle minutes. The first request can take about a minute while the service wakes. The app shows a connection message during this wait. [Render free service limits](https://render.com/docs/free#spinning-down-on-idle)
- **AI usage.** Groq quotas can temporarily limit chat, transcription, and AI-assisted categorization. Manual setup, transaction tracking, budgets, and goals still work while the API is available. [Groq rate limits](https://console.groq.com/docs/rate-limits)
- **Bank statements.** The Render backend accepts PDFs up to 10 MB and 30 pages. Large scans can take longer or time out. Android uses an installed local PDF viewer for pre-upload preview. Review every extracted row before importing. [Render Free compute](https://render.com/pricing)
- **Notifications.** Fixed reminders are scheduled on the device. Spending alerts appear in the running app. Closed-app remote push depends on native credentials and the availability of the free backend worker. [Expo push credentials](https://docs.expo.dev/push-notifications/push-notifications-setup/)
