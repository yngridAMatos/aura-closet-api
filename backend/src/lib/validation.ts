import type { OrderItemRequest, OrderRequest } from './types';

type Result = { ok: true; value: OrderRequest } | { ok: false; erro: string };

const isObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

export function validateOrderRequest(body: unknown): Result {
  if (!isObject(body)) return { ok: false, erro: 'Corpo da requisição inválido.' };

  const cliente = body.cliente;
  if (!isObject(cliente) || typeof cliente.nome !== 'string') {
    return { ok: false, erro: 'Informe o nome do cliente.' };
  }
  const nome = cliente.nome.trim();
  if (nome.length < 2 || nome.length > 80) {
    return { ok: false, erro: 'O nome deve ter entre 2 e 80 caracteres.' };
  }
  let telefone: string | undefined;
  if (cliente.telefone !== undefined) {
    if (typeof cliente.telefone !== 'string' || !/^[0-9+()\s-]{8,20}$/.test(cliente.telefone)) {
      return { ok: false, erro: 'Telefone inválido.' };
    }
    telefone = cliente.telefone;
  }

  const itens = body.itens;
  if (!Array.isArray(itens) || itens.length < 1 || itens.length > 20) {
    return { ok: false, erro: 'O pedido deve ter entre 1 e 20 itens.' };
  }

  // Junta linhas repetidas (mesmo produto e tamanho) somando as quantidades.
  const merged = new Map<string, OrderItemRequest>();
  for (const raw of itens) {
    if (!isObject(raw)) return { ok: false, erro: 'Item inválido.' };
    const { id, tamanho, quantidade } = raw;
    if (typeof id !== 'number' || !Number.isInteger(id) || id < 1) {
      return { ok: false, erro: 'Produto inválido.' };
    }
    if (typeof tamanho !== 'string' || !/^[A-Za-z]{1,2}$/.test(tamanho)) {
      return { ok: false, erro: 'Tamanho inválido.' };
    }
    if (typeof quantidade !== 'number' || !Number.isInteger(quantidade) || quantidade < 1 || quantidade > 10) {
      return { ok: false, erro: 'A quantidade de cada item deve ser de 1 a 10.' };
    }
    const tam = tamanho.toUpperCase();
    const key = `${id}#${tam}`;
    const atual = merged.get(key);
    if (atual) atual.quantidade += quantidade;
    else merged.set(key, { id, tamanho: tam, quantidade });
  }

  return { ok: true, value: { cliente: { nome, telefone }, itens: [...merged.values()] } };
}
