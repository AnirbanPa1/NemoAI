# Live Groq acceptance evidence

The backend evaluation harness called the configured real Groq models with synthetic data and streamed the results through Nemo’s monetary guard. Native microphone capture, Firebase/APNs, and a physical phone’s network were outside this run. Windows text-to-speech supplied the recording. The harness records provider usage separately from the public API’s per-account quota. The default public API allows 20 provider requests per account per UTC day, and typical chat and voice turns each need two. The shorter demo fits within that quota. Use sessions across the UTC reset to rerun the entire sequence in a single app workspace. [Groq free-tier model limits](https://console.groq.com/docs/rate-limits)

## Voice extraction

Whisper transcribed the recording. The extracted salary, groceries, and savings were ₹54,000 per month, ₹3,000 per month and ₹10,000. The initial extraction used the wrong scale. The final run passed after decimal currency strings were converted to minor units in Node.

## 1. How much money do I have left this month?

- Lookup read_finances {"month":"2026-12","purchaseAmount":null}
- Tool data for 2026-12 included ₹54,000 recorded income, ₹21,899 net expenses, ₹32,101 cash flow, and ₹299 net subscriptions.
- Expected amounts matched ₹32,101
- Provider calls 2 with 1087 input and 231 output tokens.

> For December 2026, recorded income was **₹54,000** and net expenses were **₹21,899**, giving recorded cash flow of **₹32,101**.
>
> You have ₹32,101 left for the rest of December 2026 ₹32,101.
>
> - This is the recorded remaining amount after all logged income and expenses for the month.
> - It does **not** include the education payment, which is not yet counted in expenses.
> - Your estimated remaining balance, based on projected income and spending, would be ₹24,302 ₹24,302.
> - If you want a clearer picture, consider adding any unrecorded expenses (e.g., the education payment) or confirming all income sources are captured.
>
> **Next steps**
> 1. Add the education payment (₹4,500) to your expenses to see the adjusted remaining balance.
> 2. Review any missing expense categories (you have 1 unpriced category) to improve accuracy.

## 2. Where am I spending most of my money?

- Lookup read_finances {"month":"2026-12","purchaseAmount":null}
- Tool data for 2026-12 included ₹54,000 recorded income, ₹21,899 net expenses, ₹32,101 cash flow, and ₹299 net subscriptions.
- Expected amounts matched Housing, ₹14,000
- Provider calls 2 with 1539 input and 208 output tokens.

> **Housing** was your largest recorded expense category in December 2026 at **₹14,000**.
>
> Your largest recorded expense category this month is **Housing** at **₹14,000** ₹14,000.
>
> - Housing (₹14,000) makes up the biggest share of the ₹21,899 total expenses.
> - The next biggest categories are Groceries (₹2,400) and Utilities & bills (₹1,250).
> - One expense category is still missing from the records, so the picture isn’t complete.
>
> **Next steps**
> 1. Review the housing costs to see if any can be reduced (e.g., negotiate rent or utilities).
> 2. Add the missing expense category to get a fuller view of where your money goes.

## 3. How much should I save from my paycheck?

- Lookup read_finances {"month":"2026-12","purchaseAmount":null}
- Tool data for 2026-12 included ₹54,000 recorded income, ₹21,899 net expenses, ₹32,101 cash flow, and ₹299 net subscriptions.
- Expected amounts were evaluated qualitatively.
- Provider calls 2 with 1895 input and 301 output tokens.

> A savings target depends on your upcoming expenses and the goal you want to fund.
>
> Based on the recorded cash flow for December 2026, you have **₹32,101** left after all logged income and expenses ₹32,101.
>
> A common guideline is to aim to save **20 %** of net income. - Since you already have ₹32,101 remaining, you could allocate a portion of that to savings while covering upcoming commitments (e.g., the education payment of ₹4,500).
> - Your current savings contribution is ₹0, so any amount you set aside now will start building your goal to “Build savings.”
> - Remember that the ₹4,500 education payment isn’t yet reflected in expenses, so deduct that before deciding on a final savings amount.
>
> **Next steps**
> 1. Decide on a savings percentage (e.g., 20 %) and apply it to your net income to set a target amount.
> 2. Record the education payment and any other pending expenses, then allocate the desired savings from the adjusted remaining balance.

## 4. Can I afford to spend more this month?

- Lookup read_finances {"month":"2026-12","purchaseAmount":null}
- Tool data for 2026-12 included ₹54,000 recorded income, ₹21,899 net expenses, ₹32,101 cash flow, and ₹299 net subscriptions.
- Expected amounts were evaluated qualitatively.
- Provider calls 2 with 2379 input and 259 output tokens.

> Your recorded cash flow for December 2026 is **₹32,101**. Affordability also depends on upcoming bills, unrecorded activity, and your savings plans.
>
> You have **₹32,101** of recorded cash flow left for December 2026 ₹32,101.
>
> - That amount is what’s still available after all logged income and expenses.
> - Your estimated remaining balance after projected income and expenses is ₹24,302 ₹24,302, showing a more conservative view.
> - One expense category is still missing, so the true spendable amount could be lower.
>
> **Can you afford more?**
> Yes, you could spend additional discretionary money, but the safe amount is the recorded remaining ₹32,101 minus any pending commitments (e.g., the education payment).
>
> **Next steps**
> 1. Record the education payment (₹4,500) to see the updated remaining balance.
> 2. Add the missing expense category to ensure you have a complete picture before deciding on extra spending.

## 5. How much am I spending on subscriptions?

- Lookup read_finances {"month":"2026-12","purchaseAmount":null}
- Tool data for 2026-12 included ₹54,000 recorded income, ₹21,899 net expenses, ₹32,101 cash flow, and ₹299 net subscriptions.
- Expected amounts matched ₹299
- Provider calls 2 with 2383 input and 181 output tokens.

> You recorded **₹299** in net subscription expenses for December 2026.
>
> You are spending **₹299** on subscriptions this month ₹299.
>
> - The single recorded subscription totals **₹299**.
> - This amount is part of your discretionary spending (alongside Shopping ₹1,200 and Entertainment ₹800).
> - One expense category is still missing, so the overall subscription share could be slightly different if other recurring services aren’t logged.
>
> **Next steps**
> 1. Verify that all recurring services (e.g., streaming, magazines) are captured in the subscription list.
> 2. If you add any new subscriptions, record them to keep the total accurate.

## 6. How can I reduce my monthly expenses?

- Lookup read_finances {"month":"2026-12","purchaseAmount":null}
- Tool data for 2026-12 included ₹54,000 recorded income, ₹21,899 net expenses, ₹32,101 cash flow, and ₹299 net subscriptions.
- Expected amounts were evaluated qualitatively.
- Provider calls 2 with 2341 input and 240 output tokens.

> Start by comparing your largest recorded categories with the expenses you can change.
>
> You have ₹21,899 of recorded expenses this month ₹21,899. Cutting costs in a few high‑impact categories can free up more of the ₹32,101 remaining balance ₹32,101.
>
> **Where you can trim**
> - **Housing ₹14,000** – Look for cheaper rent, roommate options, or negotiate utilities.
> - **Groceries ₹2,400** – Plan meals, buy in bulk, and compare store prices.
> - **Transportation ₹850** – Use public transit, car‑pool, or walk when possible.
> - **Subscriptions ₹299** – Review the single service and cancel if it’s unused.
>
> **Quick actions**
> 1. List any discretionary purchases (Shopping ₹1,200, Entertainment ₹800) you can postpone or reduce.
> 2. Record any missing expense category so you see the full picture before making cuts.

## 7. What are my biggest financial commitments?

- Lookup read_finances {"month":"2026-12","purchaseAmount":null}
- Tool data for 2026-12 included ₹54,000 recorded income, ₹21,899 net expenses, ₹32,101 cash flow, and ₹299 net subscriptions.
- Expected amounts matched ₹4,500
- Provider calls 2 with 2303 input and 249 output tokens.

> Your largest listed monthly commitment is **Education payment** at **₹4,500**.
>
> Your biggest financial commitments this month are:
>
> - **Education payment ₹4,500** ₹4,500 (not yet counted in expenses).
> - **Housing ₹14,000** ₹14,000 – the largest expense category.
> - **Existing debt ₹65,000** ₹65,000 – outstanding balance that still accrues interest.
>
> These three items represent the bulk of your outflows and obligations for December 2026.
>
> **What to watch**
> - The education payment is separate from recorded expenses, so adding it reduces the recorded remaining balance.
> - Housing is a fixed cost; consider any ways to lower rent or share utilities.
> - Debt repayment isn’t reflected in the monthly expense total, but it affects your overall cash flow.
>
> **Next steps**
> 1. Record the education payment to see the updated remaining cash.
> 2. Add any other recurring commitments (e.g., loan installments) to get a full commitment picture.

## 8. Am I spending more than I earn?

- Lookup read_finances {"month":"2026-12","purchaseAmount":null}
- Tool data for 2026-12 included ₹54,000 recorded income, ₹21,899 net expenses, ₹32,101 cash flow, and ₹299 net subscriptions.
- Expected amounts matched ₹54,000, ₹21,899
- Provider calls 2 with 2317 input and 239 output tokens.

> For December 2026, recorded income was **₹54,000** and net expenses were **₹21,899**, giving recorded cash flow of **₹32,101**.
>
> Your actual cash flow shows a surplus, not a shortfall.
>
> - **Actual income:** ₹54,000 ₹54,000
> - **Actual expenses:** ₹21,899 ₹21,899
> - **Actual remaining balance:** ₹32,101 ₹32,101
>
> Since your recorded expenses are well below your recorded income, you are **spending less than you earn** for December 2026.
>
> **Things to note**
> - The education payment of ₹4,500 ₹4,500 isn’t counted in expenses, so it will reduce the remaining balance if you include it.
> - One expense category is still missing, which could change the picture slightly once recorded.
>
> **Next steps**
> 1. Add the education payment (and any other missing commitments) to see the updated surplus.
> 2. Record the missing expense category to confirm the surplus remains accurate.

## 9. What about last month?

- Lookup read_finances {"month":"2026-11","purchaseAmount":null}
- Tool data for 2026-11 included ₹52,000 recorded income, ₹14,299 net expenses, ₹37,701 cash flow, and ₹299 net subscriptions.
- Expected amounts matched ₹52,000, ₹14,299
- Provider calls 2 with 2396 input and 311 output tokens.

> For November 2026, recorded income was **₹52,000** and net expenses were **₹14,299**, giving recorded cash flow of **₹37,701**.
>
> **November 2026 cash flow**
>
> - **Actual income:** ₹52,000 ₹52,000
> - **Actual expenses:** ₹14,299 ₹14,299
> - **Actual remaining:** ₹37,701 ₹37,701
>
> Your recorded income exceeded your recorded expenses, leaving a surplus of ₹37,701 ₹37,701 for the month.
>
> **Key points**
>
> - One expense category is still missing; recording it could reduce the surplus slightly.
> **Next steps**
>
> 1. Record the missing expense category and the education payment to see the final November balance.
> 2. Compare the two months after all data is captured to identify any trends in spending or income changes.

## 10. How much would I have left after spending ₹2,000?

- Lookup read_finances {"month":"2026-12","purchaseAmount":"2000"}
- Tool data for 2026-12 included ₹54,000 recorded income, ₹21,899 net expenses, ₹32,101 cash flow, and ₹299 net subscriptions.
- Expected amounts matched ₹30,101
- Provider calls 2 with 2470 input and 189 output tokens.

> After a hypothetical ₹2,000 purchase, your December 2026 recorded cash flow would be **₹30,101**.
>
> If you record a purchase of **₹2,000**, your remaining balance for December 2026 would be **₹30,101**.
>
> - **Current actual remaining:** ₹32,101 ₹32,101
> - **After ₹2,000 purchase:** ₹30,101 ₹30,101
>
> This reflects the cash left after deducting the new expense from your recorded remaining amount.
>
> **Next steps**
> 1. Add the purchase to your expenses so future calculations use the updated balance.
> 2. Review any other pending commitments (e.g., education payment) to see the final available cash.

## 11. What if I increased my savings goal?

- Lookup used the server fallback.
- Tool data for 2026-12 included ₹54,000 recorded income, ₹21,899 net expenses, ₹32,101 cash flow, and ₹299 net subscriptions.
- Expected amounts were evaluated qualitatively.
- Provider calls 2 with 1318 input and 211 output tokens.

> What savings target and deadline would you like to compare?
>
> Your current recorded cash flow for December 2026 leaves **₹32,101** ₹32,101 after expenses. **What to consider**
>
> - **Available surplus:** ₹32,101 ₹32,101 (or less if you add new expenses).
> **Next step**
>
> - Let me know the exact additional amount you’d like to save, or any new expenses you expect, and I can tell you how much would remain after allocating that savings.

## 12. Has that changed since I added my latest expense?

- Lookup read_finances {"month":"2026-12","purchaseAmount":null}
- Tool data for 2026-12 included ₹54,000 recorded income, ₹22,649 net expenses, ₹31,351 cash flow, and ₹299 net subscriptions.
- Expected amounts matched ₹31,351
- Provider calls 2 with 2569 input and 239 output tokens.

> For December 2026, recorded income was **₹54,000** and net expenses were **₹22,649**, giving recorded cash flow of **₹31,351**.
>
> Your latest expense raised December 2026’s recorded expenses to **₹22,649**, leaving an actual remaining balance of **₹31,351**.
>
> - **After latest expense:** ₹31,351 ₹31,351
>
> **What this means**
>
> - You still have a surplus (₹31,351) that can be allocated toward any savings goal.
> - If you set a higher savings target, just compare it to the ₹31,351 ₹31,351 available after expenses.
>
> **Next steps**
>
> 1. Tell me the new savings amount you’d like to set, and I’ll show the remaining balance.
> 2. Record any other pending expenses (the missing category) to see the final surplus.

## 13. I am starting over with no recorded income, expenses, or budget. Can you tell me what I have left?

- Lookup read_finances {"month":"2026-12","purchaseAmount":null}
- Tool data for 2026-12 included — recorded income, — net expenses, — cash flow, and — net subscriptions.
- Expected amounts were evaluated qualitatively.
- Provider calls 2 with 919 input and 244 output tokens.

> There isn’t enough recorded income and expense data to calculate cash flow for December 2026.
>
> You have no recorded income, expenses, or budget for this month, so there’s no calculated remaining balance in the app.
>
> - The data shows **actualRemaining** is null, meaning the system can’t compute an amount without recorded entries.
> - Recorded cash‑flow counts are all zero (no income or expense entries).
> - This doesn’t imply you have zero money; it only reflects that nothing has been logged yet.
>
> **Next steps**
> 1. Start recording any income and expenses as they occur so the app can calculate a real remaining balance.
> 2. Consider setting a simple budget (e.g., a monthly spending limit) to give you a reference point for future tracking.

## Qualitative limitations

The backend facts and expected amounts matched across the final run. Some model commentary repeated amounts, described a monthly commitment as an unrecorded expense, or suggested a savings preference without enough context. The deterministic lead distinguishes recorded activity, estimates, listed commitments, and hypotheticals. The monetary guard does not verify every qualitative statement or recommendation.
