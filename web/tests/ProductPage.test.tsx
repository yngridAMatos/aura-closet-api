import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CartProvider } from '../src/cart/CartContext.tsx'
import ProductPage from '../src/pages/ProductPage.tsx'

vi.mock('../src/api.ts', () => ({ fetchProducts: vi.fn() }))
import { fetchProducts } from '../src/api.ts'

const produtos = [
  {
    id: 1,
    nome: 'Conjunto em Giz',
    categoria: 'conjuntos' as const,
    tamanhos: ['M', 'G'],
    preco: 450,
    imagem: '/a.webp',
    descricao: 'Colete e saia midi.',
    ultimasUnidades: { M: 1 },
    descricaoDetalhada: 'Peça elegante para ocasiões especiais.',
    ocasioes: ['jantar'],
    geradoPorIA: true,
  },
]

function abrir(caminho: string) {
  return render(
    <MemoryRouter initialEntries={[caminho]}>
      <CartProvider>
        <Routes>
          <Route path="/produto/:id" element={<ProductPage />} />
        </Routes>
      </CartProvider>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  vi.mocked(fetchProducts).mockResolvedValue(produtos)
})

describe('página de produto', () => {
  it('mostra nome, preço e o texto de IA identificado como tal (aceita /produto/1.html)', async () => {
    abrir('/produto/1.html')

    expect(await screen.findByRole('heading', { name: 'Conjunto em Giz' })).toBeInTheDocument()
    expect(screen.getByText('R$ 450.00')).toBeInTheDocument()
    expect(screen.getByText(/Peça elegante para ocasiões especiais/)).toBeInTheDocument()
    expect(screen.getByText(/gerado por inteligência artificial/)).toBeInTheDocument()
  })

  it('avisa quando resta só uma unidade do tamanho escolhido e some ao trocar para um tamanho com estoque folgado', async () => {
    abrir('/produto/1')
    await screen.findByRole('heading', { name: 'Conjunto em Giz' })

    expect(screen.getByRole('status')).toHaveTextContent('Última unidade neste tamanho')

    await userEvent.click(screen.getByRole('button', { name: 'Tamanho G' }))
    expect(screen.queryByText(/Última unidade neste tamanho/)).not.toBeInTheDocument()
    expect(screen.getByText(/Últimas unidades em outros tamanhos: M \(1\)/)).toBeInTheDocument()
  })

  it('desabilita os tamanhos sem estoque', async () => {
    abrir('/produto/1')
    await screen.findByRole('heading', { name: 'Conjunto em Giz' })

    expect(screen.getByRole('button', { name: 'Tamanho M' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Tamanho PP, indisponível' })).toBeDisabled()
  })

  it('adicionar à sacola grava o item no localStorage', async () => {
    abrir('/produto/1')
    await screen.findByRole('heading', { name: 'Conjunto em Giz' })

    await userEvent.click(screen.getByRole('button', { name: 'Adicionar à sacola' }))

    const salvo = JSON.parse(localStorage.getItem('aura-closet:cart:v1') ?? '[]')
    expect(salvo).toHaveLength(1)
    expect(salvo[0].id).toBe(1)
    expect(salvo[0].tamanhoSelecionado).toBe('M')
  })

  it('peça que não existe mostra uma mensagem amigável e o caminho de volta', async () => {
    abrir('/produto/999')
    expect(await screen.findByText(/Não encontramos esta peça/)).toBeInTheDocument()
    expect(screen.getAllByRole('link', { name: /vitrine|todas as peças/i }).length).toBeGreaterThan(0)
  })

  it('falha de rede mostra erro com "Tentar novamente"', async () => {
    vi.mocked(fetchProducts).mockRejectedValueOnce(new Error('rede'))
    abrir('/produto/1')

    expect(await screen.findByRole('alert')).toHaveTextContent('Não conseguimos carregar')
    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByRole('heading', { name: 'Conjunto em Giz' })).toBeInTheDocument()
  })
})
