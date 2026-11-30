import type { SQSBatchItemFailure, SQSBatchResponse, SQSEvent } from 'aws-lambda';
import { PublishCommand } from '@aws-sdk/client-sns';
import { sns } from '../lib/clients';
import { env } from '../lib/env';
import type { OrderCreatedDetail } from '../lib/types';

const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;

// Consumidor ASSÍNCRONO: avisa a loja por e-mail (SNS) que chegou um pedido.
export const handler = async (event: SQSEvent): Promise<SQSBatchResponse> => {
  const batchItemFailures: SQSBatchItemFailure[] = [];
  for (const record of event.Records) {
    try {
      const { detail } = JSON.parse(record.body) as { detail: OrderCreatedDetail };
      const linhas = detail.itens.map(
        (i) => `- ${i.quantidade}x ${i.nome} (tam. ${i.tamanho}) - ${brl(i.precoUnitario * i.quantidade)}`,
      );
      const mensagem = [
        `Novo pedido na Aura Closet: ${detail.orderId}`,
        `Cliente: ${detail.cliente.nome}${detail.cliente.telefone ? ` (${detail.cliente.telefone})` : ''}`,
        '',
        ...linhas,
        '',
        `Total: ${brl(detail.total)}`,
      ].join('\n');

      await sns.send(
        new PublishCommand({
          TopicArn: env('TOPIC_ARN'),
          Subject: `Novo pedido Aura Closet #${detail.orderId.slice(0, 8)}`,
          Message: mensagem,
        }),
      );
    } catch (err) {
      console.error('Falha ao notificar', record.messageId, err);
      batchItemFailures.push({ itemIdentifier: record.messageId });
    }
  }
  return { batchItemFailures };
};
