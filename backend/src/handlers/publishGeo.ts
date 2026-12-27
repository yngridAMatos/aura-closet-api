import type { CloudFormationCustomResourceEvent } from 'aws-lambda';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, ScanCommand } from '@aws-sdk/lib-dynamodb';
import {
  productKey,
  renderCatalogFeed,
  renderHomePage,
  renderLlmsTxt,
  renderProductPage,
  renderRobots,
  renderSitemap,
  type GeoContext,
} from '../geo/render';
import { env } from '../lib/env';
import type { ProductRecord } from '../lib/types';

const ddb = DynamoDBDocumentClient.from(new DynamoDBClient({}), { marshallOptions: { removeUndefinedValues: true } });
const s3 = new S3Client({});
const PHYSICAL_ID = 'aura-geo-publisher';

async function lerProdutos(): Promise<ProductRecord[]> {
  const produtos: ProductRecord[] = [];
  let lastKey: Record<string, unknown> | undefined;
  do {
    const res = await ddb.send(new ScanCommand({ TableName: env('PRODUCTS_TABLE'), ExclusiveStartKey: lastKey }));
    produtos.push(...((res.Items ?? []) as ProductRecord[]));
    lastKey = res.LastEvaluatedKey;
  } while (lastKey);
  return produtos.sort((a, b) => a.id - b.id);
}

async function lerShell(bucket: string): Promise<string> {
  try {
    const res = await s3.send(new GetObjectCommand({ Bucket: bucket, Key: 'app-shell.html' }));
    return (await res.Body?.transformToString('utf-8')) ?? '';
  } catch (err) {
    throw new Error(`Não consegui ler app-shell.html no bucket (rode "npm run build" em web e faça o deploy do site): ${(err as Error).message}`);
  }
}

// no-cache: o CloudFront (política com TTL mínimo de 1 s) busca a versão nova na origem quase de imediato,
// então uma mudança de preço ou de estoque aparece no site e nos dados estruturados em segundos, sem invalidação.
const publicar = (bucket: string, key: string, body: string, contentType: string) =>
  s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: contentType,
      CacheControl: 'no-cache',
    }),
  );

export async function publishAll(): Promise<{ paginas: number }> {
  const bucket = env('SITE_BUCKET');
  const siteUrl = env('SITE_URL').replace(/\/+$/, '');
  const produtos = await lerProdutos();
  const generatedAt = new Date().toISOString();
  const ctx: GeoContext = { siteUrl, shellHtml: await lerShell(bucket), generatedAt };

  const html = 'text/html; charset=utf-8';
  const texto = 'text/plain; charset=utf-8';

  await publicar(bucket, 'index.html', renderHomePage(ctx, produtos), html);
  for (const p of produtos) await publicar(bucket, productKey(p.id), renderProductPage(ctx, p), html);
  await publicar(bucket, 'robots.txt', renderRobots(siteUrl), texto);
  await publicar(bucket, 'sitemap.xml', renderSitemap(siteUrl, produtos, generatedAt), 'application/xml; charset=utf-8');
  await publicar(bucket, 'llms.txt', renderLlmsTxt(siteUrl, produtos), texto);
  await publicar(bucket, 'catalogo.json', JSON.stringify(renderCatalogFeed(siteUrl, produtos, generatedAt), null, 2), 'application/json; charset=utf-8');

  const paginas = 1 + produtos.length;
  console.log(`GEO publicado: ${paginas} páginas, robots.txt, sitemap.xml, llms.txt e catalogo.json`);
  return { paginas };
}

// Dois gatilhos para a mesma função:
//  1) Custom Resource do CDK (a cada deploy em que o front ou os modelos de página mudaram);
//  2) DynamoDB Streams (qualquer mudança de preço, estoque ou texto de produto republica as páginas).
export const handler = async (event: unknown) => {
  const cfn = typeof event === 'object' && event !== null && 'RequestType' in event ? (event as CloudFormationCustomResourceEvent) : null;
  if (cfn?.RequestType === 'Delete') return { PhysicalResourceId: PHYSICAL_ID };

  const { paginas } = await publishAll();
  return cfn ? { PhysicalResourceId: PHYSICAL_ID, Data: { Paginas: String(paginas) } } : undefined;
};
