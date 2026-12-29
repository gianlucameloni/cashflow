# Cashflow interface

Use clear Italian labels, local date conventions and consistent euro formatting.
Keep amounts aligned and legible. Include a sign or a word when color expresses
a gain, loss or warning. Show the period and scope next to totals and let a
person trace an amount to the source records.

Use shared controls and theme tokens. Add a visible keyboard focus state and
accessible names for icon controls. Restore focus after a dialog closes. Keep
the selected date visible on small screens. Explain errors near the affected
field and keep the entered values available for correction.

Offer a table next to cards when people compare similar items. Use `DataTable`
with the shared list order and put the same actions in the expanded row. A list
without "Ordina per" sorts inside the table through the column `value`. Add the
page to `viewPages` so that it follows the general preference in
**Visualizzazione**, which starts from cards. Mark amounts with the `amount` class because
privacy mode leaves other cells readable.

For layout reviews, use synthetic accounts with different balances, a long
merchant name and a card bill across a month boundary. Check empty and busy
months at 390 and 1440 CSS pixels, in both themes and with increased text
size. Test keyboard and touch interactions. Inspect tooltips, summaries and
dialogs when privacy mode is active.

Run the checks in [the development guide](guide/development.md). Use
`$cashflow-ui-review` for a detailed audit and save any evidence locally.

## Mobile acceptance checks

Use the touch profiles in `e2e/mobile.spec.ts`. The Galaxy S24 and Ultra
profiles use 360 × 780 and 384 × 832 CSS pixels. Pixel 11, Pro and Pro XL
use 412 × 924, 412 × 915 and 448 × 997. These approximate screen shapes.
Android display settings and browser controls change the usable area.

- Keep frequent controls reachable with a thumb. Aim for 44–48 CSS pixels
  in each direction and 3:1 contrast for essential field boundaries.
- Keep the last action above the bottom bar. At 200% text size check
  the bounds of amounts inside their cards, including negative values.
- Tap a day in a six-week month. Check the date, account and closing balance
  together. Return to the same day and verify selection without relying on color.
- Try Back with a changed form, a nested dialog and the menu. Check keyboard
  focus after closing. Interrupt a save and retry it against a disposable ledger.
- Check privacy after reload and while verifying a single amount. Try a
  partial release at 384 × 420 and after rotation to 832 × 384.

For device testing use Samsung Internet and Chrome on a Galaxy, and Chrome
on a Pixel. Check the decimal keyboard, Android Back gesture, TalkBack,
large system text, rotation, browser bars and resuming after screen lock.
Record which checks ran in emulation and which ran on hardware.
