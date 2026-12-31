import { createHash } from 'node:crypto';
import { join } from 'node:path';
import {
  CfnOutput,
  type CfnResource,
  Duration,
  RemovalPolicy,
  Stack,
  type StackProps,
} from 'aws-cdk-lib';
import { WebSocketApi, WebSocketStage } from 'aws-cdk-lib/aws-apigatewayv2';
import { WebSocketLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import {
  Distribution,
  HeadersFrameOption,
  HeadersReferrerPolicy,
  PriceClass,
  ResponseHeadersPolicy,
  type ResponseSecurityHeadersBehavior,
  ViewerProtocolPolicy,
} from 'aws-cdk-lib/aws-cloudfront';
import { S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { AttributeType, Billing, TableV2 } from 'aws-cdk-lib/aws-dynamodb';
import { PolicyStatement } from 'aws-cdk-lib/aws-iam';
import { Architecture, type CfnLayerVersion, Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { BlockPublicAccess, Bucket, BucketEncryption } from 'aws-cdk-lib/aws-s3';
import { BucketDeployment, CacheControl, Source } from 'aws-cdk-lib/aws-s3-deployment';
import { Trigger } from 'aws-cdk-lib/triggers';
import type { Construct } from 'constructs';
import { keepPreviewsOut } from './preview';

const LOG_RETENTION = RetentionDays.THREE_DAYS;
const HELPER_LOGS = {
  'Custom::S3AutoDeleteObjectsCustomResourceProvider': 'EmptierLogs',
  'AWSCDK.TriggerCustomResourceProviderCustomResourceProvider': 'TriggerLogs',
};

export type MattboxStackProps = StackProps & {
  webDist: string;
  /** Keeps the database even if the stack is deleted, and keeps PR stacks out. */
  isProd?: boolean;
  /** Lets the backend check the admin password. Without it, the admin panel stays locked. */
  adminPasswordHash?: string;
  /** The API's stage. It is part of the address that phones connect to. */
  socketStage?: string;
};

/** One complete copy of the game. Nothing in it costs money while idle. */
export class MattboxStack extends Stack {
  constructor(
    scope: Construct,
    id: string,
    {
      webDist,
      isProd = false,
      adminPasswordHash = '',
      socketStage = 'live',
      ...props
    }: MattboxStackProps,
  ) {
    super(scope, id, props);

    const table = new TableV2(this, 'Table', {
      partitionKey: { name: 'pk', type: AttributeType.STRING },
      sortKey: { name: 'sk', type: AttributeType.STRING },
      billing: Billing.onDemand(),
      timeToLiveAttribute: 'ttl',
      deletionProtection: isProd,
      removalPolicy: isProd ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
    });

    const backend = this.lambda('Backend', 'handler.ts', table);
    backend.addEnvironment('ADMIN_PASSWORD_HASH', adminPasswordHash);
    table.grant(
      backend,
      'dynamodb:GetItem',
      'dynamodb:PutItem',
      'dynamodb:UpdateItem',
      'dynamodb:DeleteItem',
    );

    const filler = this.lambda('PromptFiller', 'fillPrompts.ts', table);
    filler.addToRolePolicy(
      new PolicyStatement({
        actions: ['dynamodb:GetItem', 'dynamodb:PutItem'],
        resources: [table.tableArn],
        // The prompts, and nothing else in the table.
        conditions: { 'ForAllValues:StringEquals': { 'dynamodb:LeadingKeys': ['PROMPTS'] } },
      }),
    );

    const route = (name: string) => ({
      integration: new WebSocketLambdaIntegration(name, backend),
    });
    const api = new WebSocketApi(this, 'Api', {
      apiName: id,
      connectRouteOptions: route('OnConnect'),
      disconnectRouteOptions: route('OnDisconnect'),
      defaultRouteOptions: route('OnMessage'),
    });
    const live = new WebSocketStage(this, 'Live', {
      webSocketApi: api,
      stageName: socketStage,
      autoDeploy: true,
      throttle: { rateLimit: 100, burstLimit: 200 },
    });
    live.grantManagementApiAccess(backend);
    backend.addEnvironment('CONNECTIONS_URL', live.callbackUrl);

    const site = new Bucket(this, 'Site', {
      blockPublicAccess: BlockPublicAccess.BLOCK_ALL,
      encryption: BucketEncryption.S3_MANAGED,
      enforceSSL: true,
      removalPolicy: RemovalPolicy.DESTROY,
      autoDeleteObjects: true,
    });
    const distribution = new Distribution(this, 'Cdn', {
      comment: id,
      defaultRootObject: 'index.html',
      priceClass: PriceClass.PRICE_CLASS_100,
      defaultBehavior: {
        origin: S3BucketOrigin.withOriginAccessControl(site),
        viewerProtocolPolicy: ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        responseHeadersPolicy: this.securityHeaders(live.url),
      },
    });
    if (isProd) keepPreviewsOut(this, api, distribution);

    // New permissions can take a few seconds to work. A new distribution takes minutes, so wait for it.
    new Trigger(this, 'FillPrompts', { handler: filler, executeAfter: [filler, distribution] });

    const files = new BucketDeployment(this, 'SiteFiles', {
      destinationBucket: site,
      sources: [
        // The built config.json points at a local backend, so replace it with this stack's.
        Source.asset(webDist, { exclude: ['config.json'] }),
        Source.jsonData('config.json', { wsUrl: live.url }),
      ],
      cacheControl: [CacheControl.fromString('public, max-age=0, must-revalidate')],
      distribution,
      distributionPaths: ['/*'],
      memoryLimit: 256,
      logGroup: this.logGroup('SiteFilesLogs'),
    });

    // Named after its stack like everything else, so that PR stacks can be kept to their own.
    const layer = files.node.findChild('AwsCliLayer').node.defaultChild as CfnLayerVersion;
    layer.layerName = `${id}-aws-cli`;

    // CDK's own helpers would otherwise leave their logs behind.
    for (const [helper, logs] of Object.entries(HELPER_LOGS)) {
      const handler = this.node.findChild(helper).node.findChild('Handler') as CfnResource;
      handler.addPropertyOverride('LoggingConfig.LogGroup', this.logGroup(logs).logGroupName);
    }

    new CfnOutput(this, 'SiteUrl', { value: `https://${distribution.distributionDomainName}` });
    new CfnOutput(this, 'BackendUrl', { value: live.url });
  }

  private lambda(id: string, file: string, table: TableV2): NodejsFunction {
    return new NodejsFunction(this, id, {
      entry: join(import.meta.dirname, '../../backend/src', file),
      runtime: Runtime.NODEJS_24_X,
      architecture: Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(10),
      logGroup: this.logGroup(`${id}Logs`),
      bundling: { format: OutputFormat.CJS, minify: true, sourceMap: true, externalModules: [] },
      environment: { TABLE_NAME: table.tableName, NODE_OPTIONS: '--enable-source-maps' },
    });
  }

  private logGroup(id: string): LogGroup {
    return new LogGroup(this, id, {
      retention: LOG_RETENTION,
      removalPolicy: RemovalPolicy.DESTROY,
    });
  }

  /**
   * PR stacks may add and delete these, but not change them, because AWS cannot tell theirs from
   * prod's. So different headers get a different name, which makes them new ones.
   */
  private securityHeaders(backendUrl: string): ResponseHeadersPolicy {
    const headers = (connectTo: string): ResponseSecurityHeadersBehavior => ({
      contentSecurityPolicy: {
        override: true,
        contentSecurityPolicy: [
          "default-src 'self'",
          `connect-src 'self' ${connectTo}`,
          "img-src 'self' data:",
          "style-src 'self' 'unsafe-inline'",
          "frame-ancestors 'none'",
          "base-uri 'none'",
          "form-action 'self'",
        ].join('; '),
      },
      contentTypeOptions: { override: true },
      frameOptions: { frameOption: HeadersFrameOption.DENY, override: true },
      referrerPolicy: { referrerPolicy: HeadersReferrerPolicy.NO_REFERRER, override: true },
      strictTransportSecurity: { accessControlMaxAge: Duration.days(365), override: true },
    });
    const version = createHash('sha256')
      .update(JSON.stringify(headers('')))
      .digest('hex');
    return new ResponseHeadersPolicy(this, `SecurityHeaders${version.slice(0, 8)}`, {
      securityHeadersBehavior: headers(backendUrl),
    });
  }
}
