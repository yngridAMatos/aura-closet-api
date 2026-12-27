// Calibra a busca/assistente: mostra a nota (similaridade) de cada documento para uma consulta.
//   $env:SEARCH_INDEX_TABLE="..."; $env:AWS_REGION="us-east-1"; npm run try:search -- "vestido para casamento"
// Use para ajustar SEARCH_MIN_SCORE e ASSISTANT_MIN_SCORE (infra/lib/api-stack.ts).
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createBedrockClient } from '../src/ai/bedrock';
import { readAiConfig } from '../src/ai/config';
import { loadIndex, rankDocs } from '../src/search/rank';

const consulta = process.argv.slice(2).join(' ').trim();
const tabela = process.env.SEARCH_INDEX_TABLE;
if (!consulta || !tabela) {
  console.error('Uso: SEARCH_INDEX_TABLE=... npm run try:search -- "sua consulta"');
  process.exit(1);
}

async function main() {
  const ai = createBedrockClient(readAiConfig());
  const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}));
  const vetor = await ai.embed(consulta);
  const indice = await loadIndex(ddb, tabela!);
  const ranking = rankDocs(vetor, indice, { k: 50, minScore: -1 });
  console.log(`Consulta: "${consulta}"\n`);
  for (const r of ranking) console.log(`${r.score.toFixed(3)}  [${r.doc.docType}]  ${r.doc.titulo}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
