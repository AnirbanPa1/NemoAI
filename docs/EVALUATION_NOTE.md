# Developer note for evaluation

Nemo is a zero-budget evaluation project configured for Render Free, Supabase, and Groq’s free tier. The demo uses synthetic financial data.

- **First launch after inactivity.** Render Free spins the API down after 15 idle minutes. The first request can take about a minute while the service wakes. The app shows a connection message during this wait. [Render free service limits](https://render.com/docs/free#spinning-down-on-idle)
- **AI usage.** Groq quotas can temporarily limit chat, transcription, and AI-assisted categorization. Manual setup, transaction tracking, budgets, and goals still work while the API is available. [Groq rate limits](https://console.groq.com/docs/rate-limits)
- **Bank statements.** The Render backend accepts PDFs up to 10 MB and 30 pages. Large scans can take longer or time out on free compute. The statement worker runs PDF parsing and OCR on the server, then the app asks you to review the extracted rows. Vercel Functions’ 4.5 MB request limit would require a separate upload path for larger files. [Vercel request limits](https://vercel.com/docs/functions/limitations#request-body-size)
