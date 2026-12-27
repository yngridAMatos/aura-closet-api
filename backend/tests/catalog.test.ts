import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeDynamo } from './helpers/fakeDynamo';
import { apiEvent, resposta } from './helpers/events';

let db: FakeDynamo;

beforeAll(async () => {
  await import('../src/handlers/listProducts'); // aquece a importação das bibliotecas da AWS
}, 60_000);

async function carregar() {
  vi.resetModules();
  const bancoAtual = db;
  vi.doMock('../src/lib/clients', () => ({ ddb: bancoAtual, eventBridge: { send: vi.fn() }, sns: { send: vi.fn() } }));
  const modulo = await import('../src/handlers/listProducts');
  return modulo.handler as (e: unknown) => Promise<unknown>;
}

beforeEach(() => {
  process.env.PRODUCTS_TABLE = 'P';
  db = new FakeDynamo(['P']);
  db.put('P', 2, { id: 2, nome: 'Vestido B', categoria: 'vestidos', preco: 300, imagem: 'b', descricao: 'd', estoque: { G: 1, M: 2, P: 1 } });
  db.put('P', 1, {
    id: 1, nome: 'Conjunto A', categoria: 'conjuntos', preco: 450, imagem: 'a', descricao: 'd', estoque: { M: 2, G: 0 },
    descricaoDetalhada: 'Texto gerado', tagsEstilo: ['elegante'], enriquecimento: { modelo: 'x' }, textoIndexacao: 'interno', embedding: 'interno',
  });
  db.put('P', 3, { id: 3, nome: 'Esgotado', categoria: 'vestidos', preco: 100, imagem: 'c', descricao: 'd', estoque: { M: 0 } });
});

describe('GET /api/products', () => {
  it('lista em ordem de id, só com tamanhos em estoque, e esconde o que está esgotado', async () => {
    const handler = await carregar();
    const r = resposta(await handler(apiEvent()));

    expect(r.status).toBe(200);
    expect(r.json.map((p: { id: number }) => p.id)).toEqual([1, 2]);
    expect(r.json[0].tamanhos).toEqual(['M']); // G está com estoque 0
    expect(r.json[1].tamanhos).toEqual(['P', 'M', 'G']); // ordem de tamanhos da loja
  });

  it('marca o conteúdo gerado por IA e não expõe campos internos', async () => {
    const handler = await carregar();
    const r = resposta(await handler(apiEvent()));
    const [conjunto, vestido] = r.json;

    expect(conjunto.geradoPorIA).toBe(true);
    expect(conjunto.descricaoDetalhada).toBe('Texto gerado');
    expect(vestido.geradoPorIA).toBeUndefined();
    expect(conjunto.embedding).toBeUndefined();
    expect(conjunto.textoIndexacao).toBeUndefined();
    expect(conjunto.estoque).toBeUndefined();
  });

  it('avisa as últimas unidades (1 ou 2 por tamanho) sem expor o estoque completo', async () => {
    const handler = await carregar();
    const [conjunto, vestido] = resposta(await handler(apiEvent())).json;

    expect(conjunto.ultimasUnidades).toEqual({ M: 2 }); // G está zerado e não entra
    expect(vestido.ultimasUnidades).toEqual({ G: 1, M: 2, P: 1 });
    expect(conjunto.estoque).toBeUndefined();
  });

  it('não manda o campo de últimas unidades quando o estoque está folgado', async () => {
    db.put('P', 4, { id: 4, nome: 'Folgado', categoria: 'vestidos', preco: 100, imagem: 'd', descricao: 'd', estoque: { M: 3, G: 10 } });
    const handler = await carregar();
    const folgado = resposta(await handler(apiEvent())).json.find((p: { id: number }) => p.id === 4);
    expect(folgado.ultimasUnidades).toBeUndefined();
  });

  it('permite cache curto no CloudFront', async () => {
    const handler = await carregar();
    expect(resposta(await handler(apiEvent())).headers['Cache-Control']).toBe('public, max-age=60');
  });
});
