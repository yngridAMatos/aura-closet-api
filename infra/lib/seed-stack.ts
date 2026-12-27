import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import { CfnOutput, CustomResource, Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import type * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as cr from 'aws-cdk-lib/custom-resources';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import type { Construct } from 'constructs';
import { bedrockInvokePolicy } from './bedrock-policy';
import type { AiSettings } from './config';

export interface SeedStackProps extends StackProps {
  productsTable: dynamodb.ITable;
  searchIndexTable: dynamodb.ITable;
  ai: AiSettings;
  /** -c seedStrict=true: falha de IA derruba o deploy. */
  strict: boolean;
  /** -c reseed=true: refaz enriquecimento e embeddings mesmo sem mudanças. */
  force: boolean;
}

/**
 * Pós-deploy automatizado: um Custom Resource roda a carga idempotente do catálogo
 * (dados + enriquecimento no Bedrock + embeddings) e da base de conhecimento do assistente.
 */
export class SeedStack extends Stack {
  constructor(scope: Construct, id: string, props: SeedStackProps) {
    super(scope, id, props);
    const { productsTable, searchIndexTable, ai } = props;

    const catalogPath = path.join(__dirname, '../../backend/data/catalog.json');
    const knowledgePath = path.join(__dirname, '../../backend/src/knowledge/storeKnowledge.ts');
    if (!existsSync(catalogPath)) {
      throw new Error('Arquivo backend/data/catalog.json não encontrado. Copie web/public/products.json para esse caminho.');
    }
    // O hash do catálogo + base de conhecimento + configuração de IA faz o CloudFormation reexecutar o seed só quando algo muda.
    const contentHash = createHash('sha256')
      .update(readFileSync(catalogPath))
      .update(readFileSync(knowledgePath))
      .update(JSON.stringify(ai))
      .digest('hex');

    const seedFn = new nodejs.NodejsFunction(this, 'SeedCatalogFn', {
      entry: path.join(__dirname, '../../backend/src/handlers/seedCatalog.ts'),
      projectRoot: path.join(__dirname, '../../backend'),
      depsLockFilePath: path.join(__dirname, '../../backend/package-lock.json'),
      handler: 'handler',
      runtime: lambda.Runtime.NODEJS_22_X,
      architecture: lambda.Architecture.ARM_64,
      memorySize: 512,
      timeout: Duration.minutes(10),
      environment: {
        PRODUCTS_TABLE: productsTable.tableName,
        SEARCH_INDEX_TABLE: searchIndexTable.tableName,
        TEXT_MODEL_ID: ai.textModelId,
        EMBED_MODEL_ID: ai.embedModelId,
        EMBED_DIMENSIONS: String(ai.embedDimensions),
        SEED_STOCK: '5',
        FAIL_ON_AI_ERROR: String(props.strict),
      },
      // Empacota o SDK junto: o seed usa a Converse API e não depende da versão do SDK do runtime.
      bundling: { minify: true, target: 'node22', externalModules: [] },
      logGroup: new logs.LogGroup(this, 'SeedCatalogFnLogs', {
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });
    productsTable.grantReadWriteData(seedFn);
    searchIndexTable.grantReadWriteData(seedFn);
    seedFn.addToRolePolicy(bedrockInvokePolicy(this, [ai.textModelId, ai.embedModelId]));

    const provider = new cr.Provider(this, 'SeedProvider', {
      onEventHandler: seedFn,
      logGroup: new logs.LogGroup(this, 'SeedProviderLogs', {
        retention: logs.RetentionDays.ONE_WEEK,
        removalPolicy: RemovalPolicy.DESTROY,
      }),
    });

    const seed = new CustomResource(this, 'CatalogSeed', {
      serviceToken: provider.serviceToken,
      properties: {
        ContentHash: contentHash,
        ...(props.force ? { Force: 'true', Nonce: String(Date.now()) } : {}),
      },
    });

    new CfnOutput(this, 'SeedProdutos', { value: seed.getAttString('Total') });
    new CfnOutput(this, 'SeedEnriquecidos', { value: seed.getAttString('Enriquecidos') });
    new CfnOutput(this, 'SeedIndexados', { value: seed.getAttString('Indexados') });
    new CfnOutput(this, 'SeedBaseConhecimento', { value: seed.getAttString('BaseConhecimento') });
    new CfnOutput(this, 'SeedFalhas', { value: seed.getAttString('Falhas') });
  }
}
