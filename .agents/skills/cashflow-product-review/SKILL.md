---
name: cashflow-product-review
description: Review how a proposal changes historical spending, budgets, forecasts and net worth in Cashflow. Audit financial workflows, recovery and local data handling. Use cashflow-ui-review for visual and interaction checks.
---

# Review a product decision

Read AGENTS.md and docs/PRODUCT.md. Keep the checkout unchanged for an audit.
Record the revision, the question a person is trying to answer and the evidence
you gathered. Use invented transactions and a disposable database.

For a proposal, walk through the existing flow and the proposed one. Check
whether the task fits an existing screen or report. Describe the simplest
option, including leaving the current behavior alone, and identify any changes
to the product boundaries or the data someone has to enter.

For an audit, trace an empty instance and an established ledger through the UI,
model, API and database. Check how a correction changes past reports and future
balances. Include affected exports, local storage and external connections.
Distinguish observations from source inspection.

- Reconcile an ordinary purchase, refund and inter-account transfer.
- Buy on credit before and after statement close. Follow the debit into the
  next month and compare the four views in docs/PRODUCT.md.
- Repeat on the last day of February. Include a leap year, a skipped occurrence
  and a future bill on a different account.
- Compare a budget with its actual and scheduled spending. Check that the total
  matches its detail, including splits and refunds.
- Check dated assets and liabilities before, on and after a valuation date.
- Try duplicate imports, stale writes and failed restores where relevant.
  Confirm the original records remain recoverable.

Rank findings by risk to data, impact on a financial decision and frequency.
Include the smallest reproducible case, amounts in cents, dates, affected code
and tests, expected and actual totals, and the simplest remedy. Flag untested
assumptions separately.
