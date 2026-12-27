import { CfnOutput, RemovalPolicy, Stack, type StackProps } from 'aws-cdk-lib';
import * as dynamodb from 'aws-cdk-lib/aws-dynamodb';
import type { Construct } from 'constructs';

export class DataStack extends Stack {
  public readonly productsTable: dynamodb.Table;
  public readonly ordersTable: dynamodb.Table;
  public readonly searchIndexTable: dynamodb.Table;

  constructor(scope: Construct, id: string, props?: StackProps) {
    super(scope, id, props);

    // On-demand: paga só pelo que usa, ideal para o voucher de US$ 20.
    this.productsTable = new dynamodb.Table(this, 'ProductsTable', {
      partitionKey: { name: 'id', type: dynamodb.AttributeType.NUMBER },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.DESTROY, // projeto de bootcamp: `cdk destroy` limpa tudo
      // GEO: qualquer mudança de preço, estoque ou texto dispara a republicação das páginas estáticas.
      stream: dynamodb.StreamViewType.NEW_IMAGE,
    });

    this.ordersTable = new dynamodb.Table(this, 'OrdersTable', {
      partitionKey: { name: 'orderId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    // Índice vetorial (Desafio 2): um documento por produto e por texto da base de conhecimento.
    // Guarda o texto consolidado e o embedding em binário. Com poucas dezenas de documentos,
    // um Scan + similaridade de cosseno na Lambda é mais barato e simples que OpenSearch ou Aurora.
    this.searchIndexTable = new dynamodb.Table(this, 'SearchIndexTable', {
      partitionKey: { name: 'docId', type: dynamodb.AttributeType.STRING },
      billingMode: dynamodb.BillingMode.PAY_PER_REQUEST,
      removalPolicy: RemovalPolicy.DESTROY,
    });

    new CfnOutput(this, 'ProductsTableName', { value: this.productsTable.tableName });
    new CfnOutput(this, 'OrdersTableName', { value: this.ordersTable.tableName });
    new CfnOutput(this, 'SearchIndexTableName', { value: this.searchIndexTable.tableName });
  }
}
