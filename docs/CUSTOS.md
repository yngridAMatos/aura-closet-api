# Custos e FinOps

Este documento estima quanto o Aura Closet custa por mês e explica como o gasto é controlado.
A conta do bootcamp tem um voucher de **US$ 20**.

> **Como ler os números.** São estimativas de ordem de grandeza, calculadas com os preços públicos de referência de
> `us-east-1` listados abaixo (Bedrock consultado em dezembro de 2026; os demais serviços são preços de tabela
> conhecidos). Preços mudam: confirme na página de preços de cada serviço ou no AWS Pricing Calculator.
> Os tamanhos de prompt são **estimativas** (o assistente envia cerca de 1.600 tokens e recebe cerca de 160); o valor real
> pode ser medido nas métricas `InputTokenCount` e `OutputTokenCount` do Bedrock no CloudWatch.

## Preços usados

| Serviço | Preço de referência |
|---|---|
| Amazon Nova Lite (texto) | US$ 0,06 por milhão de tokens de entrada e US$ 0,24 por milhão de saída |
| Titan Text Embeddings V2 | US$ 0,02 por milhão de tokens |
| API Gateway HTTP API | US$ 1,00 por milhão de requisições |
| Lambda | US$ 0,20 por milhão de requisições + US$ 0,0000133334 por GB-segundo (ARM); camada gratuita mensal de 1 milhão de requisições e 400 mil GB-s |
| DynamoDB sob demanda | US$ 0,125 por milhão de unidades de leitura e US$ 0,625 por milhão de escrita |
| CloudFront | camada gratuita mensal de 1 TB de saída e 10 milhões de requisições |
| Alarme do CloudWatch (padrão) | US$ 0,10 por alarme por mês |
| S3 | US$ 0,023 por GB-mês (o site tem cerca de 62 MB) |

## Custo de cada operação de IA

| Operação | Tokens (estimativa) | Custo por operação |
|---|---|---|
| Pergunta ao assistente | ~1.600 entrada + ~160 saída (Nova Lite) + ~25 (embedding) | **US$ 0.000135** |
| Busca inteligente | ~15 tokens (embedding) | **US$ 0.00000030** |
| Carga completa do catálogo (8 produtos: enriquecimento + embeddings + 5 textos da loja) | ~3.600 entrada + ~2.000 saída + ~5.500 de embedding | **US$ 0.0008** (menos de 1 centavo) |

## Cenários mensais

| Item | A (avaliação) | B (uso moderado) | C (uso intenso) |
|---|---|---|---|
| Perguntas ao assistente | 100 | 1.000 | 10.000 |
| Buscas inteligentes (sem cache) | 200 | 3.000 | 30.000 |
| Pedidos | 50 | 500 | 5.000 |
| Requisições à API (total) | 5.000 | 100.000 | 1.000.000 |
| **Bedrock: assistente** (Nova Lite + Titan) | US$ 0,013 | US$ 0,135 | US$ 1,349 |
| **Bedrock: busca** (Titan) | US$ 0,000 | US$ 0,001 | US$ 0,009 |
| API Gateway (HTTP API) | US$ 0,005 | US$ 0,100 | US$ 1,000 |
| Lambda (após camada gratuita) | US$ 0,000 | US$ 0,000 | US$ 0,000 |
| DynamoDB sob demanda | US$ 0,000 | US$ 0,005 | US$ 0,049 |
| Alarmes do CloudWatch (2 DLQs) | US$ 0,200 | US$ 0,200 | US$ 0,200 |
| **Total estimado por mês** | **US$ 0,219** | **US$ 0,441** | **US$ 2,607** |

O custo dominante é o **assistente** (modelo de texto). Mesmo no cenário intenso, o total fica longe do voucher.
CloudFront, S3 e SNS/SQS/EventBridge ficam dentro das camadas gratuitas ou em frações de centavo nesses volumes.

## O que impede um gasto inesperado

1. **Throttling por rota** no API Gateway: busca a 5 requisições por segundo e assistente a 2 por segundo.
2. **Cota diária global do assistente** (`ASSISTANT_DAILY_LIMIT`, padrão 300 perguntas por dia), contada no DynamoDB.
   Depois do limite a API responde `429` e o chat orienta a falar com a loja pelo WhatsApp. Com 300 perguntas por dia durante
   30 dias, o teto de Bedrock do assistente é de cerca de **US$ 1.21 por mês**. Só o throttling não bastaria:
   2 requisições por segundo, sem parar, durante um mês, custariam centenas de dólares.
3. **Resposta sem chamar o modelo** quando nada relevante é recuperado (economia e menos alucinação).
4. **Cache**: o `Cache-Control` das respostas da busca e do catálogo permite que o CloudFront reaproveite respostas
   (a política do CloudFront para a busca é opcional: `-c searchCache=true`).
5. **Seed idempotente**: o Bedrock só é chamado de novo quando o conteúdo, o modelo ou o prompt mudam.
6. **Modelos baratos**: Nova Lite e Titan V2 (da própria Amazon, sem formulário de acesso).
7. **Alarme da DLQ** (CloudWatch + SNS): mensagens paradas em fila de erro avisam por e-mail.
8. **AWS Budget** (abaixo).

## AWS Budget

Pelo CDK (stack opcional, porque algumas contas de bootcamp bloqueiam budgets):

```bash
cd infra
npm run deploy -- -c notificationEmail=voce@email.com -c budgetEmail=voce@email.com -c budgetUsd=15
```

Isso cria o orçamento mensal `aura-closet-mensal`, com avisos por e-mail em 50 %, 80 % e 100 % do gasto real e em 100 % da previsão.

Se a conta não permitir, crie pelo console: **Billing and Cost Management → Budgets → Create budget → Cost budget**,
valor mensal de US$ 15 e alertas em 50, 80 e 100 %.

## Como medir o custo real

- **Cost Explorer**, agrupando por serviço (Bedrock, Lambda, DynamoDB, CloudFront).
- **CloudWatch → Métricas → Bedrock**: `InvocationCount`, `InputTokenCount` e `OutputTokenCount` por modelo.
- O contador da cota diária fica no item `quota#assistant#AAAA-MM-DD` da tabela do índice, no DynamoDB.

## Limitações desta estimativa

- Os tokens por pergunta variam com o tamanho das respostas e do contexto recuperado.
- Não inclui logs do CloudWatch além de volumes mínimos nem transferência de dados fora da camada gratuita.
- Valores em dólar sem impostos e sem variação cambial.
