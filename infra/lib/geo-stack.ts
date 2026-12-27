import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { CfnOutput, CustomResource, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import type * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { DynamoEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import type * as s3 from 'aws-cdk-lib/aws-s3';
import * as cr from 'aws-cdk-lib/custom-resources';
import type { Construct } from 'constructs';

export interface GeoStackProps extends StackProps {
  productsTable: dynamodb.ITable;
  siteBucket: s3.IBucket;
  siteUrl: string;
}

/**
 * GEO: publica no S3 as páginas estáticas com JSON-LD, robots.txt, sitemap.xml, llms.txt e o feed do catálogo.
 * Só usa S3, Lambda e DynamoDB Streams: não altera nada no CloudFront.
 */
export class GeoStack extends Stack {
  constructor(scope: Construct, id: string, props: GeoStackProps) {
    super(scope, id, props);
    const { productsTable, siteBucket, siteUrl } = props;

    const root = path.join(__dirname, '../../');
    const shellPath = path.join(root, 'web/dist/app-shell.html');
    if (!existsSync(shellPath)) {
      throw new Error('web/dist/app-shell.html não encontrado. Rode "npm run build" em web (o build gera esse arquivo).');
    }
    // Reexecuta a publicação quando o front (novos arquivos com hash), os modelos de página ou a base de conhecimento mudam.
    const contentHash = createHash('sha256')
      .update(readFileSync(shellPath))
      .update(readFileSync(path.join(root, 'backend/src/geo/render.ts')))
      .update(readFileSync(path.join(root, 'backend/src/knowledge/storeKnowledge.ts')))
      .digest('hex');

    const fn = new nodejs.NodejsFunction(this, 'PublishGeoFn', {
      entry: path.join(root, 'backend/src/handlers/publishGeo.ts'),
      projectRoot: path.join(root, 'backend'),
      depsLockFilePath: path.join(root, 'backend/package-lock.json'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 256,
      timeout: Duration.minutes(2),
      environment: {
        PRODUCTS_TABLE: productsTable.tableName,
        SITE_BUCKET: siteBucket.bucketName,
        SITE_URL: siteUrl,
      },
      bundling: { minify: true, target: 'node22' },
      logGroup: new logs.LogGroup(this, 'PublishGeoFnLogs', {
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    productsTable.grantReadData(fn);
    siteBucket.grantReadWrite(fn);

    // Mudou preço, estoque ou texto? Em até ~30 s as páginas e os dados estruturados são republicados.
    fn.addEventSource(
      new DynamoEventSource(productsTable, {
        startingPosition: lambda.StartingPosition.LATEST,
        batchSize: 100,
        maxBatchingWindow: Duration.seconds(30),
        retryAttempts: 2,
      }),
    );

    const provider = new cr.Provider(this, 'GeoProvider', {
      onEventHandler: fn,
      logGroup: new logs.LogGroup(this, 'GeoProviderLogs', {
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    const publicacao = new CustomResource(this, 'PublishGeo', {
      serviceToken: provider.serviceToken,
      properties: { ContentHash: contentHash },
    });

    new CfnOutput(this, 'GeoPaginasPublicadas', { value: publicacao.getAttString('Paginas') });
  }
}
