import type { CartItem, Product } from '../types.ts';

/** A API aceita no máximo 10 unidades por item; limitar aqui evita um erro 422 na hora de finalizar. */
export const MAX_QTD = 10;

export function adicionarItem(cart: CartItem[], product: Product, tamanho: string): CartItem[] {
  const existe = cart.some((i) => i.id === product.id && i.tamanhoSelecionado === tamanho);
  if (existe) {
    return cart.map((i) =>
      i.id === product.id && i.tamanhoSelecionado === tamanho
        ? { ...i, quantidade: Math.min(i.quantidade + 1, MAX_QTD) }
        : i,
    );
  }
  return [...cart, { ...product, quantidade: 1, tamanhoSelecionado: tamanho }];
}

/** Soma `delta` à quantidade. Chegando a 0 o item sai da sacola; nunca passa de MAX_QTD. */
export function atualizarQuantidade(cart: CartItem[], id: number, tamanho: string, delta: number): CartItem[] {
  return cart.flatMap((i) => {
    if (i.id !== id || i.tamanhoSelecionado !== tamanho) return [i];
    const nova = Math.min(i.quantidade + delta, MAX_QTD);
    return nova > 0 ? [{ ...i, quantidade: nova }] : [];
  });
}

export function removerItem(cart: CartItem[], id: number, tamanho: string): CartItem[] {
  return cart.filter((i) => !(i.id === id && i.tamanhoSelecionado === tamanho));
}

/**
 * Atualiza a sacola salva com o catálogo atual: renova preço e dados e remove o que saiu do catálogo
 * ou ficou sem aquele tamanho. (O preço cobrado de verdade é sempre o do servidor; isto é só para exibição.)
 */
export function reconciliar(cart: CartItem[], produtos: Product[]): CartItem[] {
  if (produtos.length === 0) return cart; // falha de rede/API: não apaga a sacola da cliente
  return cart.flatMap((item) => {
    const atual = produtos.find((p) => p.id === item.id);
    if (!atual || !atual.tamanhos.includes(item.tamanhoSelecionado)) return [];
    return [{ ...atual, quantidade: item.quantidade, tamanhoSelecionado: item.tamanhoSelecionado }];
  });
}

function itemValido(x: unknown): x is CartItem {
  if (typeof x !== 'object' || x === null) return false;
  const i = x as Record<string, unknown>;
  return (
    typeof i.id === 'number' &&
    typeof i.nome === 'string' &&
    typeof i.preco === 'number' &&
    typeof i.imagem === 'string' &&
    typeof i.tamanhoSelecionado === 'string' &&
    Array.isArray(i.tamanhos) &&
    typeof i.quantidade === 'number' &&
    Number.isInteger(i.quantidade) &&
    i.quantidade >= 1 &&
    i.quantidade <= MAX_QTD
  );
}

/** Lê o que está no localStorage com segurança: dado corrompido ou antigo vira sacola vazia, nunca erro. */
export function parseCarrinho(raw: string | null): CartItem[] {
  if (!raw) return [];
  try {
    const data: unknown = JSON.parse(raw);
    return Array.isArray(data) ? data.filter(itemValido) : [];
  } catch {
    return [];
  }
}
