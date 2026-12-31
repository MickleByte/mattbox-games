# AWS account setup

One-time setup, run by the account owner. No AWS keys are stored anywhere: GitHub Actions signs in with OIDC, and only from this repository's `preview` and `prod` environments.

## 1. Set up the account and prod

Open [CloudShell](https://eu-west-2.console.aws.amazon.com/cloudshell/home?region=eu-west-2) in eu-west-2, change the email address, and paste this. It is safe to run again. It creates:

- GitHub's OIDC provider
- The `mattbox-deploy` role for prod, which can only use the CDK bootstrap roles and read deployment status and logs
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

TRUST='{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Federated":"arn:aws:iam::'$ACCOUNT':oidc-provider/'$OIDC'"},"Action":"sts:AssumeRoleWithWebIdentity","Condition":{"StringEquals":{"'$OIDC':aud":"sts.amazonaws.com","'$OIDC':sub":"'$REPO':environment:prod"}}}]}'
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

## 2. Set up PR stacks

Code in a PR runs before anyone has looked at it, so PR stacks have roles of their own that cannot touch prod. Paste this into CloudShell too. It needs step 1 first, and prod needs it before its first deploy. It is also safe to run again.

```bash
bash <<'EOF'
set -euo pipefail
export AWS_REGION=eu-west-2 AWS_DEFAULT_REGION=eu-west-2 AWS_PAGER=""
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)
OIDC=token.actions.githubusercontent.com
REPO="repo:MickleByte@34515679/mattbox-games@1518505452"
ASSETS="mattbox-preview-assets-$ACCOUNT"
BOUNDARY="arn:aws:iam::$ACCOUNT:policy/mattbox-preview-limit"
NOT_PROD='{"StringNotEquals":{"aws:ResourceTag/aws:cloudformation:stack-name":"mattbox-prod","aws:ResourceTag/stage":"prod"}}'

role() { # name, who may use it, what it may do
  aws iam create-role --role-name "$1" --assume-role-policy-document "$2" >/dev/null 2>&1 ||
    aws iam update-assume-role-policy --role-name "$1" --policy-document "$2"
  aws iam put-role-policy --role-name "$1" --policy-name access --policy-document "$3"
}

# The most that anything running inside a PR stack may ever do.
LIMIT=$(cat <<JSON
{"Version":"2012-10-17","Statement":[
{"Effect":"Allow","Action":"dynamodb:*","Resource":"arn:aws:dynamodb:eu-west-2:$ACCOUNT:table/mattbox-pr-*"},
{"Effect":"Allow","Action":"s3:*","Resource":"arn:aws:s3:::mattbox-pr-*"},
{"Effect":"Allow","Action":["s3:GetObject*","s3:GetBucket*","s3:List*"],"Resource":["arn:aws:s3:::$ASSETS","arn:aws:s3:::$ASSETS/*"]},
{"Effect":"Allow","Action":["logs:CreateLogGroup","logs:CreateLogStream","logs:PutLogEvents"],"Resource":["arn:aws:logs:eu-west-2:$ACCOUNT:log-group:mattbox-pr-*","arn:aws:logs:eu-west-2:$ACCOUNT:log-group:/aws/lambda/mattbox-pr-*"]},
{"Effect":"Allow","Action":"lambda:InvokeFunction","Resource":"arn:aws:lambda:eu-west-2:$ACCOUNT:function:mattbox-pr-*"},
{"Effect":"Allow","Action":"execute-api:ManageConnections","Resource":"arn:aws:execute-api:eu-west-2:$ACCOUNT:*"},
{"Effect":"Deny","Action":"execute-api:*","Resource":"arn:aws:execute-api:eu-west-2:$ACCOUNT:*/live/*"},
{"Effect":"Allow","Action":["cloudfront:CreateInvalidation","cloudfront:GetInvalidation"],"Resource":"*","Condition":$NOT_PROD}]}
JSON
)
if aws iam get-policy --policy-arn "$BOUNDARY" >/dev/null 2>&1; then
  for old in $(aws iam list-policy-versions --policy-arn "$BOUNDARY" --query 'Versions[?!IsDefaultVersion].VersionId' --output text); do
    aws iam delete-policy-version --policy-arn "$BOUNDARY" --version-id "$old"
  done
  aws iam create-policy-version --policy-arn "$BOUNDARY" --policy-document "$LIMIT" --set-as-default >/dev/null
else
  aws iam create-policy --policy-name mattbox-preview-limit --policy-document "$LIMIT" >/dev/null
fi

# Uploads for PR stacks. Kept apart from prod's, so that a PR cannot swap a file prod will install.
aws s3api head-bucket --bucket "$ASSETS" >/dev/null 2>&1 ||
  aws s3api create-bucket --bucket "$ASSETS" --create-bucket-configuration LocationConstraint=eu-west-2 >/dev/null
aws s3api put-bucket-lifecycle-configuration --bucket "$ASSETS" --lifecycle-configuration \
  '{"Rules":[{"ID":"expire","Status":"Enabled","Filter":{},"Expiration":{"Days":30},"AbortIncompleteMultipartUpload":{"DaysAfterInitiation":1}}]}' >/dev/null

# What CloudFormation uses to build PR stacks.
role mattbox-preview-cfn '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"cloudformation.amazonaws.com"},"Action":"sts:AssumeRole"}]}' "$(cat <<JSON
{"Version":"2012-10-17","Statement":[
{"Effect":"Allow","Action":["dynamodb:*","lambda:*","logs:*","s3:*"],"Resource":["arn:aws:dynamodb:eu-west-2:$ACCOUNT:table/mattbox-pr-*","arn:aws:dynamodb::$ACCOUNT:global-table/mattbox-pr-*","arn:aws:lambda:eu-west-2:$ACCOUNT:function:mattbox-pr-*","arn:aws:lambda:eu-west-2:$ACCOUNT:layer:mattbox-pr-*","arn:aws:logs:eu-west-2:$ACCOUNT:log-group:mattbox-pr-*","arn:aws:s3:::mattbox-pr-*"]},
{"Effect":"Allow","Action":"s3:GetObject*","Resource":"arn:aws:s3:::$ASSETS/*"},
{"Effect":"Allow","Action":["application-autoscaling:DeleteS*","application-autoscaling:DeregisterScalableTarget"],"Resource":"arn:aws:application-autoscaling:eu-west-2:$ACCOUNT:scalable-target/*","Condition":{"StringEquals":{"application-autoscaling:service-namespace":"dynamodb"}}},
{"Effect":"Allow","Action":["application-autoscaling:Describe*","logs:DescribeLogGroups","logs:DescribeIndexPolicies","logs:DescribeResourcePolicies"],"Resource":"*"},
{"Effect":"Allow","Action":["iam:CreateRole","iam:PutRolePolicy","iam:AttachRolePolicy","iam:PutRolePermissionsBoundary"],"Resource":"arn:aws:iam::$ACCOUNT:role/mattbox-pr-*","Condition":{"StringEquals":{"iam:PermissionsBoundary":"$BOUNDARY"}}},
{"Effect":"Allow","Action":["iam:GetRole*","iam:ListRole*","iam:ListAttachedRolePolicies","iam:DeleteRole","iam:DeleteRolePolicy","iam:DetachRolePolicy","iam:TagRole","iam:UntagRole","iam:UpdateRole","iam:UpdateRoleDescription","iam:UpdateAssumeRolePolicy"],"Resource":"arn:aws:iam::$ACCOUNT:role/mattbox-pr-*"},
{"Effect":"Allow","Action":"iam:PassRole","Resource":"arn:aws:iam::$ACCOUNT:role/mattbox-pr-*","Condition":{"StringEquals":{"iam:PassedToService":"lambda.amazonaws.com"}}},
{"Effect":"Allow","Action":["apigateway:GET","apigateway:POST","apigateway:PUT","apigateway:PATCH","apigateway:DELETE","apigateway:TagResource","apigateway:UntagResource"],"Resource":["arn:aws:apigateway:eu-west-2::/apis","arn:aws:apigateway:eu-west-2::/apis/*","arn:aws:apigateway:eu-west-2::/tags/*"],"Condition":$NOT_PROD},
{"Effect":"Allow","Action":["cloudfront:CreateDistribution*","cloudfront:GetDistribution*","cloudfront:UpdateDistribution","cloudfront:DeleteDistribution","cloudfront:TagResource","cloudfront:UntagResource","cloudfront:ListTagsForResource"],"Resource":"*","Condition":$NOT_PROD},
{"Effect":"Allow","Action":["cloudfront:CreateOriginAccessControl","cloudfront:GetOriginAccessControl*","cloudfront:DeleteOriginAccessControl","cloudfront:CreateResponseHeadersPolicy","cloudfront:GetResponseHeadersPolicy*","cloudfront:DeleteResponseHeadersPolicy"],"Resource":"*"}]}
JSON
)"

# What GitHub signs in with for PR stacks.
TRUST='{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Federated":"arn:aws:iam::'$ACCOUNT':oidc-provider/'$OIDC'"},"Action":"sts:AssumeRoleWithWebIdentity","Condition":{"StringEquals":{"'$OIDC':aud":"sts.amazonaws.com","'$OIDC':sub":"'$REPO':environment:preview"}}}]}'
role mattbox-preview "$TRUST" "$(cat <<JSON
{"Version":"2012-10-17","Statement":[
{"Effect":"Allow","Action":["cloudformation:CreateChangeSet","cloudformation:CreateStack","cloudformation:UpdateStack","cloudformation:DeleteStack","cloudformation:RollbackStack","cloudformation:ContinueUpdateRollback"],"Resource":"arn:aws:cloudformation:eu-west-2:$ACCOUNT:stack/mattbox-pr-*","Condition":{"StringEquals":{"cloudformation:RoleArn":"arn:aws:iam::$ACCOUNT:role/mattbox-preview-cfn"}}},
{"Effect":"Allow","Action":["cloudformation:ExecuteChangeSet","cloudformation:DeleteChangeSet","cloudformation:DescribeChangeSet","cloudformation:DescribeEvents","cloudformation:DescribeStackEvents","cloudformation:DescribeStackResources","cloudformation:ListStackResources","cloudformation:GetTemplate"],"Resource":["arn:aws:cloudformation:eu-west-2:$ACCOUNT:stack/mattbox-pr-*","arn:aws:cloudformation:eu-west-2:$ACCOUNT:changeSet/*"]},
{"Effect":"Allow","Action":["cloudformation:DescribeStacks","cloudformation:ListStacks","cloudformation:GetTemplateSummary","cloudformation:ValidateTemplate"],"Resource":"*"},
{"Effect":"Allow","Action":"iam:PassRole","Resource":"arn:aws:iam::$ACCOUNT:role/mattbox-preview-cfn","Condition":{"StringEquals":{"iam:PassedToService":"cloudformation.amazonaws.com"}}},
{"Effect":"Allow","Action":["s3:GetObject*","s3:GetBucket*","s3:GetEncryptionConfiguration","s3:List*","s3:PutObject*","s3:Abort*"],"Resource":["arn:aws:s3:::$ASSETS","arn:aws:s3:::$ASSETS/*"]}]}
JSON
)"

echo "AWS_PREVIEW_ROLE_ARN = arn:aws:iam::$ACCOUNT:role/mattbox-preview"
EOF
```

- `mattbox-preview` is what GitHub signs in with. It can only change stacks named `mattbox-pr-*`, and only by way of `mattbox-preview-cfn`.
- `mattbox-preview-cfn` builds those stacks. Everything it can name has to start with `mattbox-pr-`. AWS picks random names for the WebSocket API and the CloudFront distribution, so there it may use anything that is not tagged as prod's. Each prod deploy also bans it from prod's own two by name.
- `mattbox-preview-limit` caps every role inside a PR stack. Without it, a PR could give itself a role that can do more.
- CloudFront's origin access controls and header policies cannot be tagged. PR stacks may add and delete them, but not change them. AWS refuses to delete one that is in use, so prod's are safe.
- The `application-autoscaling` permissions are only there because AWS insists on them to delete any table. They only cover tables. AWS gives autoscaling targets random IDs, so they cannot be limited to PR stacks. They cannot harm prod, because its table is billed per request and has no autoscaling to delete. A test keeps it that way.
- PR stacks upload to a bucket of their own. Files there are deleted after 30 days.

## 3. Add the repository secrets

In Settings > Secrets and variables > Actions:

| Secret                 | Value                                         |
| ---------------------- | --------------------------------------------- |
| `AWS_ROLE_ARN`         | The last line that step 1 printed             |
| `AWS_PREVIEW_ROLE_ARN` | The last line that step 2 printed             |
| `OPENAI_API_KEY`       | A key with a spending limit, for the reviewer |

## 4. Limit who can deploy to prod

In Settings > Environments, open `prod` (or create it) and allow deployments from the `main` branch only. Without this, a workflow changed in a PR could deploy to prod.

AWS checks this too: the prod role only accepts sign-ins from the `prod` environment.

Add the password for the prompt admin panel there too, as an environment secret called `ADMIN_PASSWORD`. As a repository secret, any workflow changed in a PR could read it.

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

CDK uploads each prod build to a bucket of its own, and leaves it there. The files are small, so this takes a long time to cost anything. To delete the ones that are no longer used, and that are more than a day old:

```bash
npx --yes aws-cdk@2 gc aws://<account-id>/eu-west-2 --unstable=gc --type=s3 --created-buffer-days=1
```

It asks before it deletes anything.
