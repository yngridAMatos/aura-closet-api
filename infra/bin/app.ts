#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { ApiStack } from '../lib/api-stack';
import { readAiSettings } from '../lib/config';
import { DataStack } from '../lib/data-stack';
import { FinOpsStack } from '../lib/finops-stack';
import { GeoStack } from '../lib/geo-stack';
import { SeedStack } from '../lib/seed-stack';
import { WebStack } from '../lib/web-stack';

const app = new cdk.App();

// us-east-1 é a região mais barata; o CloudFront entrega o site com baixa latência de qualquer forma.
const env = { account: process.env.CDK_DEFAULT_ACCOUNT, region: 'us-east-1' };

// E-mail que recebe o aviso de novos pedidos:  cdk deploy -c notificationEmail=voce@email.com
const notificationEmail = app.node.tryGetContext('notificationEmail') as string | undefined;

// Modelos do Amazon Bedrock (padrão: Nova Lite + Titan Text Embeddings V2).
const ai = readAiSettings(app);

const data = new DataStack(app, 'AuraClosetData', { env });
const api = new ApiStack(app, 'AuraClosetApi', {
  env,
  productsTable: data.productsTable,
  ordersTable: data.ordersTable,
  searchIndexTable: data.searchIndexTable,
  ai,
  notificationEmail,
});
const web = new WebStack(app, 'AuraClosetWeb', { env, apiId: api.httpApi.apiId });

// Carga automática do catálogo enriquecido e da base de conhecimento (-c seedStrict=true / -c reseed=true).
new SeedStack(app, 'AuraClosetSeed', {
  env,
  productsTable: data.productsTable,
  searchIndexTable: data.searchIndexTable,
  ai,
  strict: app.node.tryGetContext('seedStrict') === 'true',
  force: app.node.tryGetContext('reseed') === 'true',
});

// GEO: páginas estáticas com dados estruturados, robots.txt, sitemap.xml, llms.txt e feed do catálogo.
new GeoStack(app, 'AuraClosetGeo', {
  env,
  productsTable: data.productsTable,
  siteBucket: web.siteBucket,
  siteUrl: web.siteUrl,
});

// FinOps (opcional): AWS Budget com alertas por e-mail.  cdk deploy -c budgetEmail=voce@email.com [-c budgetUsd=15]
const budgetEmail = app.node.tryGetContext('budgetEmail') as string | undefined;
if (budgetEmail) {
  new FinOpsStack(app, 'AuraClosetFinOps', {
    env,
    email: budgetEmail,
    limitUsd: Number(app.node.tryGetContext('budgetUsd') ?? 15),
  });
}
