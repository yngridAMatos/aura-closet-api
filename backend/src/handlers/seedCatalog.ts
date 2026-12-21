import type { CloudFormationCustomResourceEvent } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createBedrockClient } from '../ai/bedrock';
import { readAiConfig } from '../ai/config';
import { env } from '../lib/env';
import { runSeed, type CatalogProduct } from '../seed/runSeed';
// Fonte única do catálogo: copie web/public/products.json para backend/data/catalog.json.
import catalogo from '../../data/catalog.json';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const PHYSICAL_ID = 'aura-catalog-seed';

// Custom Resource do CDK: roda automaticamente a cada `cdk deploy` em que o catálogo, o modelo
// ou a configuração mudaram. Não apaga dados quando a stack é removida (as tabelas somem com a stack de dados).
export const handler = async (event: CloudFormationCustomResourceEvent) => {
  if (event.RequestType === 'Delete') return { PhysicalResourceId: PHYSICAL_ID };

  const config = readAiConfig();
  const resumo = await runSeed(catalogo as CatalogProduct[], {
    ddb,
    ai: createBedrockClient(config),
    config,
    productsTable: env('PRODUCTS_TABLE'),
    indexTable: env('SEARCH_INDEX_TABLE'),
    initialStock: Number(process.env.SEED_STOCK ?? 5),
    force: event.ResourceProperties.Force === 'true',
    log: console.log,
  });
  console.log('Resumo do seed:', JSON.stringify(resumo));

  // Por padrão, falha de IA NÃO derruba o deploy (o catálogo básico já está no ar).
  // Com -c seedStrict=true o deploy falha, e o CloudFormation faz rollback.
  if (resumo.falhas.length > 0 && process.env.FAIL_ON_AI_ERROR === 'true') {
    throw new Error(`Seed com ${resumo.falhas.length} falha(s): ${JSON.stringify(resumo.falhas).slice(0, 800)}`);
  }

  return {
    PhysicalResourceId: PHYSICAL_ID,
    Data: {
      Total: String(resumo.total),
      Enriquecidos: String(resumo.enriquecidos + resumo.enriquecimentoIgnorado),
      Indexados: String(resumo.indexados + resumo.indexacaoIgnorada),
      Falhas: String(resumo.falhas.length),
    },
  };
};
