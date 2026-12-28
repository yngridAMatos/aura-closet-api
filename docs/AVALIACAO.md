# Relatório de avaliação da solução: Aura Closet

## 1. Objetivo

Verificar se a busca semântica e o assistente (chatbot com RAG) respondem corretamente na loja publicada:
https://de0h5ke42myp9.cloudfront.net

## 2. Como foi avaliado

- **Testes manuais** na loja publicada, em 28/12/2026.
- **Testes automatizados** do repositório: 111 aprovados (84 no back-end e 27 no front-end), com Bedrock e DynamoDB simulados.

## 3. Testes manuais

| Teste | Esperado | Obtido | Resultado |
|---|---|---|---|
| Busca: "peça jeans despojada" | Conjunto Jeans em primeiro | Conjunto Jeans Bana Bana em primeiro, seguido de dois vestidos que não são jeans | Passou, com ressalva |
| Chat: "qaunto custa o vestido midi da lança" | Preço e tamanhos corretos | "O Vestido Midi Lança Perfume custa R$ 550,00. Ele está disponível nos tamanhos P e M. 😊" | Passou |
| Chat: "Qual a medida do busto no P?" | Admitir que não tem a informação | "Não temos essa informação. Sugiro que entre em contato com a loja pelo WhatsApp para obter detalhes sobre as medidas. 😊" | Passou |

## 4. O que funcionou

- A busca colocou a peça certa em primeiro lugar.
- O assistente entendeu a pergunta mesmo com erro de digitação e com o nome incompleto do produto.
- O assistente não inventou a medida e indicou o WhatsApp.
- As respostas mostram as fontes usadas.

## 5. Limitações encontradas

- **Resultados sem relação na busca:** o Vestido Midi Lança Perfume e o Vestido Longo Bana Bana apareceram na busca por jeans.
- **Fontes em excesso no chat:** as respostas listam também peças sobre as quais a cliente não perguntou.
- **Preço com ponto nos cartões:** a vitrine mostra "R$ 370.00", e o chat usa o formato correto, com vírgula.
- **Sem soma de valores:** o assistente não calcula o total de duas ou mais peças. A verificação de preços só aceita valores que já estão no contexto.
- **Sem medidas:** o catálogo não tem busto, cintura e quadril por peça.

## 6. Melhorias propostas

| Melhoria | Como fazer | Prioridade |
|---|---|---|
| Filtrar resultados fracos na busca | Comparar as notas de similaridade com `npm run try:search` e subir a nota mínima (`SEARCH_MIN_SCORE`, hoje 0,2 por padrão) | Alta |
| Padronizar o preço | Formatar os valores dos cartões em reais (`pt-BR`) | Alta |
| Informar medidas | Cadastrar uma tabela de medidas por peça e incluir no contexto do assistente e na página do produto | Média |
| Somar o total | Calcular a soma no código, com os preços do banco, sem deixar a conta para o modelo | Média |
| Mostrar só fontes relevantes | Exibir apenas as peças citadas na resposta | Baixa |

## 7. Conclusão

Nos três testes manuais, a busca e o assistente entregaram o resultado esperado. O ponto principal a ajustar é a precisão da busca, que ainda traz peças sem relação com o pedido. A amostra é pequena, então esses testes não medem a qualidade da solução em todos os casos.