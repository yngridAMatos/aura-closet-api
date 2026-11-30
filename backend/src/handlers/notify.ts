import type { SQSBatchItemFailure, SQSBatchResponse, SQSEvent } from 'aws-lambda';
import { PublishCommand } from '@aws-sdk/client-sns';
import { sns } from '../lib/clients';
import { env } from '../lib/env';
import type { OrderCreatedDetail } from '../lib/types';

const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;

interface Envelope {
  'detail-type': 'OrderConfirmed' | 'OrderRejected';
  detail: OrderCreatedDetail & { motivo?: string };
}

// Consumidor ASSÍNCRONO: avisa a loja por e-mail (SNS) o RESULTADO de cada pedido.
export const handler = async (event: SQSEvent): Promise<SQSBatchResponse> => {
  const batchItemFailures: SQSBatchItemFailure[] = [];
  for (const record of event.Records) {
    try {
      const { 'detail-type': tipo, detail } = JSON.parse(record.body) as Envelope;
      const curto = detail.orderId.slice(0, 8);
      const confirmado = tipo === 'OrderConfirmed';

      const linhas = detail.itens.map(
        (i) => `- ${i.quantidade}x ${i.nome} (tam. ${i.tamanho}) - ${brl(i.precoUnitario * i.quantidade)}`,
      );
      const mensagem = [
        confirmado
          ? `PEDIDO CONFIRMADO: estoque reservado. Pedido ${detail.orderId}`
          : `PEDIDO REJEITADO: algum item ficou sem estoque (nada foi descontado). Pedido ${detail.orderId}`,
        `Cliente: ${detail.cliente.nome}${detail.cliente.telefone ? ` (${detail.cliente.telefone})` : ''}`,
        '',
        ...linhas,
        '',
        `Total: ${brl(detail.total)}`,
      ].join('\n');

      await sns.send(
        new PublishCommand({
          TopicArn: env('TOPIC_ARN'),
          Subject: confirmado
            ? `Pedido CONFIRMADO Aura Closet #${curto}`
            : `Pedido REJEITADO (sem estoque) Aura Closet #${curto}`,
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
