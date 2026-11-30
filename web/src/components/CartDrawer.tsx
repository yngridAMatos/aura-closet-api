import { useEffect, useState } from "react";
import type { CartItem } from "../types";
import { createOrder, getOrder, type OrderStatus } from "../api.ts";

interface CartDrawerProps {
    isOpen: boolean;
    onClose: () => void;
    cart: CartItem[];
    onUpdateQuantity: (id: number,size:string, delta: number) => void;
    onRemoveItem: (id: number, size: string) => void;
    onClearCart: () => void;
}

interface Resumo {
  itens: CartItem[];
  total: number;
}

const numeroWhatsApp = "5583993735130";

function CartDrawer({ isOpen, onClose, cart, onUpdateQuantity, onRemoveItem, onClearCart }: CartDrawerProps) {
  // Todos os hooks ficam antes do `return null`, como o React exige.
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const [orderId, setOrderId] = useState<string | null>(null);
  const [status, setStatus] = useState<OrderStatus | null>(null);
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [demorou, setDemorou] = useState(false);

  // O pedido nasce PENDING; o processamento (estoque) é assíncrono. Consultamos até mudar de estado.
  useEffect(() => {
    if (!orderId || status !== 'PENDING') return;
    let tentativas = 0;
    const timer = setInterval(async () => {
      tentativas += 1;
      try {
        const pedido = await getOrder(orderId);
        if (pedido.status !== 'PENDING') {
          setStatus(pedido.status);
          if (pedido.status === 'CONFIRMED') onClearCart();
        }
      } catch {
        // falha de rede momentânea: tenta de novo no próximo ciclo
      }
      if (tentativas >= 30) {
        clearInterval(timer);
        setDemorou(true);
      }
    }, 2000);
    return () => clearInterval(timer);
  }, [orderId, status]);

  if(!isOpen) return null;

  const total = cart.reduce((acc, item) => acc + item.preco * item.quantidade, 0);

  const handleCheckout = async () => {
    if (cart.length === 0 || enviando) return;
    setEnviando(true);
    setErro(null);
    try {
      const criado = await createOrder({
        cliente: { nome: nome.trim(), telefone: telefone.trim() || undefined },
        itens: cart.map((item) => ({
          id: item.id,
          tamanho: item.tamanhoSelecionado,
          quantidade: item.quantidade,
        })),
      });
      setResumo({ itens: cart, total: criado.total });
      setDemorou(false);
      setOrderId(criado.orderId);
      setStatus(criado.status);
    } catch (e) {
      setErro(e instanceof Error ? e.message : 'Não foi possível enviar o pedido.');
    } finally {
      setEnviando(false);
    }
  };

  const handleWhatsApp = () => {
    if (!resumo || !orderId) return;
    let mensagem = `*Olá! Meu pedido #${orderId.slice(0, 8)} na Aura Closet foi confirmado:*\n\n`;
    resumo.itens.forEach((item) => {
      mensagem += `▫️ ${item.quantidade}x ${item.nome} (Tam: *${item.tamanhoSelecionado}*) - R$ ${(item.preco * item.quantidade).toFixed(2)}\n`;
    });
    mensagem += `\n*Total:* R$ ${resumo.total.toFixed(2)}`;
    const url = `https://wa.me/${numeroWhatsApp}?text=${encodeURIComponent(mensagem)}`;
    window.open(url, '_blank');
  };

  const handleNovoPedido = () => {
    setOrderId(null);
    setStatus(null);
    setResumo(null);
    setDemorou(false);
  };

  const temPedido = orderId !== null && status !== null;

  return (
    <div className="fixed inset-0 z-50 overflow-hidden">
      <div className="absolute inset-0 bg-black/50 transition-opacity" onClick={onClose} />

      <div className="absolute inset-y-0 right-0 max-w-full flex pl-10">
        <div className="w-screen max-w-md bg-white shadow-2xl flex flex-col">
          <div className="flex items-center justify-between px-6 py-4 border-b border-gray-100">
            <h2 className="text-sm font-medium tracking-widest uppercase">Seu carrinho</h2>
            <button onClick={onClose} aria-label="Fechar carrinho" className="text-gray-400 hover:text-black text-lg cursor-pointer">✕</button>
          </div>

          <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
            {temPedido ? (
              <div className="py-8 text-center space-y-4 text-sm">
                {status === 'PENDING' && (
                  <>
                    <p className="font-medium">Pedido recebido. Confirmando disponibilidade...</p>
                    <p className="text-xs text-gray-500">Pedido #{orderId.slice(0, 8)}</p>
                    {demorou && (
                      <p className="text-xs text-gray-500">
                        Está demorando mais que o normal. Seu pedido segue em processamento.
                      </p>
                    )}
                  </>
                )}
                {status === 'CONFIRMED' && (
                  <>
                    <p className="font-medium text-[#8c4a56]">Pedido confirmado!</p>
                    <p className="text-xs text-gray-500">Pedido #{orderId.slice(0, 8)}</p>
                    <button
                      onClick={handleWhatsApp}
                      className="w-full bg-black text-white py-3 text-xs uppercase tracking-widest hover:bg-zinc-800 transition-colors cursor-pointer"
                    >
                      Enviar pedido pelo WhatsApp
                    </button>
                    <button onClick={handleNovoPedido} className="text-xs underline text-gray-500 cursor-pointer">
                      Fazer novo pedido
                    </button>
                  </>
                )}
                {(status === 'REJECTED' || status === 'FAILED') && (
                  <>
                    <p className="font-medium">
                      {status === 'REJECTED'
                        ? 'Algum item ficou sem estoque. Seu carrinho foi mantido.'
                        : 'Não foi possível processar o pedido agora.'}
                    </p>
                    <button
                      onClick={handleNovoPedido}
                      className="w-full border border-black py-3 text-xs uppercase tracking-widest hover:bg-black hover:text-white transition-colors cursor-pointer"
                    >
                      Voltar ao carrinho
                    </button>
                  </>
                )}
              </div>
            ) : cart.length === 0 ? (
              <p className="text-center text-gray-500 py-12 text-sm">Seu carrinho está vazio.</p>
            ) : (
              cart.map((item) => (
                <div key={`${item.id}-${item.tamanhoSelecionado}`} className="flex gap-4 items-center border-b border-gray-50 pb-4">
                  <img src={item.imagem} alt={item.nome} className="w-16 h-20 object-cover bg-gray-50" />
                  <div className="flex-1">
                    <h4 className="text-sm font-medium">{item.nome}</h4>
                    <p className="text-xs text-gray-500">Tam: <span className="font-semibold text-black">{item.tamanhoSelecionado}</span></p>
                    <p className="text-xs text-gray-500 mb-2">R$ {item.preco.toFixed(2)}</p>

                    <div className="flex items-center gap-2">
                      <button
                        onClick={() => onUpdateQuantity(item.id, item.tamanhoSelecionado, -1)}
                        aria-label={`Diminuir quantidade de ${item.nome}`}
                        className="w-6 h-6 border border-gray-200 flex items-center justify-center text-xs hover:border-black cursor-pointer"
                      >-</button>
                      <span className="text-xs font-medium">{item.quantidade}</span>
                      <button
                        onClick={() => onUpdateQuantity(item.id, item.tamanhoSelecionado, 1)}
                        aria-label={`Aumentar quantidade de ${item.nome}`}
                        className="w-6 h-6 border border-gray-200 flex items-center justify-center text-xs hover:border-black cursor-pointer"
                      >+</button>
                    </div>
                  </div>

                  <button
                    onClick={() => onRemoveItem(item.id, item.tamanhoSelecionado)}
                    aria-label={`Remover ${item.nome} do carrinho`}
                    className="text-gray-600 hover:text-red-500 text-xs cursor-pointer"
                  >
                    Remover
                  </button>
                </div>
              ))
            )}
          </div>

          {!temPedido && cart.length > 0 && (
            <div className="border-t border-gray-100 px-6 py-6 bg-gray-50/50">
              <div className="space-y-2 mb-4">
                <input
                  type="text"
                  placeholder="Seu nome"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  maxLength={80}
                  className="w-full border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#b76e79]"
                />
                <input
                  type="tel"
                  placeholder="Telefone (opcional)"
                  value={telefone}
                  onChange={(e) => setTelefone(e.target.value)}
                  maxLength={20}
                  className="w-full border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#b76e79]"
                />
              </div>
              <div className="flex justify-between items-center mb-4">
                <span className="text-sm uppercase tracking-wider text-gray-600">Total</span>
                <span className="text-lg font-semibold">R$ {total.toFixed(2)}</span>
              </div>
              {erro && <p className="text-xs text-red-600 mb-3">{erro}</p>}
              <button
                onClick={handleCheckout}
                disabled={enviando || nome.trim().length < 2}
                className="w-full bg-black text-white py-3 text-xs uppercase tracking-widest hover:bg-zinc-800 transition-colors cursor-pointer flex items-center justify-center gap-2 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {enviando ? 'Enviando...' : 'Finalizar pedido'}
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default CartDrawer;
