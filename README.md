# Aura Closet - loja headless serverless na AWS

Vitrine de moda feminina (vestidos e conjuntos) publicada na AWS com back-end **serverless**, comunicação **orientada a eventos** e infraestrutura como código em **AWS CDK**.
Projeto do Desafio 1 do Bootcamp (Commerce serverless na AWS).

- **URL pública da loja:** `https://de0h5ke42myp9.cloudfront.net` 
- **Repositório:** https://github.com/yngridAMatos/aura-closet-api
- **Diagrama de arquitetura:** [`docs/arquitetura.svg`](docs/arquitetura.svg) (e o diagrama Mermaid abaixo)

## Arquitetura

```mermaid
flowchart TB
  U[Navegador] --> CF[CloudFront<br/>URL pública + cache]

  subgraph SYNC[Fluxo síncrono - o cliente espera a resposta]
    CF -->|"/ e /como-fiz (estático)"| S3[(S3 privado<br/>front React)]
    CF -->|"/api/*"| APIGW[API Gateway<br/>HTTP API]
    APIGW -->|GET /api/products| LC[Lambda catálogo]
    APIGW -->|POST e GET /api/orders| LP[Lambda pedidos]
    LC --> DDB[(DynamoDB<br/>Produtos e Pedidos)]
    LP --> DDB
  end

  subgraph ASYNC[Fluxo assíncrono - processado em segundo plano]
    LP -. OrderCreated .-> EB[EventBridge<br/>aura-orders]
    EB -.->|OrderCreated| QE[SQS estoque<br/>+ DLQ]
    EB -.->|OrderConfirmed ou OrderRejected| QN[SQS notificação<br/>+ DLQ]
    QE -.-> LE[Lambda estoque]
    QN -.-> LN[Lambda notificação]
    LE -.->|atualiza status| DDB
    LE -.->|resultado| EB
    LN -.-> SNS[SNS e-mail]
  end
```

![Diagrama da arquitetura](docs/arquitetura.svg)

### O que é síncrono e o que é assíncrono

| Operação | Tipo | Por quê |
|---|---|---|
| Carregar o catálogo (`GET /api/products`) | Síncrono | O cliente precisa da lista para ver a página. |
| Criar o pedido (`POST /api/orders`) | Síncrono até gravar | Valida, calcula o total com os preços do banco e responde `201` com o `orderId`. |
| Consultar o pedido (`GET /api/orders/{id}`) | Síncrono | Leitura simples do status. |
| Reservar estoque e confirmar o pedido | **Assíncrono** | Não precisa travar a resposta ao cliente; roda em fila, com retentativa e DLQ. |
| Avisar a loja do resultado do pedido | **Assíncrono** | Falha de e-mail não pode derrubar um pedido. |

### Fluxo de um pedido

1. O front envia `POST /api/orders` (nome, telefone opcional, itens). O preço **nunca** vem do navegador.
2. A Lambda de pedidos grava o pedido como `PENDING` no DynamoDB e publica o evento `OrderCreated` no EventBridge.
3. Uma regra do EventBridge entrega OrderCreated na fila de estoque (com DLQ após 3 falhas).
4. A Lambda de estoque desconta o estoque **e** marca o pedido como `CONFIRMED` numa única transação do DynamoDB. Sem estoque, o pedido vira `REJECTED`.
5. Depois de decidir, a Lambda de estoque publica OrderConfirmed ou OrderRejected. Uma segunda regra leva esse resultado à fila de notificação, e a Lambda de notificação envia pelo SNS um e-mail que informa o resultado..
6. Enquanto isso, o front consulta `GET /api/orders/{id}` a cada 2 s. Ao confirmar, libera o botão para enviar o pedido pelo WhatsApp.

A Lambda de estoque é **idempotente**: o SQS entrega "pelo menos uma vez", então a mesma mensagem pode chegar duas vezes. A condição `status = PENDING` na transação garante que o estoque não seja descontado em dobro.

### Camada de cache

O CloudFront guarda a resposta de `GET /api/products` por 60 s (máximo 300 s). Escolhi o cache do CloudFront por ser a opção sem custo fixo e sem VPC. ElastiCache, DAX e o cache do API Gateway cobram por hora.
Os demais caminhos `/api/*` não usam cache.

### Segurança e custo

- Bucket S3 privado, acessível só pelo CloudFront (Origin Access Control). HTTPS obrigatório.
- API Gateway com limite de requisições (20/s, rajada de 40) e validação do payload nas Lambdas.
- IAM com privilégio mínimo (cada Lambda recebe só as permissões de que precisa, geradas pelo CDK).
- Tudo é pago por uso. Não há NAT Gateway, banco relacional nem cache dedicado.

## Estrutura do repositório

```
web/       front-end React + TypeScript + Tailwind (Vite)
backend/   Lambdas em TypeScript (handlers) e script de seed do catálogo
infra/     AWS CDK: DataStack (DynamoDB), ApiStack (API, Lambdas, eventos), WebStack (S3 + CloudFront)
docs/      diagrama de arquitetura
```

## Como implantar

Pré-requisitos: Node.js 20+ e credenciais AWS configuradas (`aws configure`).

```bash
# 1. Dependências
(cd backend && npm install)
(cd web && npm install)
(cd infra && npm install)

# 2. Preparar a conta (uma única vez)
cd infra
npx cdk bootstrap aws://SEU_ID_DA_CONTA/us-east-1

# 3. Build do front e deploy de tudo (informe o e-mail que recebe os avisos de pedido)
npm run deploy -- -c notificationEmail=voce@email.com

# 4. Carregar o catálogo (use o valor de AuraClosetData.ProductsTableName impresso no deploy)

##O site abre sem produtos até o catálogo ser carregado no DynamoDB.

##Primeiro descubra o nome da tabela de produtos (a que tem `ProductsTable` no nome):

aws dynamodb list-tables --region us-east-1


##Depois, dentro da pasta `backend`:
# Mac, Linux ou Git Bash
PRODUCTS_TABLE=NOME_DA_TABELA AWS_REGION=us-east-1 npm run seed

# PowerShell
$env:PRODUCTS_TABLE="NOME_DA_TABELA"; $env:AWS_REGION="us-east-1"; npm run seed
```

No fim do deploy, o terminal mostra `AuraClosetWeb.SiteUrl`: essa é a URL pública da loja.
O SNS envia um e-mail de confirmação de inscrição para o endereço informado: clique no link para passar a receber os avisos.

Para remover tudo e parar qualquer cobrança: `cd infra && npm run destroy`.

## Executar o front localmente

```bash
# Mac, Linux ou Git Bash
cd web
API_PROXY_TARGET=https://SUA-URL.cloudfront.net npm run dev
```

```powershell
# PowerShell
cd web
$env:API_PROXY_TARGET="https://SUA-URL.cloudfront.net"; npm run dev
```

O `/api` é redirecionado para o ambiente publicado.

## Decisões e próximas evoluções

- **Sem Cognito na primeira versão:** a loja funciona sem login. Evolução natural: "meus pedidos" e um painel administrativo de estoque protegidos por Cognito (authorizer JWT no API Gateway).
- **Publicação do evento:** hoje é um `PutEvents` logo após gravar o pedido. Uma evolução é o padrão outbox com DynamoDB Streams + EventBridge Pipes, que elimina a janela entre gravar e publicar.
- **Pagamento:** não há. A venda é fechada pelo WhatsApp depois da confirmação do estoque.
