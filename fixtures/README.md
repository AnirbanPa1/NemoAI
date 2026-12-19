# Synthetic fixtures

The fixtures describe a fictitious INR workspace. Nothing in this directory is loaded when a user registers. Generate the files with `node apps/api/test/make-fixtures.ts`.

The single-page and multi-page statements each contain 11 rows and December 2026 recorded totals of ₹54,000 income and ₹21,899 net expenses. Recorded cash flow is ₹32,101. The ₹4,000 internal transfer is excluded and the ₹500 refund offsets recorded expenses. The duplicate is byte-identical to the single-page statement. The overlap contains the second page's five rows. The ambiguous purchase lacks a debit or credit marker and remains excluded until corrected. The unsupported PDF has no parsable transactions.

`workspace.json` contains the example profile, December budgets, an emergency fund goal and 33 recorded transactions across three months. Net recorded expenses are ₹21,549 in October, ₹21,749 in November and ₹21,899 in December. Recorded income is ₹54,000 each month.

`statement-scanned.pdf` is an image-only synthetic scan. The two rows are ₹14,000 of rent and ₹54,000 of salary. The integration test runs local OCR and verifies both rows reach review without entering the ledger.
