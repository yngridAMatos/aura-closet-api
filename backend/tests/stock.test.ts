import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDynamo } from './helpers/fakeDynamo';
import { sqsEvent } from './helpers/events';

// Estoque e notificação: transação condicional, idempotência e batchItemFailures por mensagem.

const PRODUCTS = 'P';
const ORDERS = 'O';
let db: FakeDynamo;
let eventBridge: { send: ReturnType<typeof vi.fn> };
let sns: { send: ReturnType<typeof vi.fn> };

// A primeira importação das bibliotecas da AWS é lenta: aquece antes dos testes para não estourar o tempo do primeiro.
beforeAll(async () => {
  await import('../src/handlers/reserveStock');
  await import('../src/handlers/notify');
}, 60_000);

async function carregar(nomeDoHandler: 'reserveStock' | 'notify') {
  vi.resetModules();
  // captura os objetos DESTE teste: uma importação atrasada nunca enxerga o banco de outro teste
  const bancoAtual = db;
  const barramentoAtual = eventBridge;
  const snsAtual = sns;
  vi.doMock('../src/lib/clients', () => ({ ddb: bancoAtual, eventBridge: barramentoAtual, sns: snsAtual }));
  const modulo = nomeDoHandler === 'reserveStock' ? await import('../src/handlers/reserveStock') : await import('../src/handlers/notify');
  return modulo.handler as (e: unknown) => Promise<{ batchItemFailures: { itemIdentifier: string }[] }>;
}

const detalhe = (orderId: string, quantidade: number) => ({
  orderId,
  cliente: { nome: 'Maria Souza' },
  itens: [{ id: 1, nome: 'Conjunto em Giz', tamanho: 'M', quantidade, precoUnitario: 260 }],
  total: 260 * quantidade,
});

const tiposPublicados = () => eventBridge.send.mock.calls.map((c) => c[0].input.Entries[0].DetailType);

beforeEach(() => {
  process.env.PRODUCTS_TABLE = PRODUCTS;
  process.env.ORDERS_TABLE = ORDERS;
  process.env.EVENT_BUS_NAME = 'aura-orders';
  process.env.TOPIC_ARN = 'arn:aws:sns:us-east-1:000000000000:novos-pedidos';
  db = new FakeDynamo([PRODUCTS, ORDERS]);
  db.put(PRODUCTS, 1, { id: 1, nome: 'Conjunto em Giz', categoria: 'conjuntos', preco: 260, imagem: 'a', descricao: 'd', estoque: { M: 5 } });
  for (const id of ['o1', 'o2']) db.put(ORDERS, id, { orderId: id, status: 'PENDING', total: 0, itens: [] });
  eventBridge = { send: vi.fn().mockResolvedValue({ FailedEntryCount: 0 }) };
  sns = { send: vi.fn().mockResolvedValue({}) };
});

