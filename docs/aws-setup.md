# AWS account setup

One-time setup, run by the account owner. No AWS keys are stored anywhere: GitHub Actions signs in with OIDC, and only from this repository's `preview` and `prod` environments.

## 1. Run the setup script

Open [CloudShell](https://eu-west-2.console.aws.amazon.com/cloudshell/home?region=eu-west-2) in eu-west-2, change the email address, and paste this. It is safe to run again. It creates:

- GitHub's OIDC provider
- The `mattbox-deploy` role, which can only use the CDK bootstrap roles and read deployment status and logs
- The CDK bootstrap stack
- A $5 monthly budget that emails you at half of that

```bash
bash <<'EOF'
set -euo pipefail
ALERT_EMAIL="you@example.com"   # <- change this
export AWS_REGION=eu-west-2 AWS_DEFAULT_REGION=eu-west-2 AWS_PAGER=""
[ "$ALERT_EMAIL" != "you@example.com" ] || { echo "Set ALERT_EMAIL first"; exit 1; }
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
OIDC=token.actions.githubusercontent.com
REPO="repo:MickleByte@34515679/mattbox-games@1518505452"

aws iam get-open-id-connect-provider --open-id-connect-provider-arn "arn:aws:iam::$ACCOUNT:oidc-provider/$OIDC" >/dev/null 2>&1 ||
  aws iam create-open-id-connect-provider --url "https://$OIDC" --client-id-list sts.amazonaws.com

TRUST='{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Federated":"arn:aws:iam::'$ACCOUNT':oidc-provider/'$OIDC'"},"Action":"sts:AssumeRoleWithWebIdentity","Condition":{"StringEquals":{"'$OIDC':aud":"sts.amazonaws.com","'$OIDC':sub":["'$REPO':environment:preview","'$REPO':environment:prod"]}}}]}'
if aws iam get-role --role-name mattbox-deploy >/dev/null 2>&1; then
  aws iam update-assume-role-policy --role-name mattbox-deploy --policy-document "$TRUST"
else
  aws iam create-role --role-name mattbox-deploy --assume-role-policy-document "$TRUST" >/dev/null
fi
aws iam put-role-policy --role-name mattbox-deploy --policy-name deploy --policy-document '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Action":"sts:AssumeRole","Resource":"arn:aws:iam::'$ACCOUNT':role/cdk-hnb659fds-*"},{"Effect":"Allow","Action":["cloudformation:DescribeStacks","cloudformation:ListStacks","cloudformation:DescribeStackEvents","logs:DescribeLogGroups","logs:FilterLogEvents"],"Resource":"*"}]}'

npx --yes aws-cdk@2 bootstrap "aws://$ACCOUNT/eu-west-2" </dev/null

aws budgets describe-budget --account-id "$ACCOUNT" --budget-name mattbox >/dev/null 2>&1 ||
  aws budgets create-budget --account-id "$ACCOUNT" \
    --budget '{"BudgetName":"mattbox","BudgetLimit":{"Amount":"5","Unit":"USD"},"TimeUnit":"MONTHLY","BudgetType":"COST"}' \
    --notifications-with-subscribers '[{"Notification":{"NotificationType":"ACTUAL","ComparisonOperator":"GREATER_THAN","Threshold":50},"Subscribers":[{"SubscriptionType":"EMAIL","Address":"'$ALERT_EMAIL'"}]}]'

echo "AWS_ROLE_ARN = arn:aws:iam::$ACCOUNT:role/mattbox-deploy"
EOF
```

The numbers in `REPO` are GitHub's permanent IDs for the owner and repository. Repositories created after 15 July 2026 include them in their OIDC subject.

The CDK bootstrap roles can change anything in the account, so use an account that holds nothing else important.

## 2. Add the repository secrets

In Settings > Secrets and variables > Actions:

| Secret           | Value                                         |
| ---------------- | --------------------------------------------- |
| `AWS_ROLE_ARN`   | The last line the script printed              |
| `OPENAI_API_KEY` | A key with a spending limit, for the reviewer |

## 3. Limit who can deploy to prod

In Settings > Environments, open `prod` (or create it) and allow deployments from the `main` branch only. Without this, a workflow changed in a PR could deploy to prod.

Add the password for the prompt admin panel there too, as an environment secret called `ADMIN_PASSWORD`. As a repository secret, any workflow changed in a PR could read it.

This only limits GitHub. PR stacks sign in to AWS with the same role as prod, so code in a PR could still change prod on AWS if it set out to. Only people and agents who can push to this repository can do that, because PRs from forks never deploy. Separate roles are issue 32.

## Deploying by hand

The pipeline does this. To do it yourself with your own AWS sign-in:

```bash
npm run build && npm run deploy --workspace @mattbox/infra -- -c stage=pr-999
```

Remove it with the command below. CDK looks for the web build even when deleting, but does not mind it being empty.

```bash
mkdir -p packages/web/dist && npm run destroy --workspace @mattbox/infra -- -c stage=pr-999
```

## Clearing out old uploads

CDK uploads each build to a bucket of its own, which all stacks share, and leaves it there when a stack is deleted. The files are small, so this takes a long time to cost anything. To delete the ones that no stack uses any more, and that are more than a day old:

```bash
npx --yes aws-cdk@2 gc aws://<account-id>/eu-west-2 --unstable=gc --type=s3 --created-buffer-days=1
```

It asks before it deletes anything.
