// Carrega o catálogo (web/public/products.json) na tabela de produtos do DynamoDB.
// Uso básico (dentro de backend/):     PRODUCTS_TABLE=<nome-da-tabela> npm run seed
// Uso com IA (enriquecimento Bedrock): PRODUCTS_TABLE=<nome-da-tabela> SEED_WITH_BEDROCK=true npm run seed
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, PutCommand } from '@aws-sdk/lib-dynamodb';
import { enriquecerProduto, gerarEmbedding } from '../src/lib/bedrock.js';

interface ProdutoJson {
  id: number;
  nome: string;
  categoria: string;
  tamanhos: string[];
  preco: number;
  imagem: string;
  descricao: string;
}

const tabela = process.env.PRODUCTS_TABLE;
if (!tabela) {
  console.error('Defina PRODUCTS_TABLE (veja o output ProductsTableName do deploy).');
  process.exit(1);
}

const estoqueInicial = Number(process.env.SEED_STOCK ?? 5);
const comBedrock = process.env.SEED_WITH_BEDROCK === 'true';

const client = DynamoDBDocumentClient.from(new DynamoDBClient({}), {
  marshallOptions: { removeUndefinedValues: true },
});

async function main() {
  const arquivo = path.resolve(process.cwd(), '../web/public/products.json');
  const produtos = JSON.parse(await readFile(arquivo, 'utf-8')) as ProdutoJson[];

  for (const p of produtos) {
    const { tamanhos, ...resto } = p;
    const nomeLimpo = p.nome.trim();

    let enriquecimento = undefined;
    let embedding: number[] | undefined = undefined;

    if (comBedrock) {
      enriquecimento = await enriquecerProduto({
        id: p.id,
        nome: nomeLimpo,
        categoria: p.categoria,
        preco: p.preco,
        descricao: p.descricao,
      });
      embedding = await gerarEmbedding(enriquecimento.textoBusca);
    }

    const item = {
      ...resto,
      nome: nomeLimpo,
      estoque: Object.fromEntries(
        tamanhos.map((t) => [t.trim().toUpperCase(), estoqueInicial])
      ),
      enriquecimento,
      embedding,
      atualizadoEm: new Date().toISOString(),
    };

    await client.send(new PutCommand({ TableName: tabela, Item: item }));
    console.log(`ok: ${item.id} - ${item.nome} (IA=${comBedrock})`);
  }

  console.log(`${produtos.length} produtos carregados em ${tabela}.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
