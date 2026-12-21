// Carga manual do catálogo (opcional: o deploy já faz isso sozinho via Custom Resource).
// Útil para reprocessar sem novo deploy. Dentro de backend/:
//   PRODUCTS_TABLE=... SEARCH_INDEX_TABLE=... AWS_REGION=us-east-1 npm run seed
// Opções:  --force  refaz o enriquecimento e os embeddings    --no-ai  só grava o catálogo básico
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createBedrockClient } from '../src/ai/bedrock';
import { readAiConfig } from '../src/ai/config';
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
  const arquivo = path.resolve(process.cwd(), 'data/catalog.json');
  const produtos = JSON.parse(await readFile(arquivo, 'utf-8')) as CatalogProduct[];
  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });

  const resumo = await runSeed(produtos, {
    ddb,
    ai: args.has('--no-ai') ? undefined : createBedrockClient(config),
    config,
    productsTable: productsTable!,
    indexTable: indexTable!,
    initialStock: Number(process.env.SEED_STOCK ?? 5),
    force: args.has('--force'),
    log: (m) => console.log(m),
  });
  console.log('\nResumo:', JSON.stringify(resumo, null, 2));
  if (resumo.falhas.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