describe('Lambda de estoque (reserveStock)', () => {
  it('desconta o estoque, confirma o pedido e publica OrderConfirmed', async () => {
    const handler = await carregar('reserveStock');
    const r = await handler(sqsEvent([{ messageId: 'm1', detailType: 'OrderCreated', detail: detalhe('o1', 2) }]));

    expect(r.batchItemFailures).toEqual([]);
    expect(db.get(PRODUCTS, 1)!.estoque.M).toBe(3);
    expect(db.get(ORDERS, 'o1')!.status).toBe('CONFIRMED');
    expect(tiposPublicados()).toEqual(['OrderConfirmed']);
  });

  it('rejeita sem descontar nada quando falta estoque (pedido de 10 unidades) e publica OrderRejected', async () => {
    const handler = await carregar('reserveStock');
    const r = await handler(sqsEvent([{ messageId: 'm1', detailType: 'OrderCreated', detail: detalhe('o1', 10) }]));

    expect(r.batchItemFailures).toEqual([]);
    expect(db.get(PRODUCTS, 1)!.estoque.M).toBe(5); // intacto
    expect(db.get(ORDERS, 'o1')!.status).toBe('REJECTED');
    expect(db.get(ORDERS, 'o1')!.motivo).toBe('ESTOQUE_INSUFICIENTE');
    expect(tiposPublicados()).toEqual(['OrderRejected']);
  });

  it('é idempotente: a mesma mensagem entregue duas vezes não desconta o estoque em dobro', async () => {
    const handler = await carregar('reserveStock');
    const mensagem = { messageId: 'm1', detailType: 'OrderCreated', detail: detalhe('o1', 2) };
    await handler(sqsEvent([mensagem]));
    const segunda = await handler(sqsEvent([mensagem]));

    expect(segunda.batchItemFailures).toEqual([]);
    expect(db.get(PRODUCTS, 1)!.estoque.M).toBe(3); // descontou só uma vez
    expect(db.get(ORDERS, 'o1')!.status).toBe('CONFIRMED');
  });

  it('um pedido que consome o último estoque faz o seguinte ser rejeitado', async () => {
    const handler = await carregar('reserveStock');
    await handler(sqsEvent([
      { messageId: 'm1', detailType: 'OrderCreated', detail: detalhe('o1', 5) },
      { messageId: 'm2', detailType: 'OrderCreated', detail: detalhe('o2', 1) },
    ]));
    expect(db.get(PRODUCTS, 1)!.estoque.M).toBe(0);
    expect(db.get(ORDERS, 'o1')!.status).toBe('CONFIRMED');
    expect(db.get(ORDERS, 'o2')!.status).toBe('REJECTED');
  });

  it('devolve batchItemFailures com o messageId quando há erro inesperado (a mensagem volta para a fila)', async () => {
    db.transactError = new Error('DynamoDB indisponível');
    const handler = await carregar('reserveStock');
    const r = await handler(sqsEvent([{ messageId: 'm1', detailType: 'OrderCreated', detail: detalhe('o1', 1) }]));

    expect(r.batchItemFailures).toEqual([{ itemIdentifier: 'm1' }]);
    expect(db.get(ORDERS, 'o1')!.status).toBe('PENDING'); // não foi rejeitado por engano
  });

  it('em um lote, só a mensagem que falhou volta para a fila', async () => {
    const handler = await carregar('reserveStock');
    const r = await handler({
      Records: [
        { messageId: 'ruim', body: 'isto não é JSON' },
        { messageId: 'bom', body: JSON.stringify({ detail: detalhe('o1', 1) }) },
      ],
    });
    expect(r.batchItemFailures).toEqual([{ itemIdentifier: 'ruim' }]);
    expect(db.get(ORDERS, 'o1')!.status).toBe('CONFIRMED');
  });

  it('falha a mensagem se não conseguir publicar o resultado no EventBridge', async () => {
    eventBridge.send.mockResolvedValue({ FailedEntryCount: 1 });
    const handler = await carregar('reserveStock');
    const r = await handler(sqsEvent([{ messageId: 'm1', detailType: 'OrderCreated', detail: detalhe('o1', 1) }]));
    expect(r.batchItemFailures).toEqual([{ itemIdentifier: 'm1' }]);
  });
});

describe('Lambda de notificação (notify)', () => {
  it('avisa a loja do resultado, com assunto diferente para confirmado e rejeitado', async () => {
    const handler = await carregar('notify');
    await handler(sqsEvent([
      { messageId: 'a', detailType: 'OrderConfirmed', detail: detalhe('11111111-aaaa', 1) },
      { messageId: 'b', detailType: 'OrderRejected', detail: detalhe('22222222-bbbb', 1) },
    ]));

    expect(sns.send).toHaveBeenCalledTimes(2);
    const [confirmado, rejeitado] = sns.send.mock.calls.map((c) => c[0].input);
    expect(confirmado.Subject).toContain('CONFIRMADO');
    expect(confirmado.Message).toContain('PEDIDO CONFIRMADO');
    expect(rejeitado.Subject).toContain('REJEITADO');
    expect(rejeitado.Message).toContain('sem estoque');
    expect(confirmado.TopicArn).toBe(process.env.TOPIC_ARN);
  });

  it('devolve batchItemFailures quando o SNS falha', async () => {
    sns.send.mockRejectedValue(new Error('SNS fora do ar'));
    const handler = await carregar('notify');
    const r = await handler(sqsEvent([{ messageId: 'a', detailType: 'OrderConfirmed', detail: detalhe('11111111-aaaa', 1) }]));
    expect(r.batchItemFailures).toEqual([{ itemIdentifier: 'a' }]);
  });
});
