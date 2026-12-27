import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { AiClient } from '../ai/types';
import { toPublicProduct, type PublicProduct } from '../lib/types';
import { loadProducts } from './products';
import { loadIndex, rankDocs } from './rank';

export interface SearchDeps {
  ai: AiClient;
  ddb: DynamoDBDocumentClient;
  productsTable: string;
  indexTable: string;
  minScore: number;
}

export interface SearchResponse {
  query: string;
  total: number;
  resultados: (PublicProduct & { score: number })[];
}

const MAX_RESULTADOS = 8;

type Consulta = { ok: true; q: string } | { ok: false; erro: string };

/** Valida e normaliza o texto buscado (espaços repetidos, tamanho mínimo e máximo). */
export function normalizarConsulta(bruta: string | undefined): Consulta {
  const q = (bruta ?? '').replace(/\s+/g, ' ').trim();
  if (q.length < 2) return { ok: false, erro: 'Digite pelo menos 2 caracteres para buscar.' };
  if (q.length > 120) return { ok: false, erro: 'A busca pode ter no máximo 120 caracteres.' };
  return { ok: true, q };
}

/**
 * Busca semântica: embedding da consulta (Bedrock) + similaridade de cosseno com o índice de produtos.
 * Preço, tamanhos e estoque vêm do banco; peças sem estoque não aparecem.
 */
export async function semanticSearch(deps: SearchDeps, q: string): Promise<SearchResponse> {
  const vetor = await deps.ai.embed(q);
  const indice = await loadIndex(deps.ddb, deps.indexTable);
  const ranking = rankDocs(vetor, indice, { k: MAX_RESULTADOS, minScore: deps.minScore, docType: 'product' });

  const registros = await loadProducts(
    deps.ddb,
    deps.productsTable,
    ranking.map((r) => r.doc.refId).filter((id): id is number => typeof id === 'number'),
  );
  const porId = new Map(registros.map((r) => [r.id, r]));

  const resultados = ranking.flatMap((r) => {
    const registro = typeof r.doc.refId === 'number' ? porId.get(r.doc.refId) : undefined;
    if (!registro) return [];
    const produto = toPublicProduct(registro);
    if (produto.tamanhos.length === 0) return []; // sem estoque: não aparece na busca
    return [{ ...produto, score: Math.round(r.score * 1000) / 1000 }];
  });
  return { query: q, total: resultados.length, resultados };
}
