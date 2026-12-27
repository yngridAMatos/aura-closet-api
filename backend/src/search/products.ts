import { BatchGetCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { ProductRecord } from '../lib/types';

/** Busca os produtos "ao vivo" no banco: preço e estoque nunca vêm do texto indexado. */
export async function loadProducts(ddb: DynamoDBDocumentClient, table: string, ids: number[]): Promise<ProductRecord[]> {
  const unicos = [...new Set(ids)];
  if (unicos.length === 0) return [];
  const res = await ddb.send(new BatchGetCommand({ RequestItems: { [table]: { Keys: unicos.map((id) => ({ id })) } } }));
  return (res.Responses?.[table] ?? []) as ProductRecord[];
}
