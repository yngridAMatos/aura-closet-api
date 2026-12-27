import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { CartItem, Product } from '../types.ts';
import { adicionarItem, atualizarQuantidade, parseCarrinho, reconciliar, removerItem } from './cartLogic.ts';

const STORAGE_KEY = 'aura-closet:cart:v1';

interface CartContextValue {
  cart: CartItem[];
  count: number;
  isOpen: boolean;
  openCart: () => void;
  closeCart: () => void;
  addItem: (product: Product, tamanho: string) => void;
  updateQuantity: (id: number, tamanho: string, delta: number) => void;
  removeItem: (id: number, tamanho: string) => void;
  clear: () => void;
  reconcile: (produtos: Product[]) => void;
}

const CartContext = createContext<CartContextValue | null>(null);

function lerDoNavegador(): CartItem[] {
  try {
    return parseCarrinho(localStorage.getItem(STORAGE_KEY));
  } catch {
    return []; // navegação privada ou armazenamento bloqueado
  }
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<CartItem[]>(lerDoNavegador);
  const [isOpen, setIsOpen] = useState(false);

  // Persiste a cada mudança, para a sacola sobreviver a recarregar a página e a navegar entre telas.
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(cart));
    } catch {
      // sem armazenamento disponível: a sacola continua funcionando só em memória
    }
  }, [cart]);

  // Mantém várias abas do mesmo navegador sincronizadas.
  useEffect(() => {
    const aoMudar = (e: StorageEvent) => {
      if (e.key === STORAGE_KEY) setCart(lerDoNavegador());
    };
    window.addEventListener('storage', aoMudar);
    return () => window.removeEventListener('storage', aoMudar);
  }, []);

  const openCart = useCallback(() => setIsOpen(true), []);
  const closeCart = useCallback(() => setIsOpen(false), []);
  const addItem = useCallback((product: Product, tamanho: string) => {
    setCart((atual) => adicionarItem(atual, product, tamanho));
    setIsOpen(true);
  }, []);
  const updateQuantity = useCallback(
    (id: number, tamanho: string, delta: number) => setCart((atual) => atualizarQuantidade(atual, id, tamanho, delta)),
    [],
  );
  const removeItem = useCallback(
    (id: number, tamanho: string) => setCart((atual) => removerItem(atual, id, tamanho)),
    [],
  );
  const clear = useCallback(() => setCart([]), []);
  const reconcile = useCallback((produtos: Product[]) => setCart((atual) => reconciliar(atual, produtos)), []);

  const value = useMemo<CartContextValue>(
    () => ({
      cart,
      count: cart.reduce((total, i) => total + i.quantidade, 0),
      isOpen,
      openCart,
      closeCart,
      addItem,
      updateQuantity,
      removeItem,
      clear,
      reconcile,
    }),
    [cart, isOpen, openCart, closeCart, addItem, updateQuantity, removeItem, clear, reconcile],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart precisa estar dentro de <CartProvider>.');
  return ctx;
}
