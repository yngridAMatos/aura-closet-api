// Testa o acesso ao Bedrock ANTES do deploy:  npm run check:bedrock
// (precisa de AWS_REGION=us-east-1 e credenciais válidas)
import { createBedrockClient } from '../src/ai/bedrock';
import { readAiConfig } from '../src/ai/config';

async function main() {
  const config = readAiConfig();
  console.log('Modelos:', config);
  const ai = createBedrockClient(config);

  console.log('\n1) Modelo de texto...');
  const resposta = await ai.generateText({
    system: 'Responda em português, em uma frase curta.',
    user: 'Diga olá para uma loja de vestidos.',
    maxTokens: 60,
  });
  console.log('   OK:', resposta);

  console.log('\n2) Modelo de embeddings...');
  const vetor = await ai.embed('vestido leve para jantar');
  console.log(`   OK: ${vetor.length} dimensões, primeiros valores:`, vetor.slice(0, 3));
}

main().catch((err) => {
  console.error('\nFALHOU:', (err as Error).name, '-', (err as Error).message);
  console.error('Se for AccessDeniedException: confira o acesso aos modelos no console do Bedrock (us-east-1).');
  process.exit(1);
});
