import { createHash } from 'node:crypto';
import type { Enriquecimento } from '../lib/types';
import type { AiClient } from './types';

/** Aumente este número para forçar o re-enriquecimento de todo o catálogo (ex.: ao mudar o prompt). */
export const ENRICH_VERSION = 1;

export interface EnrichmentInput {
  nome: string;
  categoria: string;
  descricao: string;
  tamanhos: string[];
}

export const SYSTEM_PROMPT = [
  'Você é redator de catálogo de uma loja brasileira de moda feminina (vestidos e conjuntos).',
  'Escreva em português do Brasil, em tom acolhedor e objetivo.',
  'Use APENAS o que está no nome, na categoria e na descrição do produto.',
  'Não invente composição de tecido, cor, medidas, modelagem específica, marca, preço, promoção, prazo ou política da loja.',
  'Quando faltar informação, descreva estilo e ocasiões de uso de forma geral, sem afirmar características que não foram dadas.',
  'Responda sempre e somente com JSON válido, sem texto antes ou depois e sem blocos de código.',
].join(' ');

export function buildUserPrompt(p: EnrichmentInput): string {
  return [
    'Produto da loja Aura Closet:',
    `- Nome: ${p.nome}`,
    `- Categoria: ${p.categoria}`,
    `- Descrição original: ${p.descricao}`,
    `- Tamanhos oferecidos: ${p.tamanhos.join(', ')}`,
    '',
    'Responda SOMENTE com um objeto JSON neste formato:',
    '{',
    '  "descricaoDetalhada": "2 a 4 frases (até 450 caracteres) que ajudem a cliente a imaginar a peça",',
    '  "tagsEstilo": ["3 a 6 palavras ou expressões curtas, em minúsculas"],',
    '  "ocasioes": ["2 a 5 ocasiões de uso, ex.: jantar, casamento de dia"],',
    '  "dicasCombinacao": ["2 a 3 sugestões curtas de como combinar a peça (acessórios, calçados, camadas)"]',
    '}',
  ].join('\n');
}

const limpar = (s: string, max: number) => s.trim().replace(/\s+/g, ' ').slice(0, max);

function lista(valor: unknown, campo: string, min: number, max: number, maxLen: number, minusculas = false): string[] {
  if (!Array.isArray(valor)) throw new Error(`Campo "${campo}" ausente ou inválido.`);
  const itens = [
    ...new Set(
      valor
        .filter((x): x is string => typeof x === 'string')
        .map((x) => limpar(x, maxLen))
        .map((x) => (minusculas ? x.toLowerCase() : x))
        .filter(Boolean),
    ),
  ].slice(0, max);
  if (itens.length < min) throw new Error(`Campo "${campo}" precisa de pelo menos ${min} item(ns).`);
  return itens;
}

/** Converte a resposta do modelo em dados validados. Lança erro se o formato não for o esperado. */
export function parseEnrichment(raw: string): Enriquecimento {
  const ini = raw.indexOf('{');
  const fim = raw.lastIndexOf('}');
  if (ini < 0 || fim <= ini) throw new Error('A resposta do modelo não contém JSON.');
  const obj = JSON.parse(raw.slice(ini, fim + 1)) as Record<string, unknown>;

  const descricaoDetalhada = typeof obj.descricaoDetalhada === 'string' ? limpar(obj.descricaoDetalhada, 600) : '';
  if (descricaoDetalhada.length < 40) throw new Error('Campo "descricaoDetalhada" ausente ou curto demais.');

  return {
    descricaoDetalhada,
    tagsEstilo: lista(obj.tagsEstilo, 'tagsEstilo', 3, 6, 40, true),
    ocasioes: lista(obj.ocasioes, 'ocasioes', 2, 5, 60),
    dicasCombinacao: lista(obj.dicasCombinacao, 'dicasCombinacao', 2, 3, 160),
  };
}

/** Texto consolidado que será transformado em embedding (busca semântica e, depois, RAG). */
export function buildIndexText(p: Pick<EnrichmentInput, 'nome' | 'categoria' | 'descricao'>, e: Enriquecimento): string {
  return [
    `Produto: ${p.nome.trim()}.`,
    `Categoria: ${p.categoria}.`,
    p.descricao.trim(),
    e.descricaoDetalhada,
    `Estilo: ${e.tagsEstilo.join(', ')}.`,
    `Ocasiões: ${e.ocasioes.join(', ')}.`,
    `Como combinar: ${e.dicasCombinacao.join(' ')}`,
  ].join(' ');
}

/** Muda quando algo que influencia o texto gerado muda: dados do produto, modelo ou versão do prompt. */
export function originHash(p: Pick<EnrichmentInput, 'nome' | 'categoria' | 'descricao'>, textModelId: string): string {
  return createHash('sha256')
    .update(JSON.stringify([ENRICH_VERSION, textModelId, p.nome.trim(), p.categoria, p.descricao.trim()]))
    .digest('hex');
}

export async function enrichProduct(ai: AiClient, p: EnrichmentInput): Promise<Enriquecimento> {
  let ultimoErro: unknown;
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    try {
      const reforco = tentativa > 1 ? '\n\nLembre: responda SOMENTE com JSON válido, no formato pedido.' : '';
      const raw = await ai.generateText({
        system: SYSTEM_PROMPT,
        user: buildUserPrompt(p) + reforco,
        maxTokens: 700,
        temperature: 0.3,
      });
      return parseEnrichment(raw);
    } catch (err) {
      ultimoErro = err;
    }
  }
  throw ultimoErro instanceof Error ? ultimoErro : new Error('Falha ao enriquecer o produto.');
}
