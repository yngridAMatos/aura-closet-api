import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { fetchProducts } from "../api.ts";
import { useCart } from "../cart/CartContext.tsx";
import type { Product } from "../types.ts";

type Estado = "loading" | "ready" | "notfound" | "error";

const TAMANHOS_PADRAO = ["PP", "P", "M", "G", "GG"];

export default function ProductPage() {
  const { id: idDaRota } = useParams();
  // As páginas estáticas de GEO usam /produto/<id>.html; o app aceita as duas formas.
  const id = idDaRota?.replace(/\.html$/, '');
  const { addItem } = useCart();
  const [produto, setProduto] = useState<Product | null>(null);
  const [estado, setEstado] = useState<Estado>("loading");
  const [tamanho, setTamanho] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);

  useEffect(() => {
    let ativo = true;
    setEstado("loading");
    fetchProducts()
      .then((lista) => {
        if (!ativo) return;
        const encontrado = lista.find((p) => String(p.id) === id);
        if (!encontrado) {
          setEstado("notfound");
          return;
        }
        setProduto(encontrado);
        setTamanho(encontrado.tamanhos[0] ?? null);
        setEstado("ready");
      })
      .catch(() => {
        if (ativo) setEstado("error");
      });
    return () => {
      ativo = false;
    };
  }, [id, tentativa]);

  // Título da aba com o nome da peça.
  useEffect(() => {
    if (!produto) return;
    const anterior = document.title;
    document.title = `${produto.nome} | Aura Closet`;
    return () => {
      document.title = anterior;
    };
  }, [produto]);

  const voltar = (
    <Link to="/" className="text-xs uppercase tracking-widest text-[#8c4a56] hover:underline inline-block mb-8">
      ← Voltar para a vitrine
    </Link>
  );

  if (estado === "loading") {
    return (
      <main className="max-w-5xl mx-auto px-6 py-12" aria-busy="true">
        {voltar}
        <div className="grid md:grid-cols-2 gap-10">
          <div className="aspect-3/4 bg-gray-100 animate-pulse" />
          <div className="space-y-4">
            <div className="h-6 w-2/3 bg-gray-100 animate-pulse" />
            <div className="h-4 w-1/3 bg-gray-100 animate-pulse" />
            <div className="h-24 bg-gray-100 animate-pulse" />
          </div>
        </div>
      </main>
    );
  }

  if (estado === "error") {
    return (
      <main className="max-w-5xl mx-auto px-6 py-12">
        {voltar}
        <div role="alert" className="border border-gray-200 p-6 text-sm">
          <p className="mb-4">Não conseguimos carregar esta peça agora. Verifique sua conexão e tente de novo.</p>
          <button
            onClick={() => setTentativa((n) => n + 1)}
            className="bg-black text-white text-xs uppercase tracking-widest px-4 py-2 hover:bg-[#b76e79] transition-colors cursor-pointer"
          >
            Tentar novamente
          </button>
        </div>
      </main>
    );
  }

  if (estado === "notfound" || !produto) {
    return (
      <main className="max-w-5xl mx-auto px-6 py-12">
        {voltar}
        <div className="border border-gray-200 p-6 text-sm">
          <p className="mb-2">Não encontramos esta peça. Ela pode ter esgotado ou saído da vitrine.</p>
          <Link to="/" className="underline text-[#8c4a56]">Ver todas as peças</Link>
        </div>
      </main>
    );
  }

  const adicionar = () => {
    if (!tamanho) {
      setAviso("Escolha um tamanho antes de adicionar à sacola.");
      return;
    }
    setAviso(null);
    addItem(produto, tamanho);
  };

  const restam = tamanho ? produto.ultimasUnidades?.[tamanho] : undefined;
  const outrasUltimas = Object.entries(produto.ultimasUnidades ?? {}).filter(([tam]) => tam !== tamanho);

  const temComplemento =
    produto.descricaoDetalhada ||
    (produto.tagsEstilo && produto.tagsEstilo.length > 0) ||
    (produto.ocasioes && produto.ocasioes.length > 0) ||
    (produto.dicasCombinacao && produto.dicasCombinacao.length > 0);

  return (
    <main className="max-w-5xl mx-auto px-6 py-12">
      {voltar}
      <div className="grid md:grid-cols-2 gap-10">
        <div className="aspect-3/4 bg-gray-50 overflow-hidden">
          <img src={produto.imagem} alt={produto.nome} className="object-cover w-full h-full" />
        </div>

        <div>
          <p className="text-[10px] uppercase tracking-widest text-[#b76e79] font-semibold mb-2">{produto.categoria}</p>
          <h1 className="text-2xl font-light tracking-wide mb-2">{produto.nome}</h1>
          <p className="text-lg font-semibold mb-4">R$ {produto.preco.toFixed(2)}</p>
          <p className="text-sm text-gray-700 leading-relaxed mb-6">{produto.descricao}</p>

          <fieldset className="mb-4">
            <legend className="text-[10px] uppercase tracking-wider text-gray-600 mb-2">Tamanho</legend>
            <div className="flex flex-wrap gap-2">
              {TAMANHOS_PADRAO.map((tam) => {
                const disponivel = produto.tamanhos.includes(tam);
                const selecionado = tamanho === tam;
                return (
                  <button
                    key={tam}
                    type="button"
                    disabled={!disponivel}
                    aria-pressed={selecionado}
                    aria-label={disponivel ? `Tamanho ${tam}` : `Tamanho ${tam}, indisponível`}
                    onClick={() => {
                      setTamanho(tam);
                      setAviso(null);
                    }}
                    className={`w-11 h-11 text-xs border transition-all ${
                      !disponivel
                        ? "border-gray-100 text-gray-300 line-through cursor-not-allowed"
                        : selecionado
                          ? "border-black bg-black text-white cursor-pointer"
                          : "border-gray-200 text-gray-700 hover:border-black cursor-pointer"
                    }`}
                  >
                    {tam}
                  </button>
                );
              })}
            </div>
            {restam !== undefined && (
              <p role="status" className="text-xs font-semibold text-[#8c4a56] mt-3">
                {restam === 1 ? "Última unidade neste tamanho. Garanta a sua!" : `Restam só ${restam} unidades neste tamanho. Garanta a sua!`}
              </p>
            )}
            {outrasUltimas.length > 0 && (
              <p className="text-xs text-gray-600 mt-1">
                Últimas unidades em outros tamanhos: {outrasUltimas.map(([tam, qtd]) => `${tam} (${qtd})`).join(", ")}.
              </p>
            )}
            <p className="text-xs text-gray-500 mt-2">
              {produto.tamanhos.length > 0
                ? `Em estoque: ${produto.tamanhos.join(", ")}. Tamanhos riscados estão indisponíveis.`
                : "Esta peça está indisponível no momento."}
            </p>
          </fieldset>

          <button
            onClick={adicionar}
            disabled={produto.tamanhos.length === 0}
            className="w-full bg-black text-white text-xs uppercase tracking-widest px-4 py-3 hover:bg-[#b76e79] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Adicionar à sacola
          </button>
          <p role="alert" className="text-xs text-red-600 mt-2 min-h-4">{aviso}</p>

          <details className="mt-6 border border-gray-100 p-4 text-sm">
            <summary className="cursor-pointer text-xs uppercase tracking-widest text-gray-700">Guia de tamanhos</summary>
            <p className="mt-3 text-gray-600 leading-relaxed">
              As medidas podem variar de uma peça para outra, de acordo com a modelagem. Para se medir: busto na parte mais
              larga do peito, cintura na parte mais fina do tronco e quadril na parte mais larga, com a fita justa ao
              corpo, sem apertar. Em dúvida entre dois tamanhos, pergunte ao assistente da loja (botão no canto da tela)
              ou fale com a loja pelo WhatsApp antes de comprar.
            </p>
          </details>

          {temComplemento && (
            <section className="mt-6 border-t border-gray-100 pt-6" aria-label="Detalhes complementares">
              <h2 className="text-xs uppercase tracking-widest text-gray-700 mb-3">Para se inspirar</h2>
              {produto.descricaoDetalhada && (
                <p className="text-sm text-gray-700 leading-relaxed mb-4">{produto.descricaoDetalhada}</p>
              )}
              {produto.tagsEstilo && produto.tagsEstilo.length > 0 && (
                <div className="flex flex-wrap gap-2 mb-4">
                  {produto.tagsEstilo.map((tag) => (
                    <span key={tag} className="text-xs border border-gray-200 px-3 py-1 text-gray-600">{tag}</span>
                  ))}
                </div>
              )}
              {produto.ocasioes && produto.ocasioes.length > 0 && (
                <p className="text-sm text-gray-700 mb-3">
                  <span className="font-medium">Ocasiões: </span>
                  {produto.ocasioes.join(", ")}.
                </p>
              )}
              {produto.dicasCombinacao && produto.dicasCombinacao.length > 0 && (
                <div className="text-sm text-gray-700 mb-3">
                  <p className="font-medium mb-1">Como combinar</p>
                  <ul className="list-disc pl-5 space-y-1">
                    {produto.dicasCombinacao.map((dica) => (
                      <li key={dica}>{dica}</li>
                    ))}
                  </ul>
                </div>
              )}
              <p className="text-[11px] text-gray-500 mt-4">
                Texto complementar gerado por inteligência artificial para ajudar na escolha. A descrição oficial da peça é a que aparece acima.
              </p>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
