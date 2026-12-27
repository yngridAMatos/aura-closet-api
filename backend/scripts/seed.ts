// Carga manual do catálogo e da base de conhecimento (opcional: o deploy já faz isso via Custom Resource).
// Útil para reprocessar sem novo deploy. Dentro de backend/:
//   PRODUCTS_TABLE=... SEARCH_INDEX_TABLE=... AWS_REGION=us-east-1 npm run seed
// Opções:  --force  refaz o enriquecimento e os embeddings    --no-ai  só grava o catálogo básico
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createBedrockClient } from '../src/ai/bedrock';
import { readAiConfig } from '../src/ai/config';
import { KNOWLEDGE_DOCS } from '../src/knowledge/storeKnowledge';
import { runKnowledgeSeed } from '../src/seed/runKnowledgeSeed';
import { runSeed, type CatalogProduct } from '../src/seed/runSeed';

const args = new Set(process.argv.slice(2));
const productsTable = process.env.PRODUCTS_TABLE;
const indexTable = process.env.SEARCH_INDEX_TABLE;
if (!productsTable || !indexTable) {
  console.error('Defina PRODUCTS_TABLE e SEARCH_INDEX_TABLE (outputs da stack AuraClosetData).');
  process.exit(1);
}

async function main() {
  const config = readAiConfig();
  const ai = createBedrockClient(config);
  const arquivo = path.resolve(process.cwd(), 'data/catalog.json');
  const produtos = JSON.parse(await readFile(arquivo, 'utf-8')) as CatalogProduct[];
  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
  const force = args.has('--force');
  const semIa = args.has('--no-ai');

  const resumo = await runSeed(produtos, {
    ddb,
    ai: semIa ? undefined : ai,
    config,
    productsTable: productsTable!,
    indexTable: indexTable!,
    initialStock: Number(process.env.SEED_STOCK ?? 5),
    force,
    log: (m) => console.log(m),
  });
  const kb = semIa
    ? null
    : await runKnowledgeSeed(KNOWLEDGE_DOCS, { ddb, ai, config, indexTable: indexTable!, force, log: (m) => console.log(m) });

  console.log('\nResumo:', JSON.stringify({ catalogo: resumo, baseDeConhecimento: kb }, null, 2));
  if (resumo.falhas.length > 0 || (kb && kb.falhas.length > 0)) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
