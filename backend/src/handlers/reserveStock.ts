import type { SQSBatchItemFailure, SQSBatchResponse, SQSEvent } from 'aws-lambda';
import { GetCommand, TransactWriteCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import type { TransactionCanceledException } from '@aws-sdk/client-dynamodb';
import { PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { ddb, eventBridge } from '../lib/clients';
import { env } from '../lib/env';
import type { OrderCreatedDetail } from '../lib/types';

type Outcome = 'OrderConfirmed' | 'OrderRejected';

// Publica o RESULTADO do processamento. A notificação por e-mail escuta estes eventos,
// e não o OrderCreated, para que o e-mail diga se o pedido foi confirmado ou rejeitado.
async function publishOutcome(tipo: Outcome, detail: OrderCreatedDetail, motivo?: string): Promise<void> {
  const out = await eventBridge.send(
    new PutEventsCommand({
      Entries: [
        {
          EventBusName: env('EVENT_BUS_NAME'),
          Source: 'aura.orders',
          DetailType: tipo,
          Detail: JSON.stringify({ ...detail, motivo }),
        },
      ],
    }),
  );
  if (out.FailedEntryCount) throw new Error(`Falha ao publicar ${tipo}`);
}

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

  let confirmado = false;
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
              // Idempotência: se a mensagem for entregue duas vezes, a 2ª falha aqui.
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
    confirmado = true;
  } catch (err) {
    const e = err as TransactionCanceledException;
    const falhouCondicao = e.name === 'TransactionCanceledException' &&
      (e.CancellationReasons ?? []).some((r) => r.Code === 'ConditionalCheckFailed');
    // Conflito/throttling não é regra de negócio: relança para o SQS tentar de novo.
    if (!falhouCondicao) throw err;
  }

  if (confirmado) {
    await publishOutcome('OrderConfirmed', detail);
    return;
  }

  const pedido = await ddb.send(new GetCommand({ TableName: ordersTable, Key: { orderId } }));
  const statusAtual = pedido.Item?.status as string | undefined;

  // Entrega repetida (ou nova tentativa depois de falhar ao publicar): o pedido já foi decidido.
  // Republicamos o resultado para garantir que o aviso saia pelo menos uma vez.
  if (statusAtual === 'CONFIRMED') return publishOutcome('OrderConfirmed', detail);
  if (statusAtual === 'REJECTED') return publishOutcome('OrderRejected', detail, 'ESTOQUE_INSUFICIENTE');
  if (statusAtual !== 'PENDING') return;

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
    if ((err as Error).name === 'ConditionalCheckFailedException') return;
    throw err;
  }
  await publishOutcome('OrderRejected', detail, 'ESTOQUE_INSUFICIENTE');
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
