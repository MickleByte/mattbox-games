# Review and merge

A PR merges when these checks pass on its latest commit.

| Check            | Set by           | Means                                                                           |
| ---------------- | ---------------- | ------------------------------------------------------------------------------- |
| `unit`           | `ci.yml`         | Lint, types, unit tests and build pass                                          |
| `e2e-local`      | `ci.yml`         | Browser tests pass against the local stack                                      |
| `review-openai`  | `review.yml`     | The OpenAI reviewer found nothing blocking                                      |
| `preview / test` | `preview.yml`    | Smoke and E2E tests pass on the PR's own AWS stack                              |
| `prod-healthy`   | `prod-gate.yml`  | Prod is not broken or in the middle of a deploy. See [deploys.md](deploys.md)   |
| `author-agrees`  | The author agent | Every review comment is fixed or answered, and the author stands by this commit |

A new push clears them all, because checks belong to one commit.

## For the author agent

1. Wait for the review comment on your latest commit.
2. Fix each blocking finding, or reply on the PR explaining why it is wrong. The reviewer reads your replies in the next round. To ask for one without changing code, re-run the Review workflow.
3. When `review-openai` passes and nothing is left to answer, agree:

   ```bash
   gh api "repos/MickleByte/mattbox-games/statuses/$(git rev-parse HEAD)" \
     -f state=success -f context=author-agrees -f description="All review comments handled"
   ```

4. Turn on auto-merge for the PR, as a user or app rather than with the workflow token. Merges made with the workflow token do not start the prod deploy, which then waits for the next half-hourly check.

## What blocks a merge

Only something that would really matter: it spoils a game, leaks something private, is unsafe, breaks the tests, misses a requirement, costs money while idle or weakens a safeguard. The reviewer lists everything else as non-blocking, and the author fixes it later or raises an issue. The full rules are in [prompt.md](../.github/review/prompt.md).

## When review goes wrong

- **No usable verdict** (an outage or a spending limit): the check fails, the PR is labelled `review-retry`, and the review runs again every 15 minutes or so. After 12 attempts it is labelled `needs-human`. It is never skipped.
- **A PR that adds or changes the retry itself:** scheduled workflows run from `main`, so re-run the Review workflow by hand.
- **Three failed rounds in a row**, on one commit or several: the PR is labelled `needs-human` and the author stops.
- **PRs from forks** are never reviewed, so they cannot merge automatically.

## Branch protection for `main`

In Settings > Branches, add a classic rule for `main`:

- Require a pull request before merging, with 0 required approvals. Agents act as the repo owner, who cannot approve their own PR.
- Require status checks to pass, and require branches to be up to date.
- Required checks: `unit`, `e2e-local`, `preview / test`, `prod-healthy`, `review-openai`, `author-agrees`.
- Do not allow bypassing the above settings.
- Leave force pushes and deletions off.

In Settings > General, turn on "Allow auto-merge".

## Limits

The review scripts, prompt and schema always come from `main`, so a PR's changes to them take effect only after it merges. Two things remain:

- GitHub runs the workflow file itself from the PR. Issue 31 moves that to `main` as well.
- Anyone who can push here can also add a workflow with a job called `review-openai`, or set a commit status, and GitHub cannot tell those from the real ones. So these checks catch mistakes, not a hostile author. Only the owner and their agents can push, and PRs from forks are refused. The reviewer blocks changes that weaken a check, and the owner should look at any PR that changes `.github/`.
