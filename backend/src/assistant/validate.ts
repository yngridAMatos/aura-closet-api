import type { Mensagem } from '../ai/prompts';

export interface AssistantInput {
  pergunta: string;
  historico: Mensagem[];
}

type Result = { ok: true; value: AssistantInput } | { ok: false; erro: string };

const MAX_CHARS = 500;
const MAX_HISTORICO = 6;

// Remove < e > para que a cliente não consiga "fechar" as tags <contexto> e <conversa> do prompt.
const limpar = (s: string) => s.replace(/[<>]/g, '').replace(/\s+/g, ' ').trim();

export function validateAssistantInput(body: unknown): Result {
  if (typeof body !== 'object' || body === null) return { ok: false, erro: 'Corpo da requisição inválido.' };
  const { pergunta, historico } = body as Record<string, unknown>;

  if (typeof pergunta !== 'string') return { ok: false, erro: 'Escreva sua pergunta.' };
  const p = limpar(pergunta);
  if (p.length < 2) return { ok: false, erro: 'Escreva sua pergunta.' };
  if (p.length > MAX_CHARS) return { ok: false, erro: `A pergunta pode ter no máximo ${MAX_CHARS} caracteres.` };

  const hist: Mensagem[] = [];
  if (historico !== undefined) {
    if (!Array.isArray(historico)) return { ok: false, erro: 'Histórico inválido.' };
    for (const m of historico.slice(-MAX_HISTORICO)) {
      if (typeof m !== 'object' || m === null) return { ok: false, erro: 'Histórico inválido.' };
      const { papel, texto } = m as Record<string, unknown>;
      if ((papel !== 'user' && papel !== 'assistant') || typeof texto !== 'string') {
        return { ok: false, erro: 'Histórico inválido.' };
      }
      const t = limpar(texto).slice(0, MAX_CHARS);
      if (t) hist.push({ papel, texto: t });
    }
  }
  return { ok: true, value: { pergunta: p, historico: hist } };
}
