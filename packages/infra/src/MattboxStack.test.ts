import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { App } from 'aws-cdk-lib';
import { Match, Template } from 'aws-cdk-lib/assertions';
import { beforeAll, expect, test } from 'vitest';
import { MattboxStack } from './MattboxStack';
import { previewLimits } from './preview';

/** Everything the stack may contain. None of these has a standing charge as configured here. */
const FREE_WHEN_IDLE = new Set([
  'AWS::ApiGatewayV2::Api',
  'AWS::ApiGatewayV2::Integration',
  'AWS::ApiGatewayV2::Route',
  'AWS::ApiGatewayV2::Stage',
  'AWS::CloudFront::Distribution',
  'AWS::CloudFront::OriginAccessControl',
  'AWS::CloudFront::ResponseHeadersPolicy',
  'AWS::DynamoDB::GlobalTable',
  'AWS::IAM::Policy',
  'AWS::IAM::Role',
  'AWS::Lambda::Function',
  'AWS::Lambda::LayerVersion',
  'AWS::Lambda::Permission',
  'AWS::Lambda::Version',
  'AWS::Logs::LogGroup',
  'AWS::S3::Bucket',
  'AWS::S3::BucketPolicy',
  'Custom::CDKBucketDeployment',
  'Custom::S3AutoDeleteObjects',
  'Custom::Trigger',
]);

let template: Template;
let prod: Template;
let webDist: string;

beforeAll(() => {
  webDist = mkdtempSync(join(tmpdir(), 'mattbox-web-'));
  writeFileSync(join(webDist, 'index.html'), '<!doctype html>');
  const app = new App({ context: { 'aws:cdk:bundling-stacks': [] } });
  template = Template.fromStack(
    new MattboxStack(app, 'mattbox-pr-1', { webDist, ...previewLimits() }),
  );
  const prodApp = new App({ context: { 'aws:cdk:bundling-stacks': [] } });
  prod = Template.fromStack(new MattboxStack(prodApp, 'mattbox-prod', { webDist, isProd: true }));
}, 60_000);

const resources = () => Object.entries(template.toJSON().Resources as Record<string, Resource>);
type Resource = { Type: string; DeletionPolicy?: string; Properties?: Record<string, unknown> };

type LoggingConfig = { LogGroup?: { Ref: string } };

test('tables never use autoscaling, which the preview role could delete', () => {
  for (const stack of [template, prod]) {
    stack.allResourcesProperties('AWS::DynamoDB::GlobalTable', { BillingMode: 'PAY_PER_REQUEST' });
    expect(JSON.stringify(stack.toJSON())).not.toMatch(/AutoScaling/);
  }
});

test('contains nothing with a standing charge', () => {
  const unexpected = resources().filter(([, { Type }]) => !FREE_WHEN_IDLE.has(Type));
  expect(unexpected.map(([, { Type }]) => Type)).toEqual([]);
  for (const [, { Properties }] of resources()) {
    expect(Properties).not.toHaveProperty('ProvisionedConcurrencyConfig');
  }
});

test('keeps the bucket private', () => {
  template.allResourcesProperties('AWS::S3::Bucket', {
    PublicAccessBlockConfiguration: {
      BlockPublicAcls: true,
      BlockPublicPolicy: true,
      IgnorePublicAcls: true,
      RestrictPublicBuckets: true,
    },
  });
  template.resourceCountIs('AWS::CloudFront::OriginAccessControl', 1);
});

test('leaves nothing behind when it is destroyed', () => {
  for (const type of ['AWS::S3::Bucket', 'AWS::DynamoDB::GlobalTable', 'AWS::Logs::LogGroup']) {
    template.allResources(type, { DeletionPolicy: 'Delete' });
  }
  template.resourceCountIs('Custom::S3AutoDeleteObjects', 1);

  const logGroups = resources().filter(([, { Type }]) => Type === 'AWS::Logs::LogGroup');
  const functions = resources().filter(([, { Type }]) => Type === 'AWS::Lambda::Function');
  const usedLogGroups = functions.map(
    ([, { Properties }]) => (Properties?.LoggingConfig as LoggingConfig | undefined)?.LogGroup?.Ref,
  );
  expect(usedLogGroups.sort()).toEqual(logGroups.map(([id]) => id).sort());
  for (const [, { Properties }] of logGroups) expect(Properties?.RetentionInDays).toBe(3);
});

