# Working on Cashflow

## Before changing code

Read [PRODUCT.md](docs/PRODUCT.md), [DESIGN.md](docs/DESIGN.md), the affected code, tests and guide. Explain
the decision someone needs to make about their money. Check how a change affects
past spending, budgets, forecast cash and net worth. Use
`$cashflow-product-review` for a closer assessment and `$cashflow-ui-review`
for interaction or visual regressions.

Reproduce reported bugs on the unchanged revision. Record inputs, expected
behavior and actual results. Use an isolated database and invented records.
Never publish personal balances, bank details, backups or statements. Ask for
the missing reproduction details if needed.

Summarize findings, scope, steps and verification before implementation.
Wait for approval of the plan unless the user has already authorized the work.
Seek approval again for material scope changes.

## Work in a dedicated directory

Keep the primary checkout on `main`. Resolve the paths below from that checkout.
Use the local creation date in each directory name.

- Create a task branch from the latest `main` in a new Git worktree at
  `.local/worktree/<task>-YYYY-MM-DD/`. Implement and verify the work there.
- Put local UI prototypes in `.local/prototypes/<name>-YYYY-MM-DD/`. Explain
  how to preview them. Plan shipping changes separately.
- Save review reports and synthetic screenshots together under
  `.local/reviews/<review>-YYYY-MM-DD/`. Keep them out of Git.

Use plain, specific language. Keep UI copy in Italian. Preserve amounts,
dates, commands and paths when editing prose. Follow [UI.md](docs/UI.md).

## Verify and merge

Once authorized, handle implementation, review follow-up, merge and monitoring
as a single task. Follow [the development guide](docs/guide/development.md).

1. Run relevant checks. Repeat any original bug reproduction and add a
   regression where practical. Compare the four financial views when changing
   calculations. Test migrations on a disposable copy.
2. Use Conventional Commits for commits and the pull request title. Push the
   branch and open a PR against `main` with the reason, checks and limitations.
   Share the link and monitor checks on the latest revision.
3. Resolve failures within scope. When checks pass, confirm there are no
   conflicts, pending review requests, change requests or unresolved threads.
   Squash-merge with `gh pr merge <number> --squash --match-head-commit <tested-sha>`.
   If the head changes, verify the new revision first.
4. Confirm the merge. From the primary checkout, remove the task worktree and
   delete its local branch only if the worktree is clean and the branch still
   points at the tested commit. Otherwise preserve the work and explain why.

## Follow Edge

Track **Docker Edge** on `main`. Report a documentation skip and the current
Edge revision when applicable. Otherwise verify Linux amd64 and arm64 in the
run summary. Report the revision tag, digest and run link. If a newer merge
supersedes the build, verify the replacement includes the tested change.
Report failed or unverified platforms promptly.

## Publish Stable on explicit request

A normal merge ends with Edge. Follow the [release guide](docs/guide/development.md#releases).
Use the same full verified Edge SHA for preview and publication. If the branch
moves, verify the new candidate first. Report a skipped release or the published
version, release link and verification of both image architectures.
