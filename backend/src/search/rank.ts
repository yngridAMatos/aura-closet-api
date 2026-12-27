import { ScanCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import { cosineSimilarity, decodeVector } from '../ai/vector';

export type DocType = 'product' | 'kb';

export interface IndexDoc {
  docId: string;
  docType: DocType;
  refId?: number;
  titulo: string;
  texto: string;
  vetor: number[];
}

export interface Ranked {
  doc: IndexDoc;
  score: number;
}

/** Lê o índice inteiro (dezenas de documentos): mais simples e barato que um banco vetorial dedicado. */
export async function loadIndex(ddb: DynamoDBDocumentClient, table: string): Promise<IndexDoc[]> {
  const docs: IndexDoc[] = [];
  let lastKey: Record<string, unknown> | undefined;
  do {
    const res = await ddb.send(new ScanCommand({ TableName: table, ExclusiveStartKey: lastKey }));
    for (const item of res.Items ?? []) {
      if (!(item.embedding instanceof Uint8Array)) continue;
      docs.push({
        docId: item.docId as string,
        docType: item.docType as DocType,
        refId: item.refId as number | undefined,
        titulo: item.titulo as string,
        texto: item.texto as string,
        vetor: decodeVector(item.embedding),
      });
    }
    lastKey = res.LastEvaluatedKey;
  } while (lastKey);
  return docs;
}

/** Ordena por similaridade de cosseno e descarta o que está abaixo da nota mínima. */
export function rankDocs(
  query: number[],
  docs: IndexDoc[],
  opts: { k: number; minScore: number; docType?: DocType },
): Ranked[] {
  return docs
    .filter((d) => (!opts.docType || d.docType === opts.docType) && d.vetor.length === query.length)
    .map((doc) => ({ doc, score: cosineSimilarity(query, doc.vetor) }))
    .filter((r) => r.score >= opts.minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, opts.k);
}
