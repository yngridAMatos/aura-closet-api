import * as path from 'node:path';
import { Duration, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import * as apigwv2 from 'aws-cdk-lib/aws-apigatewayv2';
import { HttpLambdaIntegration } from 'aws-cdk-lib/aws-apigatewayv2-integrations';
import type * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import * as events from 'aws-cdk-lib/aws-events';
import * as targets from 'aws-cdk-lib/aws-events-targets';
import * as lambda from 'aws-cdk-lib/aws-lambda';
import { SqsEventSource } from 'aws-cdk-lib/aws-lambda-event-sources';
import * as nodejs from 'aws-cdk-lib/aws-lambda-nodejs';
import * as logs from 'aws-cdk-lib/aws-logs';
import * as sns from 'aws-cdk-lib/aws-sns';
import * as subs from 'aws-cdk-lib/aws-sns-subscriptions';
import * as sqs from 'aws-cdk-lib/aws-sqs';
import type { Construct } from 'constructs';
import { bedrockInvokePolicy } from './bedrock-policy';
import type { AiSettings } from './config';
import * as cloudwatch from 'aws-cdk-lib/aws-cloudwatch';
import * as cwActions from 'aws-cdk-lib/aws-cloudwatch-actions';


export interface ApiStackProps extends StackProps {
  productsTable: dynamodb.ITable;
  ordersTable: dynamodb.ITable;
  searchIndexTable: dynamodb.ITable;
  ai: AiSettings;
  notificationEmail?: string;
}

export class ApiStack extends Stack {
  public readonly httpApi: apigwv2.HttpApi;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);
    const { productsTable, ordersTable, searchIndexTable, ai } = props;
    const handlersDir = path.join(__dirname, '../../backend/src/handlers');

    // ---------- Mensageria (assíncrono) ----------
    const bus = new events.EventBus(this, 'OrdersBus', { eventBusName: 'aura-orders' });

    const topic = new sns.Topic(this, 'NewOrderTopic', { displayName: 'Aura Closet - novos pedidos' });
    if (props.notificationEmail) {
      topic.addSubscription(new subs.EmailSubscription(props.notificationEmail));
    }

    const makeQueue = (name: string) => {
      const dlq = new sqs.Queue(this, `${name}Dlq`, {
        retentionPeriod: Duration.days(14),
        enforceSSL: true,
      });
      const queue = new sqs.Queue(this, name, {
        visibilityTimeout: Duration.seconds(90),
        enforceSSL: true,
        deadLetterQueue: { queue: dlq, maxReceiveCount: 3 }, // 3 falhas -> vai para a DLQ
      });

      const dlqAlarm = new cloudwatch.Alarm(this, `${name}DlqAlarm`, {
        alarmDescription: `Mensagens na DLQ de ${name} (Aura Closet)`,
        metric: dlq.metricApproximateNumberOfMessagesVisible({
          period: Duration.minutes(1),
          statistic: 'Maximum',
        }),
        threshold: 0,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
        evaluationPeriods: 1,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      });
      dlqAlarm.addAlarmAction(new cwActions.SnsAction(topic));

      return { queue, dlq };
    };

    const { queue: stockQueue } = makeQueue('StockQueue');
    const { queue: notifyQueue } = makeQueue('NotifyQueue');


    // Pedido criado -> fila de estoque.
    const createdRule = new events.Rule(this, 'OrderCreatedRule', {
      eventBus: bus,
      eventPattern: { source: ['aura.orders'], detailType: ['OrderCreated'] },
    });
    createdRule.addTarget(new targets.SqsQueue(stockQueue));

    // Resultado do estoque (confirmado ou rejeitado) -> fila de notificação.
    const outcomeRule = new events.Rule(this, 'OrderOutcomeRule', {
      eventBus: bus,
      eventPattern: { source: ['aura.orders'], detailType: ['OrderConfirmed', 'OrderRejected'] },
    });
    outcomeRule.addTarget(new targets.SqsQueue(notifyQueue));

    // ---------- Lambdas ----------
    const makeFn = (name: string, file: string, environment: Record<string, string>, timeoutSec = 10) =>
      new nodejs.NodejsFunction(this, name, {
        entry: path.join(handlersDir, file),
         projectRoot: path.join(__dirname, '../../backend'),
        depsLockFilePath: path.join(__dirname, '../../backend/package-lock.json'),
        handler: 'handler',
        runtime: lambda.Runtime.NODEJS_22_X,
        architecture: lambda.Architecture.ARM_64,
        memorySize: 256,
        timeout: Duration.seconds(timeoutSec),
        environment,
        bundling: { minify: true, target: 'node22' },
        logGroup: new logs.LogGroup(this, `${name}Logs`, {
          retention: logs.RetentionDays.ONE_WEEK,
          removalPolicy: RemovalPolicy.DESTROY,
        }),
      });

    const tables = { PRODUCTS_TABLE: productsTable.tableName, ORDERS_TABLE: ordersTable.tableName };

    const listProducts = makeFn('ListProductsFn', 'listProducts.ts', tables);
    productsTable.grantReadData(listProducts);

    const createOrder = makeFn('CreateOrderFn', 'createOrder.ts', { ...tables, EVENT_BUS_NAME: bus.eventBusName });
    productsTable.grantReadData(createOrder);
    ordersTable.grantReadWriteData(createOrder);
    bus.grantPutEventsTo(createOrder);

    const getOrder = makeFn('GetOrderFn', 'getOrder.ts', tables);
    ordersTable.grantReadData(getOrder);

    const reserveStock = makeFn('ReserveStockFn', 'reserveStock.ts', { ...tables, EVENT_BUS_NAME: bus.eventBusName }, 15);
    productsTable.grantReadWriteData(reserveStock);
    ordersTable.grantReadWriteData(reserveStock);
    bus.grantPutEventsTo(reserveStock);
    reserveStock.addEventSource(new SqsEventSource(stockQueue, { batchSize: 5, reportBatchItemFailures: true }));

    const notify = makeFn('NotifyFn', 'notify.ts', { TOPIC_ARN: topic.topicArn });
    topic.grantPublish(notify);
    notify.addEventSource(new SqsEventSource(notifyQueue, { batchSize: 5, reportBatchItemFailures: true }));

    // ---------- IA: busca semântica e assistente RAG (Desafio 2) ----------
    const aiEnv = {
      PRODUCTS_TABLE: productsTable.tableName,
      SEARCH_INDEX_TABLE: searchIndexTable.tableName,
      TEXT_MODEL_ID: ai.textModelId,
      EMBED_MODEL_ID: ai.embedModelId,
      EMBED_DIMENSIONS: String(ai.embedDimensions),
    };

    // Busca: só precisa do modelo de embeddings (e a leitura do índice e dos produtos).
    const searchFn = makeFn('SearchFn', 'searchProducts.ts', { ...aiEnv, SEARCH_MIN_SCORE: '0.2' }, 20);
    productsTable.grantReadData(searchFn);
    searchIndexTable.grantReadData(searchFn);
    searchFn.addToRolePolicy(bedrockInvokePolicy(this, [ai.embedModelId]));

    // Assistente: embeddings para recuperar + modelo de texto para responder.
    const assistantFn = makeFn('AssistantFn', 'assistant.ts', { ...aiEnv, ASSISTANT_MIN_SCORE: '0.2', ASSISTANT_DAILY_LIMIT: '300' }, 28);
    productsTable.grantReadData(assistantFn);
    // leitura do índice + escrita do contador da cota diária (trava de custo do modelo de texto)
    searchIndexTable.grantReadWriteData(assistantFn);
    assistantFn.addToRolePolicy(bedrockInvokePolicy(this, [ai.embedModelId, ai.textModelId]));

    // ---------- API HTTP (síncrono) ----------
    this.httpApi = new apigwv2.HttpApi(this, 'HttpApi', {
      apiName: 'aura-closet-api',
      createDefaultStage: false,
    });
    // Limite de requisições: protege o orçamento e o estoque contra abuso.
    const stage = new apigwv2.HttpStage(this, 'DefaultStage', {
      httpApi: this.httpApi,
      autoDeploy: true,
      throttle: { rateLimit: 20, burstLimit: 40 },
    });

    // As rotas já incluem o prefixo /api, então o CloudFront repassa o caminho sem reescrever.
    this.httpApi.addRoutes({
      path: '/api/products',
      methods: [apigwv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration('ProductsIntegration', listProducts),
    });
    this.httpApi.addRoutes({
      path: '/api/orders',
      methods: [apigwv2.HttpMethod.POST],
      integration: new HttpLambdaIntegration('CreateOrderIntegration', createOrder),
    });
    this.httpApi.addRoutes({
      path: '/api/orders/{orderId}',
      methods: [apigwv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration('GetOrderIntegration', getOrder),
    });
    const searchRoutes = this.httpApi.addRoutes({
      path: '/api/search',
      methods: [apigwv2.HttpMethod.GET],
      integration: new HttpLambdaIntegration('SearchIntegration', searchFn),
    });
    const assistantRoutes = this.httpApi.addRoutes({
      path: '/api/assistant',
      methods: [apigwv2.HttpMethod.POST],
      integration: new HttpLambdaIntegration('AssistantIntegration', assistantFn),
    });

        // Limites mais baixos nas rotas que chamam o Bedrock (protegem o orçamento de IA).
    const cfnStage = stage.node.defaultChild as apigwv2.CfnStage;
    cfnStage.routeSettings = {
      'GET /api/search': { ThrottlingRateLimit: 5, ThrottlingBurstLimit: 10 },
      'POST /api/assistant': { ThrottlingRateLimit: 5, ThrottlingBurstLimit: 10 },
    };
    stage.node.addDependency(...searchRoutes, ...assistantRoutes);
  }
}
