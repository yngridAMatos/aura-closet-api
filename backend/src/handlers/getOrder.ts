import type { APIGatewayProxyEventV2, APIGatewayProxyResultV2 } from 'aws-lambda';
import { GetCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from '../lib/clients';
import { env } from '../lib/env';
import { json } from '../lib/http';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/orders/{orderId}  (o front consulta o status enquanto o processamento assíncrono acontece)
export const handler = async (event: APIGatewayProxyEventV2): Promise<APIGatewayProxyResultV2> => {
  const orderId = event.pathParameters?.orderId;
  if (!orderId || !UUID.test(orderId)) return json(400, { erro: 'Identificador de pedido inválido.' });

  try {
    const res = await ddb.send(new GetCommand({ TableName: env('ORDERS_TABLE'), Key: { orderId } }));
    if (!res.Item) return json(404, { erro: 'Pedido não encontrado.' });

    // Não devolvemos os dados do cliente (nome e telefone).
    const { status, total, itens, motivo, createdAt, updatedAt } = res.Item;
    return json(200, { orderId, status, total, itens, motivo, createdAt, updatedAt }, { 'Cache-Control': 'no-store' });
  } catch (err) {
    console.error('Falha ao buscar pedido', err);
    return json(500, { erro: 'Erro interno ao buscar o pedido.' });
  }
};
