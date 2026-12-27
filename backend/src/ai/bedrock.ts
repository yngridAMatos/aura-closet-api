import { BedrockRuntimeClient, ConverseCommand, InvokeModelCommand } from '@aws-sdk/client-bedrock-runtime';
import type { AiConfig } from './config.ts';
import type { AiClient } from './types.ts';

export function createBedrockClient(
  config: AiConfig,
  // maxAttempts maior: contas novas têm limites baixos e o SDK refaz a chamada com espera crescente.
  client: BedrockRuntimeClient = new BedrockRuntimeClient({
    region: process.env.AWS_REGION ?? 'us-east-1',
    maxAttempts: 6,
  }),
): AiClient {
  return {
    async generateText({ system, user, maxTokens = 800, temperature = 0.3 }) {
      // Converse API: mesma chamada para qualquer modelo de texto do Bedrock.
      const res = await client.send(
        new ConverseCommand({
          modelId: config.textModelId,
          system: [{ text: system }],
          messages: [{ role: 'user', content: [{ text: user }] }],
          inferenceConfig: { maxTokens, temperature },
        }),
      );
      const partes = res.output?.message?.content ?? [];
      const texto = partes
        .map((p) => ('text' in p && typeof p.text === 'string' ? p.text : ''))
        .join('')
        .trim();
      if (!texto) throw new Error('O modelo não devolveu texto.');
      return texto;
    },

    async embed(text) {
      const res = await client.send(
        new InvokeModelCommand({
          modelId: config.embedModelId,
          contentType: 'application/json',
          accept: 'application/json',
          // normalize: true devolve vetor de norma 1, então similaridade = produto escalar.
          body: JSON.stringify({ inputText: text, dimensions: config.embedDimensions, normalize: true }),
        }),
      );
      const payload = JSON.parse(new TextDecoder().decode(res.body)) as { embedding?: number[] };
      if (!payload.embedding?.length) throw new Error('O modelo de embeddings devolveu um vetor vazio.');
      return payload.embedding;
    },
  };
}
