import type { DynamoDBDocumentClient } from '@aws-sdk/lib-dynamodb';
import {
  ASSISTANT_SYSTEM_PROMPT,
  FALLBACK_SEM_CONTEXTO,
  buildAssistantUserPrompt,
  formatProductContext,
  type Mensagem,
} from '../ai/prompts';
import type { AiClient } from '../ai/types';
import { loadProducts } from '../search/products';
import { verificarEntrada, verificarSaida, type MotivoEntrada, type MotivoSaida } from './guardrails';
import { loadIndex, rankDocs } from '../search/rank';

export interface AssistantDeps {
  ai: AiClient;
  ddb: DynamoDBDocumentClient;
  productsTable: string;
  indexTable: string;
  minScore: number;
}

export interface AssistantFonte {
  tipo: 'produto' | 'politica';
  id: string;
  titulo: string;
}

export interface AssistantResult {
  resposta: string;
  fontes: AssistantFonte[];
  /** false quando nada relevante foi recuperado: o modelo NÃO é chamado (evita alucinação e custo). */
  fundamentada: boolean;
  /** Quando uma guardrail interveio: o motivo (nunca o texto da pergunta). */
  bloqueio?: MotivoEntrada | MotivoSaida;
}

const TOP_KB = 3;
const TOP_PRODUTOS = 3;

/**
 * Pipeline RAG:
 *  1. embedding da pergunta;  2. recuperação (políticas + produtos mais parecidos);
 *  3. preço/estoque lidos ao vivo do banco;  4. modelo responde SÓ com o contexto recuperado.
 */
export async function answerQuestion(deps: AssistantDeps, pergunta: string, historicoBruto: Mensagem[]): Promise<AssistantResult> {
  // GUARDRAIL de entrada: injeção de prompt e dados sensíveis nem chegam ao Bedrock (e não são registrados em log).
  const entrada = verificarEntrada(pergunta);
  if (!entrada.ok) {
    console.warn(JSON.stringify({ guardrail: 'entrada', motivo: entrada.motivo }));
    return { resposta: entrada.mensagem, fontes: [], fundamentada: false, bloqueio: entrada.motivo };
  }
  // O histórico vem do navegador e pode ser forjado: mensagens suspeitas são descartadas.
  const historico = historicoBruto.filter((m) => verificarEntrada(m.texto).ok);

  // Perguntas curtas de continuação ("e em G?") ganham o contexto da pergunta anterior para a recuperação.
  const ultimaPergunta = [...historico].reverse().find((m) => m.papel === 'user')?.texto;
  const consulta = pergunta.length < 40 && ultimaPergunta ? `${ultimaPergunta} ${pergunta}` : pergunta;

  const vetor = await deps.ai.embed(consulta);
  const indice = await loadIndex(deps.ddb, deps.indexTable);
  const kb = rankDocs(vetor, indice, { k: TOP_KB, minScore: deps.minScore, docType: 'kb' });
  const produtos = rankDocs(vetor, indice, { k: TOP_PRODUTOS, minScore: deps.minScore, docType: 'product' });

  if (kb.length === 0 && produtos.length === 0) {
    return { resposta: FALLBACK_SEM_CONTEXTO, fontes: [], fundamentada: false };
  }

  const registros = await loadProducts(
    deps.ddb,
    deps.productsTable,
    produtos.map((r) => r.doc.refId).filter((id): id is number => typeof id === 'number'),
  );
  const porId = new Map(registros.map((r) => [r.id, r]));

  const fontes: AssistantFonte[] = [];
  const blocos: string[] = [];
  for (const r of kb) {
    blocos.push(`[Política da loja: ${r.doc.titulo}]\n${r.doc.texto}`);
    fontes.push({ tipo: 'politica', id: r.doc.docId, titulo: r.doc.titulo });
  }
  for (const r of produtos) {
    const registro = typeof r.doc.refId === 'number' ? porId.get(r.doc.refId) : undefined;
    if (!registro) continue;
    blocos.push(`[Produto]\n${formatProductContext(registro)}`);
    fontes.push({ tipo: 'produto', id: String(registro.id), titulo: registro.nome });
  }
  if (blocos.length === 0) return { resposta: FALLBACK_SEM_CONTEXTO, fontes: [], fundamentada: false };

  const texto = await deps.ai.generateText({
    system: ASSISTANT_SYSTEM_PROMPT,
    user: buildAssistantUserPrompt({ pergunta, historico, contexto: blocos.join('\n\n') }),
    maxTokens: 500,
    temperature: 0.2,
  });

  // GUARDRAIL de saída: sem links inventados, sem vazar o prompt, e todo preço citado precisa estar no contexto.
  const saida = verificarSaida(texto, blocos.join('\n\n'));
  if (!saida.ok) {
    console.warn(JSON.stringify({ guardrail: 'saida', motivo: saida.motivo }));
    return { resposta: saida.resposta, fontes: [], fundamentada: false, bloqueio: saida.motivo };
  }
  return { resposta: saida.resposta, fontes, fundamentada: true };
}
