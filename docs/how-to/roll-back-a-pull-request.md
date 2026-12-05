# Roll back a pull request

Rehearsed on `develop` on 2026-12-05 (M6-6) with #259: the revert went green and merged as #261,
and a second revert re-applied the change (this document ships with that second PR). Every PR is a merge
commit (never squash), so a rollback is one `git revert -m 1`.

1. Find the merge commit: `gh pr view <n> --json mergeCommit -q .mergeCommit.oid`.
2. `git fetch -q`, then a worktree from `origin/develop`:
   `git worktree add ../wt/pequeverso-revert-<n> -b revert/<slug> origin/develop`.
3. `git revert -m 1 --no-edit <merge-sha>`. If it conflicts, a later PR touched the same lines:
   resolve by hand and say so in the PR body.
4. Reword the commit with `git commit --amend -F <file>` (state what is reverted and why; end with
   the co-author line). Write the file first, then commit as a separate command.
5. Push, then `gh pr create --base develop --body-file <file>` (what, why, evidence, risk, rollback).
6. Merge only on green: `gh pr checks <n> --watch --interval 60 && gh pr merge <n> --merge --delete-branch`.
   Never `--admin`, never bypass the ruleset. Ratchets are not loosened by a revert.
7. To re-apply later, revert the revert: `git revert -m 1 <merge-sha-of-the-revert-PR>` and repeat
   steps 4 to 6. Do not cherry-pick the original commits; the double revert keeps history honest.
8. Remove the worktree: `git worktree remove <path>`.

Production is not touched: nothing reaches `main` before the release PR (M7). After a release,
a rollback is a revert PR to `develop` plus a release, or a revert of the release merge on `main`
only with the owner's explicit authorization.
