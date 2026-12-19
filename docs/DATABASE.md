# Database

An `accounts` row keyed by the provider subject owns the profile, onboarding draft and preferences. The `records` table stores scoped, contract-validated financial records and statement jobs. The `statement_files` table stores PDF bytes privately and the `turns` table stores each completed question and answer. PostgreSQL row-level security blocks direct access by Supabase client roles. The Fastify API uses the database owner connection and applies the verified account ID in every workspace query.

Money uses integer minor units. Dates use ISO calendar notation and month keys use YYYY-MM. Unique indexes guard budget and statement scopes. The worker claims persisted jobs via `FOR UPDATE SKIP LOCKED`. Candidate rows stay outside the ledger until confirmation. Confirmation is a database transaction with an account lock, duplicate matching and an atomic state update. The account, statement and conversation foreign keys cascade on deletion.

PDF bytes and extracted candidates are retained until the user deletes the statement or account. Delete a confirmed statement to remove the PDF and its extraction review. The confirmed ledger rows can be edited or removed individually in Activity.
