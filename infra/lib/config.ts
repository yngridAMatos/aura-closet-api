import type { App } from 'aws-cdk-lib';

export interface AiSettings {
  textModelId: string;
  embedModelId: string;
  embedDimensions: number;
}

/** Valores padrão. Para trocar: cdk deploy -c textModelId=... -c embedModelId=... -c embedDimensions=512 */
export function readAiSettings(app: App): AiSettings {
  const ctx = (chave: string) => app.node.tryGetContext(chave) as string | undefined;
  const settings: AiSettings = {
    textModelId: ctx('textModelId') ?? 'amazon.nova-lite-v1:0',
    embedModelId: ctx('embedModelId') ?? 'amazon.titan-embed-text-v2:0',
    embedDimensions: Number(ctx('embedDimensions') ?? 512),
  };
  if (settings.embedModelId.startsWith('amazon.titan-embed-text-v2') && ![256, 512, 1024].includes(settings.embedDimensions)) {
    throw new Error('embedDimensions deve ser 256, 512 ou 1024 para o Titan Text Embeddings V2.');
  }
  return settings;
}
