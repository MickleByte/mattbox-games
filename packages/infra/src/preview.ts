import {
  CliCredentialsStackSynthesizer,
  type ISynthesisSession,
  PermissionsBoundary,
  type SynthesizeStackArtifactOptions,
} from 'aws-cdk-lib';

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
        // biome-ignore lint/suspicious/noTemplateCurlyInString: CDK fills this in.
        'arn:${AWS::Partition}:iam::${AWS::AccountId}:role/mattbox-preview-cfn',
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
