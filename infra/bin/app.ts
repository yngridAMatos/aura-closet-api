#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib';
import { ApiStack } from '../lib/api-stack';
import { readAiSettings } from '../lib/config';
import { DataStack } from '../lib/data-stack';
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
  notificationEmail,
});
new WebStack(app, 'AuraClosetWeb', { env, apiId: api.httpApi.apiId });

// Carga automática do catálogo enriquecido (-c seedStrict=true / -c reseed=true).
new SeedStack(app, 'AuraClosetSeed', {
  env,
  productsTable: data.productsTable,
  searchIndexTable: data.searchIndexTable,
  ai,
  strict: app.node.tryGetContext('seedStrict') === 'true',
  force: app.node.tryGetContext('reseed') === 'true',
});
