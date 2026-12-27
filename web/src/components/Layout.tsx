import { useEffect, useState } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { fetchProducts } from '../api.ts';
import { useCart } from '../cart/CartContext.tsx';
import AssistantWidget from './AssistantWidget.tsx';
import CartDrawer from './CartDrawer.tsx';
import Footer from './Footer.tsx';
import Header from './Header.tsx';

/** Estrutura comum a todas as telas: cabeçalho, sacola, assistente e rodapé. */
export default function Layout() {
  const { cart, count, isOpen, openCart, closeCart, updateQuantity, removeItem, clear, reconcile } = useCart();
  const [assistantOpen, setAssistantOpen] = useState(false);
  const { pathname } = useLocation();

  // Ao abrir o site, atualiza preços e remove da sacola salva o que não existe mais ou ficou sem o tamanho.
  useEffect(() => {
    fetchProducts()
      .then(reconcile)
      .catch(() => undefined); // sem rede: mantém a sacola como está
  }, [reconcile]);

  // Troca de tela volta ao topo.
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <div className="min-h-screen bg-white text-black font-sans">
      <Header
        cartCount={count}
        onOpenCart={openCart}
        onOpenAssistant={() => setAssistantOpen(true)}
        showHero={pathname === '/'}
      />

      <Outlet />

      <CartDrawer
        isOpen={isOpen}
        onClose={closeCart}
        cart={cart}
        onUpdateQuantity={updateQuantity}
        onRemoveItem={removeItem}
        onClearCart={clear}
      />
      <AssistantWidget
        isOpen={assistantOpen}
        onOpen={() => setAssistantOpen(true)}
        onClose={() => setAssistantOpen(false)}
      />
      <Footer />
    </div>
  );
}
