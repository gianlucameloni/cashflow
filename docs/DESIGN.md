# Cashflow architecture

Read [the product principles](PRODUCT.md) for worked examples. The browser
derives historical spending, budget usage, projected balances and net worth
from a single set of dated records. Changing an entry can affect all four.

| Concern | Start here |
| --- | --- |
| Persisted records and validation | `src/types.ts`, `src/schema.ts` |
| Empty ledger and sample data | `src/data.ts`, `src/demo.ts` |
| Recurrences, transfers, card cycles and daily balances | `src/model.ts` |
| Category splits, refunds, budgets and comparisons | `src/analytics.ts` |
| HTTP, storage, schema migrations | `src/server.ts` |
| Shared controls and chart rendering | `src/ui.tsx` |
| Distribution | [Development and releases](guide/development.md) |

## Runtime and state

The production Node process serves the compiled Vite application and the
Fastify API on one origin. Compose exposes the application on loopback.
Anyone with network access to the service can read and modify the ledger.
There are no user accounts. Protect the volume, exports and backup copies
as personal financial records.

The server uses Drizzle with Node's SQLite driver. The file is
`DATA_DIR/cashflow.sqlite`, normally `data/cashflow.sqlite` when running
locally and `/data/cashflow.sqlite` in a container. Schema migrations use
SQLite's `user_version`. Startup rejects a database newer than the running
server. Test changes with an isolated copy and keep a pre-upgrade backup.

`GET /api` returns the ledger and a version counter. `PUT /api` accepts
the full ledger and the version that the client read. After validation, a
single conditional update writes the new snapshot and advances the version.
A stale write gets HTTP 409. Reload current state before retrying so a second
tab cannot silently overwrite a newer edit.

Each save transfers the full ledger. Keep that cost in mind when adding large
fields or imports. The stored document represents the current state. The
version counter checks concurrency and provides no historical rollback.
Test restore separately with an isolated volume.

## Derived values

Store signed amounts in integer cents. Calendar dates use YYYY-MM-DD and
month keys use YYYY-MM. Derive occurrences from recurring rules, exceptions
and pauses. This lets a future calendar show upcoming commitments without
creating a separate scheduled job.

The forecast groups card purchases by card and closing date. The associated
account gets one settlement for the full statement. Purchase history uses
the original entries. Budget calculations consider split categories and
separate actual spending from commitments. Use dated valuations when
reconstructing past net worth.

For changes to these rules, compare the account balance, card debt, category
spending and net worth on either side of the event. Include a transfer, a
refund and a date on the last day of a short month.

## Interest projections

`src/ledger.ts` expands bank, transfer and card records before applying yields.
`src/yields.ts` calculates daily accrual, locked principal and settlement
estimates. `src/model.ts` exposes the combined forecast and budget entries.
The cache assumes immutable ledger snapshots. A linked movement replaces
its estimated cash event. Principal releases never become income.

Rates, locks, duty profiles and value dates are optional JSON fields.
Existing ledgers need no SQL rewrite. Back up before rolling back to a
version that would discard these fields on save. See the [calculation
guide](guide/rendimenti.md) for dates, rounding and reconciliation.

## Opening balances and closed periods

The baseline wizard stages a complete ledger in memory. Confirmation uses the
same versioned write as ordinary edits. The reference date sets defaults, while
each account and card has its own start. Opening card debt creates a separate
bill with no purchase lines. Existing deposits replay pre-opening accruals and
exits without inserting historical transactions. Dated card and deposit terms
are effective on their first day. A new recurring segment starts at the next
eligible occurrence.

Each closing records a month-end summary in the ledger. The API compares dated
inputs through the latest closing and recomputes new summaries, including
those supplied by a restore. The version check and conditional write still
reject conflicting changes. An explicit reopenFrom request may only remove
the selected closing and later closings in a separate write. See the
[opening and closing guide](guide/situazione-iniziale.md).

## Investments

The optional invest document holds portfolios, instruments, trades, monthly
plans and closing quotes. invest.ts derives linked cash entries and replays
positions at the valuation date. Share and price products use scaled integers
before rounding to euro cents. performanceMath.ts tracks external flows across
brokers. quotes.ts validates daily responses. The server refreshes missing
open-period prices at startup and at 22:00 Europe/Rome using a conditional
versioned write. Set credentials only on the server.

## Archive and controls

SQLite user_version 2 adds an atomic trigger retaining the previous 30 ledger
snapshots, including automated price updates. The trigger calls describe_change
on the application connection. Use the API for writes. Daily JSON files and
pre-migration copies are separate from SQLite history. A restore is a normal
conditional ledger write subject to closing checks. See the [recovery guide](guide/manutenzione.md).

Virtual funds reserve cash in simulations without booking expenses. Bank
references compare against actual end-of-day balances. CSV matches are applied
only after review. Optional notifications use server-configured destinations.
See [alerts](guide/notifiche.md) for disclosure settings and delivery limits.
