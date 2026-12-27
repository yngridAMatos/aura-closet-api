import { UpdateCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';

/**
 * Limite DIÁRIO global de uso de um recurso que custa dinheiro (ex.: o assistente, que chama o modelo de texto do Bedrock).
 * O throttling do API Gateway limita a velocidade, mas não o total do mês; este contador limita o total do dia
 * e, com isso, o custo máximo possível de IA, mesmo que alguém dispare o assistente em loop.
 *
 * Devolve true se ainda há cota (e já consome 1), false se o limite do dia foi atingido.
 */
export async function consumeDailyQuota(
  ddb: DynamoDBDocumentClient,
  table: string,
  feature: string,
  max: number,
  agora: Date = new Date(),
): Promise<boolean> {
  const dia = agora.toISOString().slice(0, 10); // dia em UTC
  try {
    await ddb.send(
      new UpdateCommand({
        TableName: table,
        Key: { docId: `quota#${feature}#${dia}` },
        UpdateExpression: 'ADD #c :um',
        ConditionExpression: 'attribute_not_exists(#c) OR #c < :max',
        ExpressionAttributeNames: { '#c': 'contagem' },
        ExpressionAttributeValues: { ':um': 1, ':max': max },
      }),
    );
    return true;
  } catch (err) {
    if ((err as Error).name === 'ConditionalCheckFailedException') return false;
    throw err;
  }
}
