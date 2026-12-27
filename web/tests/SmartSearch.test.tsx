import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import SmartSearch, { EXEMPLOS_BUSCA } from '../src/components/SmartSearch.tsx'

describe('SmartSearch (busca inteligente)', () => {
  it('avisa quando a busca tem menos de 2 letras e não chama a API', async () => {
    const onSearch = vi.fn()
    render(<SmartSearch status="idle" onSearch={onSearch} onClear={vi.fn()} />)

    await userEvent.type(screen.getByLabelText('Descreva o que você procura'), 'a')
    await userEvent.click(screen.getByRole('button', { name: 'Buscar' }))

    expect(screen.getByRole('alert')).toHaveTextContent('pelo menos 2 letras')
    expect(onSearch).not.toHaveBeenCalled()
  })

  it('busca ao enviar o formulário, sem espaços sobrando', async () => {
    const onSearch = vi.fn()
    render(<SmartSearch status="idle" onSearch={onSearch} onClear={vi.fn()} />)

    await userEvent.type(screen.getByLabelText('Descreva o que você procura'), '  look leve  {enter}')
    expect(onSearch).toHaveBeenCalledWith('look leve')
  })

  it('os exemplos prontos disparam a busca com um clique', async () => {
    const onSearch = vi.fn()
    render(<SmartSearch status="idle" onSearch={onSearch} onClear={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: EXEMPLOS_BUSCA[1] }))
    expect(onSearch).toHaveBeenCalledWith(EXEMPLOS_BUSCA[1])
  })

  it('mostra o estado de carregamento e impede buscas duplicadas', () => {
    render(<SmartSearch status="loading" onSearch={vi.fn()} onClear={vi.fn()} />)
    const botao = screen.getByRole('button', { name: 'Buscando...' })
    expect(botao).toBeDisabled()
  })

  it('"Limpar busca" aparece depois de uma busca e chama onClear', async () => {
    const onClear = vi.fn()
    render(<SmartSearch status="done" onSearch={vi.fn()} onClear={onClear} />)

    await userEvent.click(screen.getByRole('button', { name: 'Limpar busca' }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })
})
