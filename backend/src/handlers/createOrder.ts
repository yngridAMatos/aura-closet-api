import { randomUUID } from 'node:crypto';
import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { BatchGetCommand, PutCommand, UpdateCommand } from '@aws-sdk/lib-dynamodb';
import { PutEventsCommand } from '@aws-sdk/client-eventbridge';
import { ddb, eventBridge } from '../lib/clients';
import { env } from '../lib/env';
import { json } from '../lib/http';
import type { OrderCreatedDetail, OrderItem, ProductRecord } from '../lib/types';
import { validateOrderRequest } from '../lib/validation';

// POST /api/orders
// Parte SÍNCRONA: valida, calcula o total com os preços do banco e grava o pedido como PENDING.
// Parte ASSÍNCRONA: publica OrderCreated no EventBridge; estoque e notificação acontecem depois.
export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  let body: unknown;
  try {
    body = JSON.parse(event.body ?? '');
  } catch {
    return json(400, { erro: 'JSON inválido.' });
  }

  const parsed = validateOrderRequest(body);
  if (!parsed.ok) return json(422, { erro: parsed.erro });
  const { cliente, itens } = parsed.value;

  try {
    const productsTable = env('PRODUCTS_TABLE');
    const ids = [...new Set(itens.map((i) => i.id))];
    const res = await ddb.send(
      new BatchGetCommand({ RequestItems: { [productsTable]: { Keys: ids.map((id) => ({ id })) } } }),
    );
    const produtos = new Map<number, ProductRecord>(
      ((res.Responses?.[productsTable] ?? []) as ProductRecord[]).map((p) => [p.id, p]),
    );

    // O preço vem SEMPRE do banco, nunca do navegador.
    const itensPedido: OrderItem[] = [];
    for (const item of itens) {
      const produto = produtos.get(item.id);
      if (!produto) return json(422, { erro: `Produto ${item.id} não encontrado.` });
      if (!(item.tamanho in (produto.estoque ?? {}))) {
        return json(422, { erro: `Tamanho ${item.tamanho} indisponível para ${produto.nome.trim()}.` });
      }
      itensPedido.push({
        id: produto.id,
        nome: produto.nome.trim(),
        tamanho: item.tamanho,
        quantidade: item.quantidade,
        precoUnitario: produto.preco,
      });
    }
    const total = Math.round(itensPedido.reduce((acc, i) => acc + i.precoUnitario * i.quantidade, 0) * 100) / 100;

    const orderId = randomUUID();
    const agora = new Date().toISOString();
    await ddb.send(
      new PutCommand({
        TableName: env('ORDERS_TABLE'),
        Item: { orderId, status: 'PENDING', cliente, itens: itensPedido, total, createdAt: agora, updatedAt: agora },
        ConditionExpression: 'attribute_not_exists(orderId)',
      }),
    );

    const detail: OrderCreatedDetail = { orderId, cliente, itens: itensPedido, total };
    const out = await eventBridge.send(
      new PutEventsCommand({
        Entries: [
          {
            EventBusName: env('EVENT_BUS_NAME'),
            Source: 'aura.orders',
            DetailType: 'OrderCreated',
            Detail: JSON.stringify(detail),
          },
        ],
      }),
    );

    if (out.FailedEntryCount) {
      await ddb.send(
        new UpdateCommand({
          TableName: env('ORDERS_TABLE'),
          Key: { orderId },
          UpdateExpression: 'SET #s = :failed, updatedAt = :now',
          ExpressionAttributeNames: { '#s': 'status' },
          ExpressionAttributeValues: { ':failed': 'FAILED', ':now': new Date().toISOString() },
        }),
      );
      return json(503, { erro: 'Não foi possível processar o pedido agora. Tente novamente.' });
    }

    // 201 imediato: o resultado final (CONFIRMED/REJECTED) chega por GET /api/orders/{id}.
    return json(201, { orderId, status: 'PENDING', total });
  } catch (err) {
    console.error('Falha ao criar pedido', err);
    return json(500, { erro: 'Erro interno ao criar o pedido.' });
  }
};
