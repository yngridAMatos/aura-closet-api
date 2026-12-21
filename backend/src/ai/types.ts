/** Interface mínima de IA usada pelo projeto. Permite trocar o Bedrock por um mock nos testes. */
export interface AiClient {
  generateText(input: { system: string; user: string; maxTokens?: number; temperature?: number }): Promise<string>;
  embed(text: string): Promise<number[]>;
}
