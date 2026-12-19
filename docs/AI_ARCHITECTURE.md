# AI architecture

The API uses a provider-independent service for generation, streaming, function calling, schema-constrained extraction and transcription. The Groq adapter calls Groq's OpenAI-compatible endpoints with a server-only `GROQ_API_KEY`. The default models are `openai/gpt-oss-120b` for reasoning, `openai/gpt-oss-20b` for extraction, and `whisper-large-v3-turbo` for transcription. The `GROQ_REASONING_MODEL`, `GROQ_EXTRACTION_MODEL`, and `GROQ_TRANSCRIPTION_MODEL` settings can override them. Extraction model overrides must support strict structured outputs. Groq is the sole hosted AI provider configured by the app. Read aloud uses Expo Speech and the native device speech engine.

Chat makes a tool-selection call and then a generation request. Arguments are validated and the tool reads only the authenticated account. Balances, budgets, summaries and purchase arithmetic use deterministic backend calculations. The tool payload excludes raw statement descriptions, user names, custom category labels, record IDs and free-form profile notes. History is limited to the six most recent turns within a byte budget. The adapter bounds serialized context size and model output. The client can stop a stream, and only completed responses are stored.

Voice setup sends a consented recording with a generic filename to Groq. The draft extraction receives a length-limited transcript with recognizable identifiers removed. Users should keep account details, passwords and addresses out of recordings and messages. Extracted fields are validated against the onboarding contract and remain drafts until accepted. Cancel or leave the voice screen to interrupt transcription. Statement PDFs are processed with PDF.js via `pdf-parse`. Tesseract runs locally on likely scanned pages with packaged English language data. Optional, consented statement categorization only shares generic allowlisted keywords. Recognized rows on scanned pages start excluded from import until reviewed.

## Operating on the free plan

Use a Groq Free project and enable [Zero Data Retention](https://console.groq.com/settings/data-controls) before setting `GROQ_DATA_CONTROLS_CONFIRMED=true`. This setting records the operator's confirmation. Review the applicable [Groq Services Agreement](https://console.groq.com/docs/legal/services-agreement) and your project's terms before enabling AI for real users. Use synthetic data for development and demos. Groq retains usage metadata under its published [data controls](https://console.groq.com/docs/your-data).

PostgreSQL atomically reserves each upstream attempt, including retries, against model-per-minute, model-per-day and account-per-day request quotas. Defaults are 8, 90 and 20 respectively, with UTC day boundaries. Set `AI_MODEL_REQUESTS_PER_MINUTE`, `AI_MODEL_REQUESTS_PER_DAY`, and `AI_ACCOUNT_REQUESTS_PER_DAY` to match your [Groq organization limits](https://console.groq.com/docs/rate-limits). Groq separately enforces its organization token and audio limits. The adapter honors short Retry-After waits, bounds exponential retries and stops on disconnect. Longer provider limits return a retry hint to the client. Optional category suggestions leave local results available when quotas are exhausted.

Daily token usage is aggregated by provider model in `ai_usage` from Groq's reported completion and streaming metadata. Retries, failed requests and audio requests count against request quotas. Transcription JSON does not report usage tokens. Daily model rows expire after 30 days, and other counters expire after two days. Usage rows contain counts and bucket timestamps. Account quota buckets also contain the internal account identifier and are deleted with the account.

Inspect daily usage with a server database connection.

```sql
SELECT bucket, substring(scope FROM 7) AS model, requests, input_tokens, output_tokens
FROM ai_usage
WHERE scope LIKE 'model:%'
ORDER BY bucket DESC, model;
```
