# Deploys

Every deploy uses the same steps, in `deploy-and-test.yml`: build, deploy, smoke test, then E2E tests against the deployed URL.

## Pull requests

`preview.yml` gives each PR its own stack, `mattbox-pr-<number>`. Its URL is the PR's "View deployment" link. The stack is deleted when the PR closes, and an hourly job deletes any that were missed, two hours after their PR closed. PRs from forks are never deployed. PR stacks use an AWS role of their own, which cannot touch prod.

## Prod

`prod.yml` deploys `main` after each merge, one deploy at a time. It also checks twice an hour for merges that did not start a deploy.

If a deploy or its tests fail:

1. The last version that passed is deployed and tested again.
2. An issue labelled `prod-broken` is opened.
3. Every open PR fails its `prod-healthy` check until that issue is closed, except PRs labelled `fixes-prod`. Add the label before you push, or run CI again afterwards, because a label alone does not update the check.

Merges wait from one merge until its deploy has ended, so each one is deployed and tested by itself. If one slips in while a version is being redeployed by hand, it is deployed after that.

Each commit on `main` records how its deploy went in a commit status called `prod`. A version that passes also gets `prod-verified`, which is never taken back. That is how a rollback finds the last good version.

The database is kept through deploys and rollbacks, so changes to what is stored must work with the previous version too.

## Prompts and the admin panel

Open the site with `/?admin` on the end to view, search, add, edit and switch off prompts. Changes apply from the next game. They live only in that site's database, never in this repository.

- **Prod** uses the `ADMIN_PASSWORD` secret of the `prod` environment, which only `main` can read. Without it, the panel stays locked. The deploy hashes it with a random salt, and only the hash reaches AWS. To change the password, change the secret and run the Prod workflow by hand. That, and any other deploy, logs everyone out of the panel.
- **PR stacks** make up a new password for each run, which is hidden in the log. Never put a private prompt on one.
- **Locally**, the password is `mattbox`.

## Freeze prod

In Settings > Secrets and variables > Actions > Variables, set `DEPLOY_FREEZE` to `true`. Merges still go into `main`, but wait. A deploy that has already started will finish.

Delete the variable to lift the freeze, and the latest `main` is deployed.

Both changes are picked up within half an hour, or straight away if you run the Prod workflow by hand.

## Try a failed deploy again

If the cause was outside the code, run the Prod workflow by hand from the Actions tab. If it passes, close the `prod-broken` issue.
