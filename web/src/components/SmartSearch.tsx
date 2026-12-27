import { useState } from "react";
import type { SmartStatus } from "../types.ts";

export const EXEMPLOS_BUSCA = [
  "Look leve para o dia",
  "Vestido para evento noturno",
  "Algo elegante para um casamento",
];

interface SmartSearchProps {
  status: SmartStatus;
  onSearch: (consulta: string) => void;
  onClear: () => void;
}

function SmartSearch({ status, onSearch, onClear }: SmartSearchProps) {
  const [texto, setTexto] = useState("");
  const [aviso, setAviso] = useState<string | null>(null);
  const carregando = status === "loading";

  const buscar = (consulta: string) => {
    const limpa = consulta.trim();
    if (limpa.length < 2) {
      setAviso("Digite pelo menos 2 letras para buscar.");
      return;
    }
    setAviso(null);
    setTexto(limpa);
    onSearch(limpa);
  };

  const limpar = () => {
    setTexto("");
    setAviso(null);
    onClear();
  };

  return (
    <section role="search" aria-label="Busca inteligente" className="mb-10 border border-gray-100 p-5 bg-gray-50/50">
      <h2 className="text-xs uppercase tracking-widest text-[#8c4a56] font-semibold mb-1">Busca inteligente</h2>
      <p className="text-xs text-gray-500 mb-3">Descreva com suas palavras o que você procura.</p>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          buscar(texto);
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <input
          type="text"
          value={texto}
          onChange={(e) => setTexto(e.target.value)}
          maxLength={120}
          placeholder="Ex.: vestido para um jantar especial"
          aria-label="Descreva o que você procura"
          className="flex-1 border border-gray-200 bg-white px-4 py-2 text-sm focus:outline-none focus:border-[#b76e79]"
        />
        <button
          type="submit"
          disabled={carregando}
          aria-busy={carregando}
          className="bg-black text-white text-xs uppercase tracking-widest px-5 py-2 hover:bg-[#b76e79] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {carregando ? "Buscando..." : "Buscar"}
        </button>
        {(status !== "idle" || texto) && (
          <button
            type="button"
            onClick={limpar}
            className="border border-gray-300 text-xs uppercase tracking-widest px-5 py-2 hover:border-black transition-colors cursor-pointer"
          >
            Limpar busca
          </button>
        )}
      </form>

      {aviso && <p role="alert" className="text-xs text-red-600 mt-2">{aviso}</p>}

      <div className="flex flex-wrap items-center gap-2 mt-3">
        <span className="text-[10px] uppercase tracking-wider text-gray-500">Experimente:</span>
        {EXEMPLOS_BUSCA.map((exemplo) => (
          <button
            key={exemplo}
            type="button"
            onClick={() => buscar(exemplo)}
            disabled={carregando}
            className="text-xs border border-gray-200 bg-white px-3 py-1 hover:border-black transition-colors cursor-pointer disabled:opacity-50"
          >
            {exemplo}
          </button>
        ))}
      </div>
    </section>
  );
}

export default SmartSearch;
