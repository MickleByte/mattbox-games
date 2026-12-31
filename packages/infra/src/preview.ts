import {
  CliCredentialsStackSynthesizer,
  type ISynthesisSession,
  PermissionsBoundary,
  type Stack,
  type SynthesizeStackArtifactOptions,
} from 'aws-cdk-lib';
import type { WebSocketApi } from 'aws-cdk-lib/aws-apigatewayv2';
import type { Distribution } from 'aws-cdk-lib/aws-cloudfront';
import { CfnRolePolicy, Effect, PolicyDocument, PolicyStatement } from 'aws-cdk-lib/aws-iam';

const BUILDER = 'mattbox-preview-cfn';

/** Deploys a PR stack with the preview role alone. CDK's own roles can change anything, prod too. */
class PreviewSynthesizer extends CliCredentialsStackSynthesizer {
  constructor() {
    // biome-ignore lint/suspicious/noTemplateCurlyInString: CDK fills this in.
    super({ fileAssetsBucketName: 'mattbox-preview-assets-${AWS::AccountId}' });
  }

  protected override emitArtifact(
    session: ISynthesisSession,
    options?: SynthesizeStackArtifactOptions,
  ): void {
    super.emitArtifact(session, {
      ...options,
      cloudFormationExecutionRoleArn:
        // CDK fills in the parts in braces.
        `arn:\${AWS::Partition}:iam::\${AWS::AccountId}:role/${BUILDER}`,
    });
  }
}

/** What the preview role insists on. See docs/aws-setup.md, which creates everything named here. */
export const previewLimits = () => ({
  synthesizer: new PreviewSynthesizer(),
  permissionsBoundary: PermissionsBoundary.fromName('mattbox-preview-limit'),
  /** Tells a PR's sockets from prod's in an ARN. The rest of it is random. */
  socketStage: 'preview',
});

/**
 * AWS picks random names for these two, so the preview role cannot be kept off prod's by name in
 * advance. Prod does it here, with an outright ban that nothing else can override.
 */
export function keepPreviewsOut(stack: Stack, api: WebSocketApi, distribution: Distribution): void {
  const gateway = `arn:aws:apigateway:${stack.region}::`;
  new CfnRolePolicy(stack, 'KeepPreviewsOut', {
    roleName: BUILDER,
    policyName: 'not-prod',
    policyDocument: new PolicyDocument({
      statements: [
        new PolicyStatement({
          effect: Effect.DENY,
          actions: ['apigateway:*', 'cloudfront:*'],
          resources: [
            `${gateway}/apis/${api.apiId}`,
            `${gateway}/apis/${api.apiId}/*`,
            `${gateway}/tags/*${api.apiId}*`,
            distribution.distributionArn,
          ],
        }),
      ],
    }),
  });
}
