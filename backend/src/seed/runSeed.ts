import { createHash } from "node:crypto";
import {
  GetCommand,
  PutCommand,
  UpdateCommand,
  type DynamoDBDocumentClient,
} from "@aws-sdk/lib-dynamodb";
import {
  buildIndexText,
  ENRICH_VERSION,
  enrichProduct,
  originHash,
} from "../ai/enrich";
import type { AiConfig } from "../ai/config";
import type { AiClient } from "../ai/types";
import { encodeVector } from "../ai/vector";
import type { Enriquecimento } from "../lib/types";

export interface CatalogProduct {
  id: number;
  nome: string;
  categoria: string;
  tamanhos: string[];
  preco: number;
  imagem: string;
  descricao: string;
}

export interface SeedOptions {
  ddb: DynamoDBDocumentClient;
  /** Sem `ai`, só o catálogo básico é gravado (sem enriquecimento nem índice). */
  ai?: AiClient;
  config: AiConfig;
  productsTable: string;
  indexTable: string;
  /** Estoque inicial por tamanho, usado SOMENTE para produtos que ainda não têm estoque. */
  initialStock: number;
  /** Refaz o enriquecimento e os embeddings mesmo que nada tenha mudado. */
  force?: boolean;
  log?: (mensagem: string) => void;
}

export interface SeedSummary {
  total: number;
  enriquecidos: number;
  enriquecimentoIgnorado: number;
  indexados: number;
  indexacaoIgnorada: number;
  falhas: { id: number; etapa: "enriquecimento" | "indexacao"; erro: string }[];
}

const sha256 = (valor: unknown) =>
  createHash("sha256").update(JSON.stringify(valor)).digest("hex");

/**
 * Carga IDEMPOTENTE do catálogo. Pode rodar quantas vezes quiser:
 *  - o estoque existente NUNCA é reiniciado (if_not_exists);
 *  - o Bedrock só é chamado quando o conteúdo (ou o modelo/versão do prompt) mudou;
 *  - uma falha de IA em um produto não impede o catálogo básico de ficar disponível.
 */
export async function runSeed(
  products: CatalogProduct[],
  opts: SeedOptions,
): Promise<SeedSummary> {
  const {
    ddb,
    ai,
    config,
    productsTable,
    indexTable,
    initialStock,
    force = false,
  } = opts;
  const log = opts.log ?? (() => undefined);
  const resumo: SeedSummary = {
    total: products.length,
    enriquecidos: 0,
    enriquecimentoIgnorado: 0,
    indexados: 0,
    indexacaoIgnorada: 0,
    falhas: [],
  };

  for (const p of products) {
    const agora = new Date().toISOString();

    // 1) Dados básicos + estoque inicial (só se ainda não existir).
    const estoqueInicial = Object.fromEntries(
      p.tamanhos.map((t) => [t.trim().toUpperCase(), initialStock]),
    );
    await ddb.send(
      new UpdateCommand({
        TableName: productsTable,
        Key: { id: p.id },
        UpdateExpression:
          "SET nome = :nome, categoria = :categoria, preco = :preco, imagem = :imagem, " +
          "descricao = :descricao, estoque = if_not_exists(estoque, :estoque), updatedAt = :now",
        ExpressionAttributeValues: {
          ":nome": p.nome.trim(),
          ":categoria": p.categoria,
          ":preco": p.preco,
          ":imagem": p.imagem,
          ":descricao": p.descricao.trim(),
          ":estoque": estoqueInicial,
          ":now": agora,
        },
      }),
    );
    log(`catálogo ok: ${p.id} - ${p.nome.trim()}`);

    if (!ai) continue;

    // 2) Enriquecimento com Bedrock (pulado se a origem não mudou).
    let texto: string;
    try {
      const atual = await ddb.send(
        new GetCommand({
          TableName: productsTable,
          Key: { id: p.id },
          ConsistentRead: true,
        }),
      );
      const hash = originHash(p, config.textModelId);
      if (
        !force &&
        atual.Item?.enriquecimento?.hashOrigem === hash &&
        typeof atual.Item.textoIndexacao === "string"
      ) {
        texto = atual.Item.textoIndexacao;
        resumo.enriquecimentoIgnorado++;
        log(`enriquecimento já atualizado: ${p.id}`);
      } else {
        const e: Enriquecimento = await enrichProduct(ai, p);
        texto = buildIndexText(p, e);
        await ddb.send(
          new UpdateCommand({
            TableName: productsTable,
            Key: { id: p.id },
            UpdateExpression:
              "SET descricaoDetalhada = :d, tagsEstilo = :t, ocasioes = :o, dicasCombinacao = :c, " +
              "textoIndexacao = :x, enriquecimento = :m",
            ExpressionAttributeValues: {
              ":d": e.descricaoDetalhada,
              ":t": e.tagsEstilo,
              ":o": e.ocasioes,
              ":c": e.dicasCombinacao,
              ":x": texto,
              ":m": {
                modelo: config.textModelId,
                versao: ENRICH_VERSION,
                geradoEm: agora,
                hashOrigem: hash,
              },
            },
          }),
        );
        resumo.enriquecidos++;
        log(`enriquecido pelo Bedrock: ${p.id}`);
      }
    } catch (err) {
      resumo.falhas.push({
        id: p.id,
        etapa: "enriquecimento",
        erro: (err as Error).message,
      });
      log(`FALHA no enriquecimento de ${p.id}: ${(err as Error).message}`);
      continue; // sem texto enriquecido não há o que indexar
    }

    // 3) Embedding do texto consolidado (pulado se texto, modelo e dimensões não mudaram).
    try {
      const docId = `product#${p.id}`;
      const sourceHash = sha256([
        config.embedModelId,
        config.embedDimensions,
        texto,
      ]);
      const indice = await ddb.send(
        new GetCommand({
          TableName: indexTable,
          Key: { docId },
          ConsistentRead: true,
        }),
      );
      if (!force && indice.Item?.sourceHash === sourceHash) {
        resumo.indexacaoIgnorada++;
        log(`índice já atualizado: ${p.id}`);
        continue;
      }
      const vetor = await ai.embed(texto);
      await ddb.send(
        new PutCommand({
          TableName: indexTable,
          Item: {
            docId,
            docType: "product",
            refId: p.id,
            titulo: p.nome.trim(),
            texto,
            embedding: encodeVector(vetor),
            dimensoes: vetor.length,
            modelo: config.embedModelId,
            sourceHash,
            updatedAt: agora,
          },
        }),
      );
      resumo.indexados++;
      log(`indexado (embedding): ${p.id}`);
    } catch (err) {
      resumo.falhas.push({
        id: p.id,
        etapa: "indexacao",
        erro: (err as Error).message,
      });
      log(`FALHA na indexação de ${p.id}: ${(err as Error).message}`);
    }
  }

  return resumo;
}
