import type { CloudFormationCustomResourceEvent } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createBedrockClient } from '../ai/bedrock';
import { readAiConfig } from '../ai/config';
import { KNOWLEDGE_DOCS } from '../knowledge/storeKnowledge';
import { env } from '../lib/env';
import { runKnowledgeSeed } from '../seed/runKnowledgeSeed';
import { runSeed, type CatalogProduct } from '../seed/runSeed';
// Fonte única do catálogo: copie web/public/products.json para backend/data/catalog.json.
import catalogo from '../../data/catalog.json';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const PHYSICAL_ID = 'aura-catalog-seed';

// Custom Resource do CDK: roda automaticamente a cada `cdk deploy` em que o catálogo, a base de conhecimento,
// o modelo ou a configuração mudaram. Não apaga dados quando a stack é removida.
export const handler = async (event: CloudFormationCustomResourceEvent) => {
  if (event.RequestType === 'Delete') return { PhysicalResourceId: PHYSICAL_ID };

  const config = readAiConfig();
  const ai = createBedrockClient(config);
  const force = event.ResourceProperties.Force === 'true';
  const indexTable = env('SEARCH_INDEX_TABLE');

  const resumo = await runSeed(catalogo as CatalogProduct[], {
    ddb,
    ai,
    config,
    productsTable: env('PRODUCTS_TABLE'),
    indexTable,
    initialStock: Number(process.env.SEED_STOCK ?? 5),
    force,
    log: console.log,
  });
  const kb = await runKnowledgeSeed(KNOWLEDGE_DOCS, { ddb, ai, config, indexTable, force, log: console.log });
  console.log('Resumo do seed:', JSON.stringify({ catalogo: resumo, baseDeConhecimento: kb }));

  const falhas = resumo.falhas.length + kb.falhas.length;
  // Por padrão, falha de IA NÃO derruba o deploy (o catálogo básico já está no ar).
  // Com -c seedStrict=true o deploy falha, e o CloudFormation faz rollback.
  if (falhas > 0 && process.env.FAIL_ON_AI_ERROR === 'true') {
    throw new Error(`Seed com ${falhas} falha(s): ${JSON.stringify({ c: resumo.falhas, k: kb.falhas }).slice(0, 800)}`);
  }

  return {
    PhysicalResourceId: PHYSICAL_ID,
    Data: {
      Total: String(resumo.total),
      Enriquecidos: String(resumo.enriquecidos + resumo.enriquecimentoIgnorado),
      Indexados: String(resumo.indexados + resumo.indexacaoIgnorada),
      BaseConhecimento: String(kb.indexados + kb.ignorados),
      Falhas: String(falhas),
    },
  };
};
