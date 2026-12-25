---
name: cashflow-ui-review
description: Audit Cashflow screens for layout, financial clarity, accessibility, responsive behavior and consistency across themes. Use for UI reviews and visual regressions.
---

# Review a Cashflow workflow

Read AGENTS.md and docs/UI.md. Keep a review read-only, with any generated
files outside the tracked source. Use synthetic data and a dedicated browser
profile. Never capture personal balances or bank details.

1. Record the revision, affected screens, viewport, browser, theme and fixture.
   Locate the equivalent shared control and the closest Playwright scenario.
2. Follow the development guide to build the UI. Reproduce the workflow before
   any fix and save a local reference for each relevant state.
3. Exercise loading, empty, selected, disabled, cancelled, failed and successful
   states. Follow an amount through filters, charts, lists and detail dialogs.
   Confirm that the period, sign, account, status and units are consistent.
4. Compare spacing, row heights, focus outlines, selected states, modal close
   controls and error messages. Try long Italian labels, large negative amounts
   and six-week calendar grids. Check chart resizing and hidden values.
5. Check desktop, narrow touch, enlarged text at 200%, reduced motion and both
   themes. Test keyboard navigation with Tab, Shift+Tab, arrows and Escape.
   Repeat critical steps in WebKit when available. Check text contrast of
   at least 4.5:1 for normal text and 3:1 for essential control boundaries.
6. Report severity, user impact, steps, expected behavior, observed result and
   the smallest shared fix. List tested combinations and missing coverage.
7. For approved fixes, repeat the same cases and inspect image differences.
   Add a regression to the relevant browser test when practical.
