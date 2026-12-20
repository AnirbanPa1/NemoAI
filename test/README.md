# Nemo manual verification

Use a fresh test account with currency set to INR. For the required setup fields, you can use **Asha Rao**, age **29**, employment **Employed**. All statements are synthetic. Copy the PDFs to your phone, then open **Activity → Import PDF**. For the calculation checks, use the month controls on **Home** and **Plan** to select **December 2026**.

## Statement imports

Run the first four checks in order using the same account.

| File | What to check |
| --- | --- |
| [01-december-statement.pdf](01-december-statement.pdf) | Preview both pages. Review 11 rows and confirm all of them without changing the amounts, types, or categories. December Activity should contain 11 transactions. |
| [02-exact-duplicate.pdf](02-exact-duplicate.pdf) | Upload after file 01. Nemo should reject it as already uploaded. December still has 11 transactions. |
| [03-overlapping-statement.pdf](03-overlapping-statement.pdf) | The PDF repeats five December rows. Review and confirm all five. The screen should show **0 transactions added** because all five were duplicates. December still has 11 transactions. |
| [04-november-statement.pdf](04-november-statement.pdf) | Import all four rows. November has 4 transactions and the totals below. December stays at 11. Nemo can identify one repeated subscription in December, totaling ₹299. |

### Expected recorded totals

| Month | Income | Gross expenses | Refunds | Net expenses | Recorded cash flow |
| --- | ---: | ---: | ---: | ---: | ---: |
| November 2026 | ₹48,000 | ₹14,299 | ₹0 | ₹14,299 | ₹33,701 |
| December 2026 | ₹54,000 | ₹22,399 | ₹500 | ₹21,899 | ₹32,101 |

The December file includes a ₹4,000 transfer. It appears in Activity and is excluded from income, expenses, and cash flow. The ₹500 Shopping refund reduces that category from ₹1,700 to ₹1,200.

| December category | Net spending |
| --- | ---: |
| Housing | ₹14,000 |
| Groceries | ₹2,400 |
| Utilities and bills | ₹1,250 |
| Shopping | ₹1,200 |
| Healthcare | ₹1,100 |
| Transportation | ₹850 |
| Entertainment | ₹800 |
| Subscriptions | ₹299 |

### Review and error cases

Use these after the calculation checks, or leave them unconfirmed to preserve the December baseline.

| File | What to check |
| --- | --- |
| [05-ambiguous-amount.pdf](05-ambiguous-amount.pdf) | The ₹25.50 purchase is flagged and excluded by default. The ₹6 transport expense is included. Confirming with the defaults adds only ₹6 to December expenses. To include the purchase too, choose its direction before confirming. |
| [06-scanned-statement.pdf](06-scanned-statement.pdf) | OCR should find ₹14,000 of rent and ₹54,000 of salary on an image-only page. Both rows start excluded for review. Leave the scan unconfirmed if you are continuing the calculation checks. On a fresh account, selecting and importing both gives ₹40,000 recorded cash flow. |
| [07-no-transactions.pdf](07-no-transactions.pdf) | This is a valid PDF. Processing should report that it found no supported transaction rows. Activity should stay unchanged. |
| [08-invalid-file.pdf](08-invalid-file.pdf) | This file intentionally has a `.pdf` extension but contains plain text. Nemo or the device’s picker should reject it. Activity should stay unchanged. |
| [09-debit-credit-balance.pdf](09-debit-credit-balance.pdf) | Use a separate synthetic account. Two rows should be extracted. The expected totals are ₹1,23,456 income, ₹1,234.56 net expenses, and ₹1,22,221.44 cash flow. The row with both debit and credit filled should be skipped. The running balances should never appear as transaction amounts. |

## Calculation checks

Start from the December baseline. Keep Groq off for these checks if you want to test the core finance features independently of AI usage limits.

### Monthly estimates

In **Profile → Edit personal and financial profile**, enter monthly income of ₹52,000 and a quarterly income source of ₹12,000. Enter monthly expenses of ₹14,000 for Housing, ₹4,000 for Groceries, and ₹2,000 for Other. Add a ₹3,000 monthly commitment as **Separate from expense estimates**. Add another ₹1,000 commitment as **Already included in estimates**.

| Check | Expected |
| --- | ---: |
| Estimated monthly income | ₹56,000 |
| Estimated monthly expenses | ₹23,000 |
| Estimated monthly remainder | ₹33,000 |
| Recorded December cash flow | ₹32,101 |

### Budgets and savings

Create the following budgets in **Plan** with **December 2026** selected.

| Budget | Limit | Recorded spend | Expected result |
| --- | ---: | ---: | --- |
| Overall | ₹25,000 | ₹21,899 | ₹3,101 remaining |
| Shopping | ₹1,500 | ₹1,200 | ₹300 remaining |
| Housing | ₹13,000 | ₹14,000 | ₹1,000 over budget |

Create a **₹10,000** savings goal with **₹4,000** already saved. Record a **₹2,500** contribution dated **2026-12-15**. The goal should show **₹6,500 saved**, **₹3,500 to go**, and **65%** progress. Recorded December cash flow remains **₹32,101**.

### Add, edit, and delete a transaction

Use a Shopping expense dated **2026-12-18**. Leave the estimates and budgets in place.

| Action | December net expenses | December cash flow | Shopping budget result |
| --- | ---: | ---: | --- |
| Add an expense of ₹1,250 | ₹23,149 | ₹30,851 | ₹950 over budget |
| Edit that expense to ₹750 | ₹22,649 | ₹31,351 | ₹450 over budget |
| Delete that expense | ₹21,899 | ₹32,101 | ₹300 remaining |

### Check a proposed purchase

**Nemo → Check a purchase** uses your phone’s current month. Run this example in December 2026, or record the same baseline transactions and budgets in your current month. From the baseline, enter a **₹1,000 Shopping purchase** and **₹500** in additional planned savings.

| Output | Expected |
| --- | ---: |
| Recorded remainder after purchase | ₹30,601 |
| Estimated remainder after purchase | ₹31,500 |
| Overall budget after purchase | ₹2,101 |
| Shopping budget after purchase | −₹700 |

The purchase is hypothetical. Return to Home and Activity to confirm that it did not add a transaction or change the recorded totals.
