import { describe, expect, it } from 'vitest'
import {
  adicionarItem,
  atualizarQuantidade,
  MAX_QTD,
  parseCarrinho,
  reconciliar,
  removerItem,
} from '../src/cart/cartLogic.ts'
import type { Product } from '../src/types.ts'

const produto = (id: number, tamanhos = ['M', 'G']): Product => ({
  id,
  nome: `Peça ${id}`,
  categoria: 'vestidos',
  tamanhos,
  preco: 100 + id,
  imagem: 'i.webp',
  descricao: 'd',
})

describe('carrinho: adicionar, atualizar e remover', () => {
  it('soma a quantidade do mesmo produto e tamanho, e separa tamanhos diferentes', () => {
    let c = adicionarItem([], produto(1), 'M')
    c = adicionarItem(c, produto(1), 'M')
    expect(c[0].quantidade).toBe(2)
    c = adicionarItem(c, produto(1), 'G')
    expect(c).toHaveLength(2)
  })

  it('nunca passa de 10 unidades por item (limite da API)', () => {
    let c = adicionarItem([], produto(1), 'M')
    for (let i = 0; i < 20; i++) c = adicionarItem(c, produto(1), 'M')
    expect(c[0].quantidade).toBe(MAX_QTD)
    expect(atualizarQuantidade(c, 1, 'M', 5)[0].quantidade).toBe(MAX_QTD)
  })

  it('chegando a zero, o item sai da sacola', () => {
    const c = adicionarItem([], produto(1), 'M')
    expect(atualizarQuantidade(c, 1, 'M', -1)).toHaveLength(0)
  })

  it('remover tira só o tamanho indicado', () => {
    let c = adicionarItem([], produto(1), 'M')
    c = adicionarItem(c, produto(1), 'G')
    expect(removerItem(c, 1, 'M').map((i) => i.tamanhoSelecionado)).toEqual(['G'])
  })
})

describe('carrinho salvo no navegador', () => {
  it('reconciliar atualiza o preço e remove o que saiu do catálogo ou ficou sem o tamanho', () => {
    const salvo = [
      { ...produto(1), preco: 1, quantidade: 2, tamanhoSelecionado: 'M' },
      { ...produto(2), quantidade: 1, tamanhoSelecionado: 'GG' },
      { ...produto(3), quantidade: 1, tamanhoSelecionado: 'M' },
    ]
    const r = reconciliar(salvo, [produto(1), produto(2)])
    expect(r.map((i) => i.id)).toEqual([1])
    expect(r[0].preco).toBe(101)
    expect(r[0].quantidade).toBe(2)
  })

  it('catálogo vazio (API fora do ar) não apaga a sacola', () => {
    const salvo = [{ ...produto(1), quantidade: 1, tamanhoSelecionado: 'M' }]
    expect(reconciliar(salvo, [])).toHaveLength(1)
  })

  it('dado corrompido, antigo ou fora do limite vira sacola vazia, nunca um erro', () => {
    const bom = { ...produto(1), quantidade: 2, tamanhoSelecionado: 'M' }
    expect(parseCarrinho(null)).toEqual([])
    expect(parseCarrinho('{lixo')).toEqual([])
    expect(parseCarrinho('{"a":1}')).toEqual([])
    expect(parseCarrinho(JSON.stringify([bom, { id: 'x' }, { ...bom, quantidade: 99 }, { ...bom, quantidade: 0 }]))).toHaveLength(1)
  })
})