test('keeps the database when prod is deleted by mistake', () => {
  prod.hasResource('AWS::DynamoDB::GlobalTable', {
    DeletionPolicy: 'Retain',
    UpdateReplacePolicy: 'Retain',
    Properties: { Replicas: [Match.objectLike({ DeletionProtectionEnabled: true })] },
  });
});

test('passes on the admin password hash, and stays locked without one', () => {
  const environment = (hash: string) => ({
    Environment: { Variables: Match.objectLike({ ADMIN_PASSWORD_HASH: hash }) },
  });
  template.hasResourceProperties('AWS::Lambda::Function', environment(''));
  const app = new App({ context: { 'aws:cdk:bundling-stacks': [] } });
  const stack = new MattboxStack(app, 'mattbox-pr-2', { webDist, adminPasswordHash: 'salt:key' });
  Template.fromStack(stack).hasResourceProperties('AWS::Lambda::Function', environment('salt:key'));
});

test('limits how fast the backend can be called', () => {
  template.hasResourceProperties('AWS::ApiGatewayV2::Stage', {
    DefaultRouteSettings: { ThrottlingRateLimit: 100, ThrottlingBurstLimit: 200 },
  });
});

test('expires old rooms', () => {
  template.hasResourceProperties('AWS::DynamoDB::GlobalTable', {
    TimeToLiveSpecification: { AttributeName: 'ttl', Enabled: true },
  });
});

test('tells the pipeline where everything is', () => {
  template.hasOutput('SiteUrl', { Value: Match.anyValue() });
  template.hasOutput('BackendUrl', { Value: Match.anyValue() });
});

test('fills the prompt table during deployment, once the filler may write to it', () => {
  const [[, trigger] = []] = Object.entries(template.findResources('Custom::Trigger'));
  expect(JSON.stringify(trigger?.Properties.HandlerArn)).toContain('PromptFiller');
  expect(trigger?.DependsOn).toEqual(
    expect.arrayContaining([
      expect.stringMatching(/^PromptFillerServiceRoleDefaultPolicy/),
      expect.stringMatching(/^Cdn/),
    ]),
  );
});

test('lets each function do only what it needs with the table', () => {
  const allowed = Object.values(template.findResources('AWS::IAM::Policy'))
    .flatMap(({ Properties }) => Properties.PolicyDocument.Statement)
    .map(({ Action, Condition }) => ({ actions: [Action].flat(), Condition }))
    .filter(({ actions }) => actions.some((action) => action.startsWith('dynamodb:')));
  const verbs = (...names: string[]) => names.map((name) => `dynamodb:${name}Item`);
  const onlyPrompts = { 'ForAllValues:StringEquals': { 'dynamodb:LeadingKeys': ['PROMPTS'] } };
  expect(allowed).toHaveLength(2);
  expect(allowed).toContainEqual({ actions: verbs('Get', 'Put', 'Update', 'Delete') });
  expect(allowed).toContainEqual({ actions: verbs('Get', 'Put'), Condition: onlyPrompts });
});

test('a PR stack stays within what the preview role allows', () => {
  for (const [, { Type, Properties }] of resources()) {
    if (Type === 'AWS::IAM::Role') {
      expect(JSON.stringify(Properties?.PermissionsBoundary)).toContain('mattbox-preview-limit');
    }
    if (Type === 'AWS::Lambda::LayerVersion') {
      expect(Properties?.LayerName).toBe('mattbox-pr-1-aws-cli');
    }
  }
  template.hasResourceProperties('AWS::ApiGatewayV2::Stage', { StageName: 'preview' });
  // CDK's own bucket and roles are for prod.
  expect(JSON.stringify(template.toJSON())).not.toContain('cdk-hnb659fds');
});

test('prod bars the preview role from its API and its distribution', () => {
  const [api = ''] = Object.keys(prod.findResources('AWS::ApiGatewayV2::Api'));
  const [distribution = ''] = Object.keys(prod.findResources('AWS::CloudFront::Distribution'));
  const [bar] = Object.values(prod.findResources('AWS::IAM::RolePolicy'));
  expect(bar?.Properties.RoleName).toBe('mattbox-preview-cfn');
  const [statement] = bar?.Properties.PolicyDocument.Statement ?? [];
  expect(statement).toMatchObject({ Effect: 'Deny', Action: ['apigateway:*', 'cloudfront:*'] });
  const barred = JSON.stringify(statement.Resource);
  expect(barred.split(`"${api}"`)).toHaveLength(4);
  expect(barred.split(`"${distribution}"`)).toHaveLength(2);
  template.resourceCountIs('AWS::IAM::RolePolicy', 0);
});
