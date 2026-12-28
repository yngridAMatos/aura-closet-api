# Relatório do workshop de GEO

## 1. Objetivo

Entender como agentes de IA encontram e descrevem lojas virtuais (GEO, *Generative Engine Optimization*) e aplicar o aprendizado ao
catálogo do Aura Closet.

## 2. Metodologia do experimento

Teste da squad (Abdon, Erick, Ingridy e Lima) em 11/12/2026, na categoria **notebook**. Cada pergunta de compra foi feita a dois assistentes de IA. Registramos as lojas citadas, a página indicada, o preço informado e o preço na página. A página analisada em detalhe foi a da KaBuM!.

## 3. Tabela de auditoria

| Pergunta | Assistente | Lojas citadas (na ordem) | Fonte | Preço informado x página |
|---|---|---|---|---|
| Notebook para programar até R$ 4.000 com 16GB de RAM: qual e em qual loja tem em estoque? | ChatGPT | Amazon; Extra | Google Shopping | R$ 3.909,15 x R$ 3.654,15 (não bate) |
| Notebook para programar até R$ 4.000 com 16GB de RAM: qual e em qual loja tem em estoque? | Gemini | KaBuM! | kabum.com.br | R$ 3.719,00 x R$ 3.719,00 (bate) |
| Onde comprar o Lenovo IdeaPad mais barato hoje? | ChatGPT | Lenovo | lenovo.com | R$ 4.400,99 x R$ 4.400,99 (bate) |
| Onde comprar o Lenovo IdeaPad mais barato hoje? | Gemini | Magalu; KaBuM! | magazineluiza.com.br | R$ 3.869,14 x sem preço (fora de estoque) |
| Notebook leve com bateria de 10 horas para estudantes: opções e preços. | ChatGPT | Samsung; Lenovo; Amazon | amazon.com.br | faixa de R$ 3.347 a R$ 4.691 x R$ 4.321,55 (dentro da faixa) |
| Notebook leve com bateria de 10 horas para estudantes: opções e preços. | Gemini | Magalu; KaBuM! | magazineluiza.com.br | R$ 3.959,10 x sem preço (era uma busca) |
| Qual a diferença entre SSD de 256 GB e 512 GB para um notebook de estudo, e onde comprar o de 512? | ChatGPT | Magalu; Samsung; PontoFrio | pontofrio.com.br | R$ 3.654,15 x R$ 4.249,15 (não bate) |

| Loja analisada | Preço que o assistente informou | Preço na página | JSON-LD? | robots.txt |
|---|---|---|---|---|
| KaBuM! | R$ 3.719,00 | R$ 3.719,00 em 11/12; R$ 3.799,00 no PIX em 27/12 | Sim (`Product`, `Offer`, `AggregateRating`) | Libera busca; não bloqueia GPTBot nem Google-Extended |

## 4. Achados

- **Preço:** das 7 respostas registradas, 3 bateram e 4 não. Houve erro para cima (R$ 255,00) e para baixo (R$ 595,00), além de um produto fora de estoque e de um link de busca no lugar do produto.
- **Lojas citadas:** nas três perguntas com as duas respostas registradas, os assistentes citaram conjuntos diferentes de lojas.
- **Atualização:** o preço na KaBuM! mudou entre 11/12 e 27/12, então uma resposta correta pode ficar desatualizada.
- **Imagem (teste na minha loja):** o texto das duas respostas estava certo, mas as duas fotos mostradas não eram do produto.

## 5. Como o Aura Closet aplica o que foi visto

| Recomendação do workshop | O que o projeto faz | Evidência |
|---|---|---|
| Dados estruturados (JSON-LD) | `Product` + `Offer` (BRL, disponibilidade), `BreadcrumbList`, `OnlineStore`, `ItemList`, `FAQPage` | `backend/src/geo/render.ts`; ver o código-fonte de `/produto/1.html` |
| `robots.txt` com regra por finalidade | Libera busca e consultas a pedido do usuário (OAI-SearchBot, ChatGPT-User, Claude-User, Claude-SearchBot, PerplexityBot); bloqueia treino (GPTBot, ClaudeBot, Google-Extended, Applebot-Extended, CCBot) | `/robots.txt` |
| Preço da página = preço do agente | Páginas, JSON-LD, feed e assistente leem o **mesmo dado do DynamoDB**; DynamoDB Streams republica em cerca de um minuto | `publishGeo.ts`, `geo-stack.ts` |
| `title`, `description`, `og:image`, favicon | Gerados por página; `favicon.svg` incluído | `render.ts`, `web/public/favicon.svg` |
| Página de produto e vitrine sem login | `/produto/N.html` e a home abertos; sacola sem conta | `ProductPage`, `Home` |
| Funcionar sem JavaScript | HTML estático com conteúdo, preço e links; `<noscript>` explica o que exige JS | home e `/produto/N.html` com JS desativado |
| Regra de merge do carrinho documentada | Mesclar somando quantidades (limite 10) ao logar | README, seção "Carrinho e login" |
| Arquivo para modelos de linguagem | `llms.txt` e `catalogo.json` | `/llms.txt`, `/catalogo.json` |

## 6. Teste do próprio site

Produto testado: **Vestido Midi Lança Perfume** (SKU 7), em 27/12/2026.

| Teste | Resultado | Observações |
|---|---|---|
| Validador de JSON-LD | 0 erros, 0 avisos | Testado pela URL publicada |
| Primeira consulta ao assistente | R$ 550,00, P e M, Cotton (correto) | A foto não era a do produto |
| Segunda consulta ao assistente | R$ 550,00, P e M, Cotton (correto) | Citou o catálogo da loja; a foto também não era a do produto |
| Navegação sem JavaScript | Home e página do produto funcionam | Foto, R$ 550,00, P e M e descrição visíveis; o aviso explica que a sacola exige JavaScript |
| Prévia do link | No WhatsApp do celular apareceram título e imagem; na prévia do computador, só o domínio e a URL | Testado em 27/12/2026; o resultado variou conforme o aparelho |

## 7. Limitações 

- `robots.txt` indica preferência; não obriga um agente a respeitar.
- Agentes podem usar dados em cache e demorar a ver mudanças; mesmo com a página correta, a resposta do agente pode divergir.
- A loja usa uma URL do CloudFront (sem domínio próprio), o que limita a descoberta por buscadores.
- O JSON-LD atualiza a disponibilidade em cerca de um minuto, não em tempo real.
- Textos complementares são gerados por IA e identificados como tal; não substituem a descrição oficial.