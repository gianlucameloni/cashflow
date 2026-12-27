# What Cashflow is for

Cashflow helps one person understand past spending, decide what they can
afford, plan bank balances and track net worth. Each total should be traceable
to dated records. Someone deciding whether an account can cover a bill needs
the date, the account and the balance after that payment.

| Question | View | What belongs there |
| --- | --- | --- |
| Where did my money go? | History | Purchases, refunds, categories, merchants and source records |
| How much can I spend? | Budget | Limits, actual spending and future commitments for the period |
| Will the account cover my bills? | Calendar | Cash movements by account and expected end-of-day balances |
| What do I own and owe? | Net worth | Cash, dated asset values, liabilities and outstanding credit |

## Keep the views consistent

A €120 card purchase on 20 January uses €120 of January's budget and adds a
€120 liability. Net worth falls by €120. If the bank collects on 15 February,
cash and card debt both fall by €120 that day. Spending and net worth do not
change a second time. Show the underlying purchases on the bill.

A pending debit reserves available cash and reduces net worth on the purchase date.
Posting changes the account balance once. Pending credits become spendable on posting.
An automatic date is an estimate. Returning to pending stops the timer.

A transfer moves cash between accounts. It leaves total cash, spending and
net worth unchanged. Include funds in transit exactly once until arrival. Keep both sides linked through edits and deletion.
A valuation changes net worth on its effective date. It creates no cash entry.
Use the latest value available on the date being viewed.

Store amounts as integer euro cents. Interpret due dates as calendar dates.
Distinguish planned, pending, posted and cancelled entries wherever the distinction
changes a decision. Show which account may fall below its threshold even if
the combined balance stays positive.

## Boundaries

Keep the app usable offline after setup. One installation has one ledger,
one currency (EUR) and no sign-in. Anyone who can reach the app can access
its data. Keep Compose bound to loopback. Never send financial records to
external services for analysis or include real records in tests and reports.

Favor a short path from the first account to the first movement. Keep advanced
settings close to the decisions they affect. Preview imports, explain bulk
changes and preserve a recovery path for destructive operations. Record any
agreed exceptions here.

## ETF portfolios

Security purchases exchange cash for shares. Include the principal in cash
forecasts and exclude it from spending. Dividends, fees and taxes contribute
to income and spending. Opening quantities leave the cash balance unchanged.
The optional price service sends only the configured instrument identifiers,
date range and server credential to the chosen provider. See the [portfolio
guide](guide/investimenti.md) for limitations and provider configuration.

A virtual allocation keeps cash in the account and out of spending. A linked
purchase releases the allocated amount once. Use confirmed activity for
indicators and keep proposed CSV matches separate until explicitly accepted.
External alerts are optional. Send summaries only to configured destinations
and omit amounts by default. Keep recovery and diagnostics available offline
except for an explicit check for published versions.

## Mobile use

A phone is a primary way to use Cashflow. A person should be able to record
a purchase, correct it, check the account that will pay a bill and review a
deposit release with one hand. Keep the date, amount and affected account
available at the point of decision. Before recording an early release, show
when the money becomes available, the principal left and the difference in
net interest. Recording the request does not instruct the bank.

Protect edits when the user goes back. Keep the form available after a
connection failure. Retain the privacy preference on reload within the tab.
A person can briefly reveal an individual field without exposing other
balances. Ask before displaying a private transaction summary.
