import type { SQSBatchItemFailure, SQSBatchResponse, SQSEvent } from 'aws-lambda';
import { GetCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { ddb } from '../lib/clients';
import { env } from '../lib/env';
import type { OrderCreatedDetail } from '../lib/types';

// Consumidor ASSÍNCRONO (fila SQS alimentada pelo EventBridge).
// Desconta o estoque e confirma o pedido na MESMA transação: ou acontece tudo, ou nada.
async function processOrder(detail: OrderCreatedDetail): Promise<void> {
  const productsTable = env('PRODUCTS_TABLE');
  const ordersTable = env('ORDERS_TABLE');
  const { orderId } = detail;

  const quantidades = new Map<string, { id: number; tamanho: string; quantidade: number }>();
  for (const i of detail.itens) {
    const key = `${i.id}#${i.tamanho}`;
    const atual = quantidades.get(key);
    if (atual) atual.quantidade += i.quantidade;
    else quantidades.set(key, { id: i.id, tamanho: i.tamanho, quantidade: i.quantidade });
  }

  try {
    await ddb.send(
      new TransactWriteCommand({
        TransactItems: [
          ...[...quantidades.values()].map((i) => ({
            Update: {
              TableName: productsTable,
              Key: { id: i.id },
              UpdateExpression: 'SET estoque.#t = estoque.#t - :q',
              ConditionExpression: 'attribute_exists(id) AND estoque.#t >= :q',
              ExpressionAttributeNames: { '#t': i.tamanho },
              ExpressionAttributeValues: { ':q': i.quantidade },
            },
          })),
          {
            Update: {
              TableName: ordersTable,
              Key: { orderId },
              UpdateExpression: 'SET #s = :confirmed, updatedAt = :now',
              // Idempotência: se a mensagem for entregue duas vezes, a 2ª falha aqui e é ignorada.
              ConditionExpression: '#s = :pending',
              ExpressionAttributeNames: { '#s': 'status' },
              ExpressionAttributeValues: {
                ':confirmed': 'CONFIRMED',
                ':pending': 'PENDING',
                ':now': new Date().toISOString(),
              },
            },
          },
        ],
      }),
    );
    return;
  } catch (err) {
    const e = err as TransactionCanceledException;
    const falhouCondicao = e.name === 'TransactionCanceledException' &&
      (e.CancellationReasons ?? []).some((r) => r.Code === 'ConditionalCheckFailed');
    // Conflito/throttling não é regra de negócio: relança para o SQS tentar de novo.
    if (!falhouCondicao) throw err;
  }

  const pedido = await ddb.send(new GetCommand({ TableName: ordersTable, Key: { orderId } }));
  if (pedido.Item?.status !== 'PENDING') return; // já processado antes (entrega duplicada)

  try {
    await ddb.send(
      new UpdateCommand({
        TableName: ordersTable,
        Key: { orderId },
        UpdateExpression: 'SET #s = :rejected, motivo = :m, updatedAt = :now',
        ConditionExpression: '#s = :pending',
        ExpressionAttributeNames: { '#s': 'status' },
        ExpressionAttributeValues: {
          ':rejected': 'REJECTED',
          ':pending': 'PENDING',
          ':m': 'ESTOQUE_INSUFICIENTE',
          ':now': new Date().toISOString(),
        },
      }),
    );
  } catch (err) {
    if ((err as Error).name !== 'ConditionalCheckFailedException') throw err;
  }
}

export const handler = async (event: SQSEvent): Promise<SQSBatchResponse> => {
  const batchItemFailures: SQSBatchItemFailure[] = [];
  for (const record of event.Records) {
    try {
      // O corpo da mensagem é o envelope do EventBridge; os dados do pedido ficam em `detail`.
      const envelope = JSON.parse(record.body) as { detail: OrderCreatedDetail };
      await processOrder(envelope.detail);
    } catch (err) {
      console.error('Falha ao processar estoque', record.messageId, err);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
};
