import { describe, expect, it, vi } from 'vitest';
import { FakeDynamo } from './helpers/fakeDynamo';
import { cosineSimilarity, decodeVector, encodeVector } from '../src/ai/vector';
import { rankDocs, type IndexDoc } from '../src/search/rank';
import { normalizarConsulta, semanticSearch } from '../src/search/semanticSearch';

// Busca semântica com o Bedrock SIMULADO: nenhum teste chama a AWS.

const base = (i: number, n = 4) => Array.from({ length: n }, (_, k) => (k === i ? 1 : 0));

function montar() {
  const db = new FakeDynamo(['P', 'I']);
  db.put('P', 1, { id: 1, nome: 'Vestido de Festa', categoria: 'vestidos', preco: 500, imagem: 'a', descricao: 'd', estoque: { M: 2 } });
  db.put('P', 2, { id: 2, nome: 'Conjunto Casual', categoria: 'conjuntos', preco: 200, imagem: 'b', descricao: 'd', estoque: { G: 1 } });
  db.put('P', 3, { id: 3, nome: 'Vestido Esgotado', categoria: 'vestidos', preco: 300, imagem: 'c', descricao: 'd', estoque: { M: 0 } });
  // vetores: festa = eixo 0, casual = eixo 1, esgotado = eixo 0 (mais fraco)
  const vetores: Record<number, number[]> = { 1: base(0), 2: base(1), 3: [0.8, 0.6, 0, 0] };
  for (const id of [1, 2, 3]) {
    db.put('I', `product#${id}`, { docId: `product#${id}`, docType: 'product', refId: id, titulo: `p${id}`, texto: 't', embedding: encodeVector(vetores[id]) });
  }
  db.put('I', 'kb#trocas', { docId: 'kb#trocas', docType: 'kb', titulo: 'Trocas', texto: 't', embedding: encodeVector(base(0)) });
  const ai = { embed: vi.fn(), generateText: vi.fn() };
  const deps = { ai, ddb: db as never, productsTable: 'P', indexTable: 'I', minScore: 0.2 };
  return { db, ai, deps };
}

describe('vetores', () => {
  it('codifica e decodifica sem perder o valor (Float32)', () => {
    const original = [0.5, -0.25, 1, 0];
    expect(decodeVector(encodeVector(original))).toEqual(original);
  });

  it('similaridade de cosseno: iguais = 1, ortogonais = 0, nulo = 0', () => {
    expect(cosineSimilarity([1, 0], [1, 0])).toBeCloseTo(1, 6);
    expect(cosineSimilarity([1, 0], [0, 1])).toBe(0);
    expect(cosineSimilarity([0, 0], [1, 1])).toBe(0);
  });

  it('recusa vetores de dimensões diferentes', () => {
    expect(() => cosineSimilarity([1, 0], [1, 0, 0])).toThrow();
  });
});

describe('rankDocs', () => {
  const docs: IndexDoc[] = [
    { docId: 'a', docType: 'product', titulo: 'a', texto: '', vetor: [1, 0, 0, 0] },
    { docId: 'b', docType: 'product', titulo: 'b', texto: '', vetor: [0.6, 0.8, 0, 0] },
    { docId: 'k', docType: 'kb', titulo: 'k', texto: '', vetor: [1, 0, 0, 0] },
    { docId: 'x', docType: 'product', titulo: 'x', texto: '', vetor: [1, 0] }, // dimensão antiga: ignorado
  ];

  it('ordena do mais parecido para o menos, respeitando o tipo e a nota mínima', () => {
    const r = rankDocs([1, 0, 0, 0], docs, { k: 5, minScore: 0.2, docType: 'product' });
    expect(r.map((x) => x.doc.docId)).toEqual(['a', 'b']);
  });

  it('descarta o que está abaixo da nota mínima e limita a quantidade', () => {
    expect(rankDocs([1, 0, 0, 0], docs, { k: 5, minScore: 0.9, docType: 'product' }).map((x) => x.doc.docId)).toEqual(['a']);
    expect(rankDocs([1, 0, 0, 0], docs, { k: 1, minScore: 0 }).length).toBe(1);
  });
});

describe('normalizarConsulta', () => {
  it('limpa espaços e valida o tamanho', () => {
    expect(normalizarConsulta('  look   leve  ')).toEqual({ ok: true, q: 'look leve' });
    expect(normalizarConsulta('a').ok).toBe(false);
    expect(normalizarConsulta(undefined).ok).toBe(false);
    expect(normalizarConsulta('x'.repeat(121)).ok).toBe(false);
  });
});

describe('semanticSearch', () => {
  it('devolve os produtos mais relevantes, com nota, e ignora políticas e peças sem estoque', async () => {
    const { ai, deps } = montar();
    ai.embed.mockResolvedValue(base(0)); // "vestido para evento"
    const r = await semanticSearch(deps, 'vestido para evento');

    expect(ai.embed).toHaveBeenCalledTimes(1);
    expect(ai.embed.mock.calls[0][0]).toBe('vestido para evento');
    expect(r.resultados.map((p) => p.id)).toEqual([1]); // o 3 casa um pouco, mas está esgotado; o 2 não casa
    expect(r.resultados[0].score).toBe(1);
    expect(r.resultados[0].tamanhos).toEqual(['M']);
    expect(r.total).toBe(1);
  });

  it('usa preço e estoque do banco (não do índice)', async () => {
    const { db, ai, deps } = montar();
    db.get('P', 1)!.preco = 555;
    ai.embed.mockResolvedValue(base(0));
    const r = await semanticSearch(deps, 'festa');
    expect(r.resultados[0].preco).toBe(555);
  });

  it('devolve lista vazia quando nada passa da nota mínima', async () => {
    const { ai, deps } = montar();
    ai.embed.mockResolvedValue(base(3)); // eixo sem nenhum produto
    const r = await semanticSearch(deps, 'qualquer coisa');
    expect(r.resultados).toEqual([]);
    expect(r.total).toBe(0);
  });

  it('propaga a falha do Bedrock (o handler transforma em 503)', async () => {
    const { ai, deps } = montar();
    ai.embed.mockRejectedValue(new Error('ThrottlingException'));
    let erro: unknown;
    try {
      await semanticSearch(deps, 'festa');
    } catch (e) {
      erro = e;
    }
    expect((erro as Error).message).toBe('ThrottlingException');
  });
});
