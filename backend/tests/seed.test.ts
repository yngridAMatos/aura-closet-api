import { describe, expect, it, vi } from 'vitest';
import { parseEnrichment } from '../src/ai/enrich';
import { runKnowledgeSeed } from '../src/seed/runKnowledgeSeed';
import { runSeed, type CatalogProduct } from '../src/seed/runSeed';
import { KNOWLEDGE_DOCS } from '../src/knowledge/storeKnowledge';

// Seed idempotente: o estoque nunca é reiniciado e o Bedrock só é chamado quando algo mudou.

const resposta = JSON.stringify({
  descricaoDetalhada: 'Peça elegante e versátil para ocasiões especiais, com visual sofisticado.',
  tagsEstilo: ['Elegante', 'versátil', 'festa'],
  ocasioes: ['jantar', 'casamento'],
  dicasCombinacao: ['Sandália de salto', 'Bolsa pequena'],
});

// DynamoDB falso para as expressões do seed (o fluxo importa aqui, não a sintaxe).
function bancoDoSeed() {
  const tabelas: Record<string, Map<unknown, Record<string, any>>> = { P: new Map(), I: new Map() };
  const db = {
    tabelas,
    async send(cmd: { constructor: { name: string }; input: any }) {
      const n = cmd.constructor.name;
      const i = cmd.input;
      const t = tabelas[i.TableName];
      const chave = Object.values<any>(i.Key ?? {})[0] ?? i.Item?.docId;
      if (n === 'GetCommand') return { Item: t.get(chave) ? structuredClone(t.get(chave)) : undefined };
      if (n === 'PutCommand') {
        t.set(i.Item.docId, structuredClone(i.Item));
        return {};
      }
      const item = t.get(chave) ?? { id: chave };
      const v = i.ExpressionAttributeValues;
      if (':estoque' in v) {
        Object.assign(item, { nome: v[':nome'], categoria: v[':categoria'], preco: v[':preco'], imagem: v[':imagem'], descricao: v[':descricao'] });
        item.estoque = item.estoque ?? v[':estoque']; // if_not_exists
      } else {
        Object.assign(item, { descricaoDetalhada: v[':d'], tagsEstilo: v[':t'], ocasioes: v[':o'], dicasCombinacao: v[':c'], textoIndexacao: v[':x'], enriquecimento: v[':m'] });
      }
      t.set(chave, item);
      return {};
    },
  };
  return db;
}

const catalogo: CatalogProduct[] = [
  { id: 1, nome: 'Vestido A ', categoria: 'vestidos', tamanhos: ['P', 'M'], preco: 100, imagem: 'a.webp', descricao: 'Vestido longo.' },
  { id: 2, nome: 'Conjunto B', categoria: 'conjuntos', tamanhos: ['M', 'G'], preco: 200, imagem: 'b.webp', descricao: 'Conjunto de duas peças.' },
];
const config = { textModelId: 'texto-v1', embedModelId: 'embed-v1', embedDimensions: 512 };

function montar() {
  const db = bancoDoSeed();
  const ai = {
    generateText: vi.fn().mockResolvedValue(resposta),
    embed: vi.fn().mockResolvedValue(Array.from({ length: 512 }, (_, k) => Math.sin(k))),
  };
  const opcoes = { ddb: db as never, ai, config, productsTable: 'P', indexTable: 'I', initialStock: 5 };
  return { db, ai, opcoes };
}

