import {
  BedrockRuntimeClient,
  InvokeModelCommand,
} from '@aws-sdk/client-bedrock-runtime';

const region = process.env.AWS_REGION ?? 'us-east-1';
const chatModelId =
  process.env.BEDROCK_CHAT_MODEL_ID ?? 'anthropic.claude-3-5-haiku-20241022-v1:0';
const embeddingModelId =
  process.env.BEDROCK_EMBEDDING_MODEL_ID ?? 'amazon.titan-embed-text-v2:0';

export const bedrockClient = new BedrockRuntimeClient({ region });

export interface EnriquecimentoProduto {
  descricaoEnriquecida: string;
  tagsEstilo: string[];
  ocasioes: string[];
  dicasCombinacao: string[];
  textoBusca: string;
}

export async function gerarEmbedding(texto: string): Promise<number[]> {
  const input = texto.trim().slice(0, 8000);
  const command = new InvokeModelCommand({
    modelId: embeddingModelId,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify({
      inputText: input,
      dimensions: 512,
      normalize: true,
    }),
  });

  const response = await bedrockClient.send(command);
  const body = JSON.parse(new TextDecoder().decode(response.body)) as {
    embedding?: number[];
  };

  if (!Array.isArray(body.embedding) || body.embedding.length === 0) {
    throw new Error('Bedrock não retornou um embedding válido.');
  }

  return body.embedding;
}

export async function enriquecerProduto(produto: {
  id: number;
  nome: string;
  categoria: string;
  preco: number;
  descricao: string;
}): Promise<EnriquecimentoProduto> {
  const prompt = [
    'Você é especialista em curadoria de moda feminina do e-commerce Aura Closet.',
    'Retorne APENAS um JSON válido, sem markdown e sem texto extra, com as chaves:',
    'descricaoEnriquecida (string, até 2 frases objetivas),',
    'tagsEstilo (array de até 5 strings curtas),',
    'ocasioes (array de até 4 strings curtas),',
    'dicasCombinacao (array de até 3 strings curtas),',
    'textoBusca (string consolidando nome, categoria, estilo, ocasiões e descrição para busca semântica).',
    `Produto: ${JSON.stringify(produto)}`,
  ].join('\n');

  const command = new InvokeModelCommand({
    modelId: chatModelId,
    contentType: 'application/json',
    accept: 'application/json',
    body: JSON.stringify({
      anthropic_version: 'bedrock-2023-05-31',
      max_tokens: 500,
      temperature: 0.2,
      messages: [{ role: 'user', content: [{ type: 'text', text: prompt }] }],
    }),
  });

  const response = await bedrockClient.send(command);
  const raw = JSON.parse(new TextDecoder().decode(response.body)) as {
    content?: Array<{ text?: string }>;
  };

  const text = raw.content?.[0]?.text?.trim() ?? '';
  const cleaned = text.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
  const parsed = JSON.parse(cleaned) as Partial<EnriquecimentoProduto>;

  const descricaoEnriquecida = parsed.descricaoEnriquecida?.trim() || produto.descricao;
  const tagsEstilo = Array.isArray(parsed.tagsEstilo) ? parsed.tagsEstilo.slice(0, 5) : [];
  const ocasioes = Array.isArray(parsed.ocasioes) ? parsed.ocasioes.slice(0, 4) : [];
  const dicasCombinacao = Array.isArray(parsed.dicasCombinacao)
    ? parsed.dicasCombinacao.slice(0, 3)
    : [];

  return {
    descricaoEnriquecida,
    tagsEstilo,
    ocasioes,
    dicasCombinacao,
    textoBusca:
      parsed.textoBusca?.trim() ||
      `${produto.nome}. ${produto.categoria}. ${descricaoEnriquecida}. ${tagsEstilo.join(', ')}. ${ocasioes.join(', ')}.`,
  };
}

export function calcularSimilaridadeCosseno(a: number[], b: number[]): number {
  if (a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}
