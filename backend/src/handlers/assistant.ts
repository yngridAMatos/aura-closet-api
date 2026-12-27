import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { answerQuestion } from '../assistant/answer';
import { validateAssistantInput } from '../assistant/validate';
import { createBedrockClient } from '../ai/bedrock';
import { readAiConfig } from '../ai/config';
import { env } from '../lib/env';
import { json } from '../lib/http';
import { consumeDailyQuota } from '../lib/quota';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const ai = createBedrockClient(readAiConfig());

// POST /api/assistant   Assistente virtual com RAG (sem cache: cada conversa é diferente).
export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  let body: unknown;
  try {
    body = JSON.parse(event.body ?? '');
  } catch {
    return json(400, { erro: 'JSON inválido.' });
  }

  const parsed = validateAssistantInput(body);
  if (!parsed.ok) return json(422, { erro: parsed.erro });

  try {
    // Trava de custo: no máximo N perguntas por dia no total (padrão 300), o que limita o gasto máximo com o modelo de texto.
    const limiteDiario = Number(process.env.ASSISTANT_DAILY_LIMIT ?? 300);
    const temCota = await consumeDailyQuota(ddb, env('SEARCH_INDEX_TABLE'), 'assistant', limiteDiario);
    if (!temCota) {
      return json(
        429,
        { erro: 'O assistente atingiu o limite de uso de hoje. Tente novamente amanhã ou fale com a loja pelo WhatsApp.' },
        { 'Cache-Control': 'no-store' },
      );
    }

    const resultado = await answerQuestion(
      {
        ai,
        ddb,
        productsTable: env('PRODUCTS_TABLE'),
        indexTable: env('SEARCH_INDEX_TABLE'),
        minScore: Number(process.env.ASSISTANT_MIN_SCORE ?? 0.2),
      },
      parsed.value.pergunta,
      parsed.value.historico,
    );
    return json(200, { ...resultado, geradoPorIA: true }, { 'Cache-Control': 'no-store' });
  } catch (err) {
    console.error('Falha no assistente', err);
    return json(503, { erro: 'O assistente está indisponível no momento. Tente novamente em instantes.' }, { 'Cache-Control': 'no-store' });
  }
};
