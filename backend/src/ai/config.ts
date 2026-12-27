export interface AiConfig {
  /** Modelo de texto (Converse API): enriquecimento do catálogo e, na Fase 2, respostas do assistente. */
  textModelId: string;
  /** Modelo de embeddings (Titan Text Embeddings V2). */
  embedModelId: string;
  /** Dimensões do vetor: 256, 512 ou 1024 (Titan V2). */
  embedDimensions: number;
}

export const AI_DEFAULTS: AiConfig = {
  textModelId: 'amazon.nova-lite-v1:0',
  embedModelId: 'amazon.titan-embed-text-v2:0',
  embedDimensions: 512,
};

export function readAiConfig(vars: Record<string, string | undefined> = process.env): AiConfig {
  return {
    textModelId: vars.TEXT_MODEL_ID || AI_DEFAULTS.textModelId,
    embedModelId: vars.EMBED_MODEL_ID || AI_DEFAULTS.embedModelId,
    embedDimensions: Number(vars.EMBED_DIMENSIONS || AI_DEFAULTS.embedDimensions),
  };
}
