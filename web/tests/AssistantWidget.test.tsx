import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import AssistantWidget from '../src/components/AssistantWidget.tsx'

vi.mock('../src/api.ts', () => ({ askAssistant: vi.fn() }))
import { askAssistant } from '../src/api.ts'

const perguntar = vi.mocked(askAssistant)

beforeEach(() => {
  perguntar.mockReset()
})

describe('AssistantWidget (chatbot RAG)', () => {
  it('fechado, mostra só o botão para abrir', async () => {
    const onOpen = vi.fn()
    render(<AssistantWidget isOpen={false} onOpen={onOpen} onClose={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: 'Abrir assistente da loja' }))
    expect(onOpen).toHaveBeenCalledTimes(1)
  })

  it('oferece perguntas prontas e mostra a resposta com as fontes', async () => {
    perguntar.mockResolvedValue({
      resposta: 'A troca pode ser pedida em até 7 dias.',
      fontes: [{ tipo: 'politica', id: 'kb#trocas', titulo: 'Trocas e devoluções' }],
      fundamentada: true,
      geradoPorIA: true,
    })
    render(<AssistantWidget isOpen onOpen={vi.fn()} onClose={vi.fn()} />)

    await userEvent.click(screen.getByRole('button', { name: 'Como funciona a troca?' }))

    expect(perguntar).toHaveBeenCalledWith('Como funciona a troca?', [])
    expect(await screen.findByText(/em até 7 dias/)).toBeInTheDocument()
    expect(screen.getByText(/Baseado em: Trocas e devoluções/)).toBeInTheDocument()
  })

  it('mostra "Pensando..." enquanto espera a resposta', async () => {
    perguntar.mockReturnValue(new Promise(() => {})) // nunca resolve
    render(<AssistantWidget isOpen onOpen={vi.fn()} onClose={vi.fn()} />)

    await userEvent.type(screen.getByLabelText('Sua pergunta'), 'Qual o prazo?{enter}')
    expect(await screen.findByText('Pensando...')).toBeInTheDocument()
  })

  it('em caso de erro, explica e permite tentar de novo', async () => {
    perguntar.mockRejectedValueOnce(new Error('O assistente está indisponível no momento.'))
    perguntar.mockResolvedValueOnce({ resposta: 'Agora deu certo.', fontes: [], fundamentada: true, geradoPorIA: true })
    render(<AssistantWidget isOpen onOpen={vi.fn()} onClose={vi.fn()} />)

    await userEvent.type(screen.getByLabelText('Sua pergunta'), 'Qual o prazo?{enter}')
    expect(await screen.findByText(/Não consegui responder agora/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Tentar novamente' }))
    expect(await screen.findByText('Agora deu certo.')).toBeInTheDocument()
  })

  it('fecha com a tecla Esc e pelo botão ✕', async () => {
    const onClose = vi.fn()
    render(<AssistantWidget isOpen onOpen={vi.fn()} onClose={onClose} />)

    await userEvent.keyboard('{Escape}')
    await userEvent.click(screen.getByRole('button', { name: 'Fechar assistente' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
