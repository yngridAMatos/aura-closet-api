import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it, vi } from 'vitest'
import ProductCard from '../src/components/ProductCard.tsx'
import type { Product } from '../src/types.ts'

const base: Product = {
  id: 7,
  nome: 'Vestido Marrom',
  categoria: 'vestidos',
  tamanhos: ['P', 'M'],
  preco: 300,
  imagem: '/v.webp',
  descricao: 'Vestido longo.',
}

const abrir = (produto: Product, onAdd = vi.fn()) =>
  render(
    <MemoryRouter>
      <ProductCard product={produto} onAddToCart={onAdd} />
    </MemoryRouter>,
  )

describe('ProductCard', () => {
  it('sem estoque baixo, não mostra selo nem aviso', () => {
    abrir(base)
    expect(screen.queryByText('Últimas unidades')).not.toBeInTheDocument()
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('mostra o selo "Últimas unidades" e avisa a quantidade do tamanho escolhido', async () => {
    abrir({ ...base, ultimasUnidades: { P: 1, M: 2 } })

    expect(screen.getByText('Últimas unidades')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Última unidade neste tamanho') // P é o tamanho inicial

    await userEvent.click(screen.getByRole('button', { name: 'M' }))
    expect(screen.getByRole('status')).toHaveTextContent('Restam só 2 unidades neste tamanho')
  })

  it('o aviso some quando o tamanho escolhido tem estoque folgado', async () => {
    abrir({ ...base, tamanhos: ['P', 'M'], ultimasUnidades: { P: 1 } })
    await userEvent.click(screen.getByRole('button', { name: 'M' }))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('o nome e a foto levam para a página estática do produto, e "Eu Quero" adiciona o tamanho escolhido', async () => {
    const onAdd = vi.fn()
    abrir(base, onAdd)

    expect(screen.getByRole('link', { name: 'Vestido Marrom' })).toHaveAttribute('href', '/produto/7.html')
    await userEvent.click(screen.getByRole('button', { name: 'Eu Quero' }))
    expect(onAdd).toHaveBeenCalledWith(base, 'P')
  })
})
