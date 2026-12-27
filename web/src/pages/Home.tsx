import { useEffect, useRef, useState } from "react";
import FilterBar from "../components/FilterBar.tsx";
import ProductCard from "../components/ProductCard.tsx";
import SmartSearch, { EXEMPLOS_BUSCA } from "../components/SmartSearch.tsx";
import { useCart } from "../cart/CartContext.tsx";
import { fetchProducts, searchProducts } from "../api.ts";
import { type Product, type SmartStatus } from "../types.ts";

export default function Home() {
  const { addItem } = useCart();
  const [products, setProducts] = useState<Product[]>([]);
  const [categorias, setCategorias] = useState<string[]>(['todos']);

  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('todos');

  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Busca semântica (Amazon Bedrock): resultados ordenados por similaridade com o que a cliente descreveu.
  const [smartQuery, setSmartQuery] = useState('');
  const [smartStatus, setSmartStatus] = useState<SmartStatus>('idle');
  const [smartResults, setSmartResults] = useState<Product[]>([]);
  const smartRequestId = useRef(0);

  useEffect(() => {
    fetchProducts()
      .then((data) => {
        setProducts(data);
        const categoriasUnicas: string[] = Array.from(new Set(data.map((p: Product) => p.categoria)));
        setCategorias(['todos', ...categoriasUnicas]);
      })
      .catch((err) => {
        console.error('Erro ao carregar o catálogo.', err);
        setError('Não foi possível carregar o catálogo.');
      })
      .finally(() => setIsLoading(false));
  }, []);

  const runSmartSearch = (consulta: string) => {
    const id = ++smartRequestId.current;
    setSmartQuery(consulta);
    setSmartStatus('loading');
    searchProducts(consulta)
      .then((res) => {
        if (id !== smartRequestId.current) return; // resposta antiga: uma busca mais nova já foi feita
        setSmartResults(res.resultados);
        setSmartStatus('done');
      })
      .catch((err) => {
        if (id !== smartRequestId.current) return;
        console.error('Erro na busca inteligente.', err);
        setSmartStatus('error');
      });
  };

  const clearSmartSearch = () => {
    smartRequestId.current++;
    setSmartStatus('idle');
    setSmartQuery('');
    setSmartResults([]);
  };

  const filteredProducts = products.filter((product) => {
    const matchesSearch = product.nome.toLowerCase().includes(search.toLowerCase());
    const matchesCategory = selectedCategory === 'todos' || product.categoria === selectedCategory;
    return matchesSearch && matchesCategory;
  });

  const smartAtiva = smartStatus !== 'idle';

  return (
    <main className="max-w-7xl mx-auto px-6 py-12">
      <SmartSearch status={smartStatus} onSearch={runSmartSearch} onClear={clearSmartSearch} />

      {smartAtiva ? (
        <section aria-label="Resultados da busca inteligente">
          {smartStatus === 'loading' && (
            <div aria-busy="true">
              <p className="text-sm text-gray-500 mb-6">Buscando peças para “{smartQuery}”...</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-8">
                {[0, 1, 2].map((n) => (
                  <div key={n} className="aspect-3/4 bg-gray-100 animate-pulse" />
                ))}
              </div>
            </div>
          )}

          {smartStatus === 'error' && (
            <div role="alert" className="border border-gray-200 p-6 text-sm">
              <p className="mb-4">A busca inteligente não está disponível agora. Você pode tentar de novo ou ver o catálogo completo.</p>
              <div className="flex gap-3">
                <button onClick={() => runSmartSearch(smartQuery)} className="bg-black text-white text-xs uppercase tracking-widest px-4 py-2 hover:bg-[#b76e79] transition-colors cursor-pointer">
                  Tentar novamente
                </button>
                <button onClick={clearSmartSearch} className="border border-gray-300 text-xs uppercase tracking-widest px-4 py-2 hover:border-black transition-colors cursor-pointer">
                  Ver catálogo completo
                </button>
              </div>
            </div>
          )}

          {smartStatus === 'done' && smartResults.length > 0 && (
            <>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-6">
                <p className="text-sm text-gray-600">
                  {smartResults.length} {smartResults.length === 1 ? 'peça encontrada' : 'peças encontradas'} para “{smartQuery}”, ordenadas pela busca inteligente.
                </p>
                <button onClick={clearSmartSearch} className="text-xs uppercase tracking-widest underline text-[#8c4a56] cursor-pointer self-start">
                  Limpar busca
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-8">
                {smartResults.map((product) => (
                  <ProductCard key={product.id} product={product} onAddToCart={addItem} />
                ))}
              </div>
            </>
          )}

          {smartStatus === 'done' && smartResults.length === 0 && (
            <div className="border border-gray-200 p-6 text-sm">
              <p className="mb-2">Não encontramos peças para “{smartQuery}”.</p>
              <p className="text-gray-600 mb-4">Tente descrever de outra forma, por exemplo:</p>
              <div className="flex flex-wrap gap-2 mb-4">
                {EXEMPLOS_BUSCA.map((exemplo) => (
                  <button key={exemplo} onClick={() => runSmartSearch(exemplo)} className="text-xs border border-gray-200 px-3 py-1 hover:border-black transition-colors cursor-pointer">
                    {exemplo}
                  </button>
                ))}
              </div>
              <button onClick={clearSmartSearch} className="border border-gray-300 text-xs uppercase tracking-widest px-4 py-2 hover:border-black transition-colors cursor-pointer">
                Ver catálogo completo
              </button>
            </div>
          )}
        </section>
      ) : (
        <>
          <FilterBar
            categorias={categorias}
            selectedCategory={selectedCategory}
            onSelectCategory={setSelectedCategory}
            search={search}
            onSearchChange={setSearch}
          />
          {isLoading && <p>Carregando produtos...</p>}
          {error && <p>{error}</p>}

          {!isLoading && !error && (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-8">
              {filteredProducts.length > 0 ? (
                filteredProducts.map((product) => (
                  <ProductCard key={product.id} product={product} onAddToCart={addItem} />
                ))
              ) : (
                <p>Nenhum produto encontrado.</p>
              )}
            </div>
          )}
        </>
      )}
    </main>
  );
}