describe('runSeed', () => {
  it('na primeira carga grava o catálogo, enriquece e indexa cada produto', async () => {
    const { db, ai, opcoes } = montar();
    const r = await runSeed(catalogo, opcoes);

    expect(r.enriquecidos).toBe(2);
    expect(r.indexados).toBe(2);
    expect(r.falhas).toEqual([]);
    expect(ai.generateText).toHaveBeenCalledTimes(2);
    expect(ai.embed).toHaveBeenCalledTimes(2);
    expect(db.tabelas.P.get(1)!.nome).toBe('Vestido A');
    expect(db.tabelas.P.get(1)!.estoque).toEqual({ P: 5, M: 5 });
    expect(db.tabelas.P.get(1)!.tagsEstilo).toEqual(['elegante', 'versátil', 'festa']);
    expect(db.tabelas.I.get('product#1')!.embedding.length).toBe(512 * 4); // binário Float32
  });

  it('rodar de novo não chama o Bedrock e NÃO reinicia o estoque', async () => {
    const { db, ai, opcoes } = montar();
    await runSeed(catalogo, opcoes);
    db.tabelas.P.get(1)!.estoque.M = 1; // houve vendas

    const r = await runSeed(catalogo, opcoes);
    expect(r.enriquecidos).toBe(0);
    expect(r.enriquecimentoIgnorado).toBe(2);
    expect(r.indexacaoIgnorada).toBe(2);
    expect(ai.generateText).toHaveBeenCalledTimes(2); // as 2 chamadas da primeira carga, nenhuma nova
    expect(db.tabelas.P.get(1)!.estoque.M).toBe(1);
  });

  it('refaz só o produto cuja descrição mudou', async () => {
    const { ai, opcoes } = montar();
    await runSeed(catalogo, opcoes);
    const r = await runSeed([{ ...catalogo[0], descricao: 'Vestido longo, texto novo.' }, catalogo[1]], opcoes);
    expect(r.enriquecidos).toBe(1);
    expect(r.indexados).toBe(1);
    expect(ai.generateText).toHaveBeenCalledTimes(3);
  });

  it('com force refaz tudo', async () => {
    const { opcoes } = montar();
    await runSeed(catalogo, opcoes);
    const r = await runSeed(catalogo, { ...opcoes, force: true });
    expect(r.enriquecidos).toBe(2);
    expect(r.indexados).toBe(2);
  });

  it('falha de IA em um produto não impede o catálogo básico de existir', async () => {
    const { db, ai, opcoes } = montar();
    ai.generateText.mockResolvedValue('desculpe, não sei');
    const r = await runSeed(catalogo, opcoes);

    expect(r.falhas.length).toBe(2);
    expect(r.falhas[0].etapa).toBe('enriquecimento');
    expect(ai.generateText).toHaveBeenCalledTimes(4); // 2 tentativas por produto
    expect(db.tabelas.P.get(2)!.estoque).toEqual({ M: 5, G: 5 });
    expect(db.tabelas.I.size).toBe(0);
  });

  it('sem IA (--no-ai) grava só o catálogo básico', async () => {
    const { db, opcoes } = montar();
    const r = await runSeed(catalogo, { ...opcoes, ai: undefined });
    expect(r.enriquecidos).toBe(0);
    expect(db.tabelas.P.size).toBe(2);
  });
});

describe('runKnowledgeSeed', () => {
  function bancoDoIndice() {
    const itens = new Map<string, Record<string, any>>();
    return {
      itens,
      async send(cmd: { constructor: { name: string }; input: any }) {
        if (cmd.constructor.name === 'GetCommand') return { Item: itens.get(cmd.input.Key.docId) };
        itens.set(cmd.input.Item.docId, cmd.input.Item);
        return {};
      },
    };
  }

  it('indexa os textos da loja e só reindexa o que mudou', async () => {
    const db = bancoDoIndice();
    const ai = { embed: vi.fn().mockResolvedValue(Array.from({ length: 512 }, () => 0.1)), generateText: vi.fn() };
    const opcoes = { ddb: db as never, ai, config, indexTable: 'I' };

    let r = await runKnowledgeSeed(KNOWLEDGE_DOCS, opcoes);
    expect(r.indexados).toBe(KNOWLEDGE_DOCS.length);
    r = await runKnowledgeSeed(KNOWLEDGE_DOCS, opcoes);
    expect(r.indexados).toBe(0);
    expect(r.ignorados).toBe(KNOWLEDGE_DOCS.length);

    const alterado = KNOWLEDGE_DOCS.map((d, i) => (i === 0 ? { ...d, texto: `${d.texto} Novo trecho.` } : d));
    r = await runKnowledgeSeed(alterado, opcoes);
    expect(r.indexados).toBe(1);
    expect(db.itens.get(`kb#${KNOWLEDGE_DOCS[0].id}`)!.docType).toBe('kb');
  });
});

describe('parseEnrichment', () => {
  it('aceita JSON dentro de bloco de código e normaliza', () => {
    const e = parseEnrichment('```json\n' + resposta + '\n```');
    expect(e.tagsEstilo).toEqual(['elegante', 'versátil', 'festa']);
  });

  it('recusa resposta sem JSON, sem campos ou com texto curto demais', () => {
    expect(() => parseEnrichment('sem json')).toThrow();
    expect(() => parseEnrichment('{"descricaoDetalhada":"curta"}')).toThrow();
    expect(() => parseEnrichment(JSON.stringify({ descricaoDetalhada: 'x'.repeat(60), tagsEstilo: ['a'], ocasioes: ['b', 'c'], dicasCombinacao: ['d', 'e'] }))).toThrow(); // tags < 3
  });
});
