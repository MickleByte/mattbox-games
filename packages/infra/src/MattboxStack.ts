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
  ViewerProtocolPolicy,
} from 'aws-cdk-lib/aws-cloudfront';
import { S3BucketOrigin } from 'aws-cdk-lib/aws-cloudfront-origins';
import { AttributeType, Billing, TableV2 } from 'aws-cdk-lib/aws-dynamodb';
import { Architecture, Runtime } from 'aws-cdk-lib/aws-lambda';
import { NodejsFunction, OutputFormat } from 'aws-cdk-lib/aws-lambda-nodejs';
import { LogGroup, RetentionDays } from 'aws-cdk-lib/aws-logs';
import { BlockPublicAccess, Bucket, BucketEncryption } from 'aws-cdk-lib/aws-s3';
import { BucketDeployment, CacheControl, Source } from 'aws-cdk-lib/aws-s3-deployment';
import type { Construct } from 'constructs';

const LOG_RETENTION = RetentionDays.THREE_DAYS;
const WS_STAGE = 'live';
const BUCKET_EMPTIER = 'Custom::S3AutoDeleteObjectsCustomResourceProvider';

export type MattboxStackProps = StackProps & {
  webDist: string;
  /** Holds on to the database even if the stack is deleted. */
  keepData?: boolean;
  /** Lets the backend check the admin password. Without it, the admin panel stays locked. */
  adminPasswordHash?: string;
};

/** One complete copy of the game. Nothing in it costs money while idle. */
export class MattboxStack extends Stack {
  constructor(
    scope: Construct,
    id: string,
    { webDist, keepData = false, adminPasswordHash = '', ...props }: MattboxStackProps,
  ) {
    super(scope, id, props);

    const table = new TableV2(this, 'Table', {
      partitionKey: { name: 'pk', type: AttributeType.STRING },
      sortKey: { name: 'sk', type: AttributeType.STRING },
      billing: Billing.onDemand(),
      timeToLiveAttribute: 'ttl',
      deletionProtection: keepData,
      removalPolicy: keepData ? RemovalPolicy.RETAIN : RemovalPolicy.DESTROY,
    });

    const backend = new NodejsFunction(this, 'Backend', {
      entry: join(import.meta.dirname, '../../backend/src/handler.ts'),
      runtime: Runtime.NODEJS_24_X,
      architecture: Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.seconds(10),
      logGroup: this.logGroup('BackendLogs'),
      bundling: { format: OutputFormat.CJS, minify: true, sourceMap: true, externalModules: [] },
      environment: {
        TABLE_NAME: table.tableName,
        ADMIN_PASSWORD_HASH: adminPasswordHash,
        NODE_OPTIONS: '--enable-source-maps',
      },
    });
    table.grant(
      backend,
      'dynamodb:GetItem',
      'dynamodb:PutItem',
      'dynamodb:UpdateItem',
      'dynamodb:DeleteItem',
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
      stageName: WS_STAGE,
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
    new BucketDeployment(this, 'SiteFiles', {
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

    // CDK's bucket-emptying helper would otherwise leave its logs behind.
    const emptier = this.node.findChild(BUCKET_EMPTIER).node.findChild('Handler') as CfnResource;
    emptier.addPropertyOverride(
      'LoggingConfig.LogGroup',
      this.logGroup('EmptierLogs').logGroupName,
    );

    new CfnOutput(this, 'SiteUrl', { value: `https://${distribution.distributionDomainName}` });
    new CfnOutput(this, 'BackendUrl', { value: live.url });
  }

  private logGroup(id: string): LogGroup {
    return new LogGroup(this, id, {
      retention: LOG_RETENTION,
      removalPolicy: RemovalPolicy.DESTROY,
    });
  }

  private securityHeaders(backendUrl: string): ResponseHeadersPolicy {
    return new ResponseHeadersPolicy(this, 'SecurityHeaders', {
      securityHeadersBehavior: {
        contentSecurityPolicy: {
          override: true,
          contentSecurityPolicy: [
            "default-src 'self'",
            `connect-src 'self' ${backendUrl}`,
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
      },
    });
  }
}
