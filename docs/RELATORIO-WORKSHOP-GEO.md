# Relatório do workshop de GEO

> **Rascunho com a parte técnica já preenchida.** As seções marcadas com **[PREENCHER]** dependem do experimento do workshop
> (feito por você, depois de assistir à gravação). Apague este aviso ao finalizar.

## 1. Objetivo

Entender como agentes de IA encontram e descrevem lojas virtuais (GEO, *Generative Engine Optimization*) e aplicar o aprendizado ao
catálogo do Aura Closet.

## 2. Metodologia do experimento **[PREENCHER]**

Pelo resumo da sessão, cada squad:

1. fez perguntas de compra (por exemplo, "tênis de corrida") a **dois agentes de IA** diferentes (combinações de ChatGPT, Claude e Gemini);
2. registrou as **lojas citadas**, as **URLs de referência** e a **variação de ordem** entre os agentes;
3. comparou o **preço informado pelo agente** com o **preço real na página** de uma loja escolhida;
4. verificou se a loja tem **JSON-LD** e como está o **robots.txt**.

Descreva aqui: perguntas usadas, agentes, data do teste e a loja escolhida.

## 3. Tabela de auditoria **[PREENCHER]**

| Pergunta | Agente | Lojas citadas | URLs de referência | Ordem (varia entre agentes?) |
|---|---|---|---|---|
|  |  |  |  |  |

| Loja analisada | Preço que o agente informou | Preço na página | Diferença | JSON-LD? | robots.txt |
|---|---|---|---|---|---|
|  |  |  |  |  |  |

## 4. Achados **[PREENCHER]**

O resumo da sessão cita estes pontos (confirme com a gravação e com os dados do seu experimento):

- **Divergência de preço:** um caso relatado na sessão mostrou um agente informando R$ 199,99 enquanto a página exibia R$ 229,99, com erros
  para cima e para baixo.
- **Alucinação e desatualização:** agentes apontando produtos inexistentes ou dados estruturados diferentes do que a página mostra.
- **Compartilhamento de links:** `title`, `description` e `og:image` definem se a prévia mostra título, descrição e imagem ou só a URL.
- **Vitrine e indexação:** home presa atrás de login, ou reduzida a uma busca genérica, atrapalha a descoberta; liberar a navegação e a
  adição ao carrinho antes do login foi apontado como boa prática.
- **Resiliência:** páginas que dependem inteiramente de JavaScript (por exemplo, um HTML mínimo com um `index.js` grande e sem página de
  produto) falham ao serem navegadas com JavaScript desativado.

Acrescente aqui suas próprias observações do experimento.

## 5. Como o Aura Closet aplica o que foi visto

| Recomendação do workshop | O que o projeto faz | Evidência |
|---|---|---|
| Dados estruturados (JSON-LD) | `Product` + `Offer` (BRL, disponibilidade), `BreadcrumbList`, `OnlineStore`, `ItemList`, `FAQPage` | `backend/src/geo/render.ts`; ver o código-fonte de `/produto/1.html` |
| `robots.txt` aberto a agentes de IA | Libera GPTBot, ClaudeBot, PerplexityBot, Google-Extended e outros; bloqueia só `/api/` | `/robots.txt` |
| Preço da página = preço do agente | Páginas, JSON-LD, feed e assistente leem o **mesmo dado do DynamoDB**; DynamoDB Streams republica em cerca de um minuto | `publishGeo.ts`, `geo-stack.ts` |
| `title`, `description`, `og:image`, favicon | Gerados por página; `favicon.svg` incluído | `render.ts`, `web/public/favicon.svg` |
| Página de produto e vitrine sem login | `/produto/N.html` e a home abertos; sacola sem conta | `ProductPage`, `Home` |
| Funcionar sem JavaScript | HTML estático com conteúdo, preço e links; `<noscript>` explica o que exige JS | home e `/produto/N.html` com JS desativado |
| Regra de merge do carrinho documentada | Mesclar somando quantidades (limite 10) ao logar | README, seção "Carrinho e login" |
| Arquivo para modelos de linguagem | `llms.txt` e `catalogo.json` | `/llms.txt`, `/catalogo.json` |

## 6. Teste do próprio site **[PREENCHER]**

Repita com o Aura Closet o experimento do workshop e registre o resultado:

1. Valide o JSON-LD de `/produto/1.html` em https://validator.schema.org (anexe um print).
2. Peça a um ou dois agentes de IA com acesso à web para ler `https://de0h5ke42myp9.cloudfront.net/llms.txt` ou uma página de produto
   e descrever o produto e o preço. Compare com a página.
3. Desative o JavaScript e abra a home e uma página de produto.
4. Cole o link de um produto no WhatsApp ou LinkedIn e veja a prévia (título, descrição e imagem).

| Teste | Resultado | Observações |
|---|---|---|
| Validador de JSON-LD |  |  |
| Agente 1: preço informado x página |  |  |
| Agente 2: preço informado x página |  |  |
| Navegação sem JavaScript |  |  |
| Prévia do link |  |  |

## 7. Limitações **[REVISAR]**

- `robots.txt` indica preferência; não obriga um agente a respeitar.
- Agentes podem usar dados em cache e demorar a ver mudanças; mesmo com a página correta, a resposta do agente pode divergir.
- A loja usa uma URL do CloudFront (sem domínio próprio), o que limita a descoberta por buscadores.
- O JSON-LD atualiza a disponibilidade em cerca de um minuto, não em tempo real.
- Textos complementares são gerados por IA e identificados como tal; não substituem a descrição oficial.
