import { createHash } from 'node:crypto';
import { GetCommand, PutCommand, type DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import type { AiConfig } from '../ai/config';
import type { AiClient } from '../ai/types';
import { encodeVector } from '../ai/vector';
import type { KbDoc } from '../knowledge/storeKnowledge';

export interface KnowledgeSeedOptions {
  ddb: DynamoDBDocumentClient;
  ai: AiClient;
  config: AiConfig;
  indexTable: string;
  force?: boolean;
  log?: (mensagem: string) => void;
}

export interface KnowledgeSeedSummary {
  total: number;
  indexados: number;
  ignorados: number;
  falhas: { id: string; erro: string }[];
}

/** Indexa a base de conhecimento (políticas da loja). Idempotente: só chama o Bedrock se o texto mudou. */
export async function runKnowledgeSeed(docs: KbDoc[], opts: KnowledgeSeedOptions): Promise<KnowledgeSeedSummary> {
  const { ddb, ai, config, indexTable, force = false } = opts;
  const log = opts.log ?? (() => undefined);
  const resumo: KnowledgeSeedSummary = { total: docs.length, indexados: 0, ignorados: 0, falhas: [] };

  for (const d of docs) {
    try {
      const docId = `kb#${d.id}`;
      const texto = `${d.titulo}. ${d.texto}`;
      const sourceHash = createHash('sha256').update(JSON.stringify([config.embedModelId, config.embedDimensions, texto])).digest('hex');
      const atual = await ddb.send(new GetCommand({ TableName: indexTable, Key: { docId }, ConsistentRead: true }));
      if (!force && atual.Item?.sourceHash === sourceHash) {
        resumo.ignorados++;
        log(`base de conhecimento já atualizada: ${d.id}`);
        continue;
      }
      const vetor = await ai.embed(texto);
      await ddb.send(
        new PutCommand({
          TableName: indexTable,
          Item: {
            docId,
            docType: 'kb',
            titulo: d.titulo,
            texto: d.texto,
            embedding: encodeVector(vetor),
            dimensoes: vetor.length,
            modelo: config.embedModelId,
            sourceHash,
            updatedAt: new Date().toISOString(),
          },
        }),
      );
      resumo.indexados++;
      log(`base de conhecimento indexada: ${d.id}`);
    } catch (err) {
      resumo.falhas.push({ id: d.id, erro: (err as Error).message });
      log(`FALHA ao indexar ${d.id}: ${(err as Error).message}`);
    }
  }
  return resumo;
}
