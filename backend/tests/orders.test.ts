import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDynamo } from './helpers/fakeDynamo';
import { apiEvent, resposta } from './helpers/events';

// Regras do Desafio 1 que NÃO podem regredir: preço vem do banco, 422 em dados inválidos,
// 503 + status FAILED se o evento não for publicado.

const PRODUCTS = 'P';
const ORDERS = 'O';
let db: FakeDynamo;
let eventBridge: { send: ReturnType<typeof vi.fn> };

// A primeira importação das bibliotecas da AWS é lenta: aquece antes dos testes para não estourar o tempo do primeiro.
beforeAll(async () => {
  await import('../src/handlers/createOrder');
  await import('../src/handlers/getOrder');
}, 60_000);

async function carregar(nomeDoHandler: 'createOrder' | 'getOrder') {
  vi.resetModules();
  // captura os objetos DESTE teste: uma importação atrasada nunca enxerga o banco de outro teste
  const bancoAtual = db;
  const barramentoAtual = eventBridge;
  vi.doMock('../src/lib/clients', () => ({ ddb: bancoAtual, eventBridge: barramentoAtual, sns: { send: vi.fn() } }));
  // imports literais: o Vite/Vitest resolve melhor que caminhos montados com variável
  const modulo = nomeDoHandler === 'createOrder' ? await import('../src/handlers/createOrder') : await import('../src/handlers/getOrder');
  return modulo.handler as (e: unknown) => Promise<unknown>;
}

const pedidoValido = {
  cliente: { nome: 'Maria Souza', telefone: '83 99999-0000' },
  itens: [{ id: 1, tamanho: 'M', quantidade: 2 }],
};

beforeEach(() => {
  process.env.PRODUCTS_TABLE = PRODUCTS;
  process.env.ORDERS_TABLE = ORDERS;
  process.env.EVENT_BUS_NAME = 'aura-orders';
  db = new FakeDynamo([PRODUCTS, ORDERS]);
  db.put(PRODUCTS, 1, { id: 1, nome: 'Conjunto em Giz ', categoria: 'conjuntos', preco: 260, imagem: 'a.webp', descricao: 'd', estoque: { M: 5, G: 0 } });
  eventBridge = { send: vi.fn().mockResolvedValue({ FailedEntryCount: 0 }) };
});

describe('POST /api/orders', () => {
  it('ignora o preço enviado pelo front e cobra o preço do banco', async () => {
    const handler = await carregar('createOrder');
    const r = resposta(await handler(apiEvent({ body: { ...pedidoValido, itens: [{ id: 1, tamanho: 'M', quantidade: 2, preco: 0.01, precoUnitario: 0.01, total: 0.01 }] } })));

    expect(r.status).toBe(201);
    expect(r.json.status).toBe('PENDING');
    expect(r.json.total).toBe(520); // 2 x 260, e não 0,02

    const pedido = db.get(ORDERS, r.json.orderId)!;
    expect(pedido.itens[0].precoUnitario).toBe(260);
    expect(pedido.itens[0].nome).toBe('Conjunto em Giz'); // nome limpo, vindo do banco
    expect(pedido.status).toBe('PENDING');
  });

  it('publica OrderCreated no EventBridge com os dados validados', async () => {
    const handler = await carregar('createOrder');
    const r = resposta(await handler(apiEvent({ body: pedidoValido })));

    expect(eventBridge.send).toHaveBeenCalledTimes(1);
    const entrada = eventBridge.send.mock.calls[0][0].input.Entries[0];
    expect(entrada.DetailType).toBe('OrderCreated');
    expect(entrada.Source).toBe('aura.orders');
    const detail = JSON.parse(entrada.Detail);
    expect(detail.orderId).toBe(r.json.orderId);
    expect(detail.total).toBe(520);
  });

  it('não desconta estoque na criação (isso é assíncrono)', async () => {
    const handler = await carregar('createOrder');
    await handler(apiEvent({ body: pedidoValido }));
    expect(db.get(PRODUCTS, 1)!.estoque.M).toBe(5);
  });

  it('responde 503 e marca o pedido como FAILED se o evento não for publicado', async () => {
    eventBridge.send.mockResolvedValue({ FailedEntryCount: 1 });
    const handler = await carregar('createOrder');
    const r = resposta(await handler(apiEvent({ body: pedidoValido })));

    expect(r.status).toBe(503);
    const pedidos = [...db.tables[ORDERS].values()];
    expect(pedidos).toHaveLength(1);
    expect(pedidos[0].status).toBe('FAILED');
  });

  it('responde 400 para JSON inválido', async () => {
    const handler = await carregar('createOrder');
    expect(resposta(await handler(apiEvent({ rawBody: '{quebrado' }))).status).toBe(400);
  });

  it('responde 422 para produto inexistente, tamanho indisponível e dados inválidos', async () => {
    const handler = await carregar('createOrder');
    const status = async (body: unknown) => resposta(await handler(apiEvent({ body }))).status;

    expect(await status({ ...pedidoValido, itens: [{ id: 99, tamanho: 'M', quantidade: 1 }] })).toBe(422);
    expect(await status({ ...pedidoValido, itens: [{ id: 1, tamanho: 'GG', quantidade: 1 }] })).toBe(422);
    expect(await status({ ...pedidoValido, itens: [{ id: 1, tamanho: 'M', quantidade: 0 }] })).toBe(422);
    expect(await status({ ...pedidoValido, itens: [{ id: 1, tamanho: 'M', quantidade: 11 }] })).toBe(422);
    expect(await status({ ...pedidoValido, itens: [] })).toBe(422);
    expect(await status({ ...pedidoValido, cliente: { nome: 'A' } })).toBe(422);
    expect(await status({ ...pedidoValido, cliente: { nome: 'Maria', telefone: 'abc' } })).toBe(422);
    expect(eventBridge.send).toHaveBeenCalledTimes(0);
    expect(db.tables[ORDERS].size).toBe(0);
  });

  it('junta linhas repetidas do mesmo produto e tamanho', async () => {
    const handler = await carregar('createOrder');
    const r = resposta(await handler(apiEvent({ body: { ...pedidoValido, itens: [{ id: 1, tamanho: 'm', quantidade: 1 }, { id: 1, tamanho: 'M', quantidade: 2 }] } })));
    expect(r.status).toBe(201);
    expect(r.json.total).toBe(780); // 3 x 260
  });
});

describe('GET /api/orders/{orderId}', () => {
  const ID = '11111111-2222-3333-4444-555555555555';

  it('responde 400 para identificador inválido e 404 para pedido inexistente', async () => {
    const handler = await carregar('getOrder');
    expect(resposta(await handler(apiEvent({ pathParameters: { orderId: 'abc' } }))).status).toBe(400);
    expect(resposta(await handler(apiEvent({ pathParameters: { orderId: ID } }))).status).toBe(404);
  });

  it('devolve o status sem expor os dados do cliente', async () => {
    db.put(ORDERS, ID, { orderId: ID, status: 'CONFIRMED', total: 520, itens: [], cliente: { nome: 'Maria', telefone: '83 99999-0000' }, createdAt: 'x', updatedAt: 'y' });
    const handler = await carregar('getOrder');
    const r = resposta(await handler(apiEvent({ pathParameters: { orderId: ID } })));

    expect(r.status).toBe(200);
    expect(r.json.status).toBe('CONFIRMED');
    expect(r.json.cliente).toBeUndefined();
    expect(r.headers['Cache-Control']).toBe('no-store');
  });
});
