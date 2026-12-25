# Cashflow interface

Use clear Italian labels, local date conventions and consistent euro formatting.
Keep amounts aligned and legible. Include a sign or a word when color expresses
a gain, loss or warning. Show the period and scope next to totals and let a
person trace an amount to the source records.

Use shared controls and theme tokens. Add a visible keyboard focus state and
accessible names for icon controls. Restore focus after a dialog closes. Keep
the selected date visible on small screens. Explain errors near the affected
field and keep the entered values available for correction.

For layout reviews, use synthetic accounts with different balances, a long
merchant name and a card bill across a month boundary. Check empty and busy
months at 390 and 1440 CSS pixels, in both themes and with increased text
size. Test keyboard and touch interactions. Inspect tooltips, summaries and
dialogs when privacy mode is active.

Run the checks in [the development guide](guide/development.md). Use
`$cashflow-ui-review` for a detailed audit and save any evidence locally.
