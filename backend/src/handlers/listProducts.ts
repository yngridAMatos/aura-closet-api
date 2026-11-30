import type { APIGatewayProxyResultV2 } from 'aws-lambda';
import { ScanCommand } from '@aws-sdk/lib-dynamodb';
import { ddb } from '../lib/clients';
import { env } from '../lib/env';
import { json } from '../lib/http';
import { toPublicProduct, type ProductRecord } from '../lib/types';

// GET /api/products  (síncrono: o cliente espera o catálogo)
export const handler = async (): Promise<APIGatewayProxyResultV2> => {
  try {
    const registros: ProductRecord[] = [];
    let lastKey: Record<string, unknown> | undefined;
    do {
      const res = await ddb.send(
        new ScanCommand({ TableName: env('PRODUCTS_TABLE'), ExclusiveStartKey: lastKey }),
      );
      registros.push(...((res.Items ?? []) as ProductRecord[]));
      lastKey = res.LastEvaluatedKey;
    } while (lastKey);

    const produtos = registros
      .sort((a, b) => a.id - b.id)
      .map(toPublicProduct)
      .filter((p) => p.tamanhos.length > 0); // esconde o que está sem estoque

    // O CloudFront respeita este cabeçalho (limitado pela cache policy: 0 a 300 s).
    return json(200, produtos, { 'Cache-Control': 'public, max-age=60' });
  } catch (err) {
    console.error('Falha ao listar produtos', err);
    return json(500, { erro: 'Erro interno ao carregar o catálogo.' });
  }
};
