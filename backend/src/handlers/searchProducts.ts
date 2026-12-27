import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { createBedrockClient } from '../ai/bedrock';
import { readAiConfig } from '../ai/config';
import { env } from '../lib/env';
import { json } from '../lib/http';
import { normalizarConsulta, semanticSearch } from '../search/semanticSearch';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const ai = createBedrockClient(readAiConfig());

// GET /api/search?q=...   Busca semântica: embedding da consulta + similaridade de cosseno com o índice.
// O CloudFront pode guardar cada resposta por texto buscado (5 min), evitando chamadas repetidas ao Bedrock.
export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  const consulta = normalizarConsulta(event.queryStringParameters?.q);
  if (!consulta.ok) return json(400, { erro: consulta.erro });

  try {
    const resposta = await semanticSearch(
      {
        ai,
        ddb,
        productsTable: env('PRODUCTS_TABLE'),
        indexTable: env('SEARCH_INDEX_TABLE'),
        minScore: Number(process.env.SEARCH_MIN_SCORE ?? 0.2),
      },
      consulta.q,
    );
    return json(200, resposta, { 'Cache-Control': 'public, max-age=300' });
  } catch (err) {
    console.error('Falha na busca semântica', err);
    return json(503, { erro: 'A busca inteligente está indisponível no momento. Tente novamente em instantes.' }, { 'Cache-Control': 'no-store' });
  }
};
