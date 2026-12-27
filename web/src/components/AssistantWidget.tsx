import { useEffect, useRef, useState } from "react";
import { askAssistant, type AssistantFonte, type AssistantMessage } from "../api.ts";
import { WHATSAPP_NUMBER } from "../config.ts";

interface AssistantWidgetProps {
  isOpen: boolean;
  onOpen: () => void;
  onClose: () => void;
}

interface ChatItem {
  id: number;
  papel: "user" | "assistant";
  texto: string;
  fontes?: AssistantFonte[];
  erro?: boolean;
}

const SUGESTOES = [
  "Como funciona a troca?",
  "Qual tamanho devo pedir?",
  "Como faço um pedido?",
  "Quais vestidos vocês têm?",
];

const SAUDACAO_ID = 0;
const SAUDACAO: ChatItem = {
  id: SAUDACAO_ID,
  papel: "assistant",
  texto: "Olá! Sou a assistente da Aura Closet. Posso ajudar com peças, tamanhos, trocas e como fazer seu pedido.",
};

let contador = 0;
const novoId = () => ++contador;

const montarHistorico = (lista: ChatItem[]): AssistantMessage[] =>
  lista
    .filter((i) => i.id !== SAUDACAO_ID && !i.erro)
    .slice(-6)
    .map((i) => ({ papel: i.papel, texto: i.texto }));

function AssistantWidget({ isOpen, onOpen, onClose }: AssistantWidgetProps) {
  const [itens, setItens] = useState<ChatItem[]>([SAUDACAO]);
  const [entrada, setEntrada] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [ultimaPergunta, setUltimaPergunta] = useState<string | null>(null);
  const fimRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) inputRef.current?.focus();
  }, [isOpen]);

  useEffect(() => {
    fimRef.current?.scrollIntoView?.({ behavior: "smooth" });
  }, [itens, carregando]);

  useEffect(() => {
    if (!isOpen) return;
    const aoTeclar = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", aoTeclar);
    return () => window.removeEventListener("keydown", aoTeclar);
  }, [isOpen, onClose]);

  const perguntar = async (pergunta: string, historico: AssistantMessage[]) => {
    setCarregando(true);
    try {
      const resposta = await askAssistant(pergunta, historico);
      setItens((atual) => [
        ...atual,
        { id: novoId(), papel: "assistant", texto: resposta.resposta, fontes: resposta.fontes },
      ]);
    } catch (e) {
      const motivo = e instanceof Error ? e.message : "";
      setItens((atual) => [
        ...atual,
        {
          id: novoId(),
          papel: "assistant",
          erro: true,
          texto: `Não consegui responder agora. ${motivo ? motivo + " " : ""}Você pode tentar de novo ou falar com a loja pelo WhatsApp.`,
        },
      ]);
    } finally {
      setCarregando(false);
    }
  };

  const enviar = (texto: string) => {
    const pergunta = texto.trim();
    if (pergunta.length < 2 || carregando) return;
    const historico = montarHistorico(itens);
    setItens((atual) => [...atual, { id: novoId(), papel: "user", texto: pergunta }]);
    setUltimaPergunta(pergunta);
    setEntrada("");
    void perguntar(pergunta, historico);
  };

  const tentarNovamente = () => {
    if (!ultimaPergunta || carregando) return;
    const semErro = itens.filter((i) => !i.erro);
    setItens(semErro);
    void perguntar(ultimaPergunta, montarHistorico(semErro.slice(0, -1)));
  };

  const novaConversa = () => {
    setItens([SAUDACAO]);
    setUltimaPergunta(null);
    setEntrada("");
  };

  if (!isOpen) {
    return (
      <button
        onClick={onOpen}
        aria-label="Abrir assistente da loja"
        className="fixed bottom-5 right-5 z-40 bg-black text-white text-xs uppercase tracking-widest px-4 py-3 hover:bg-[#b76e79] transition-colors cursor-pointer shadow-lg"
      >
        Assistente
      </button>
    );
  }

  const soSaudacao = itens.length === 1;
  const ultimoEhErro = itens[itens.length - 1]?.erro === true;

  return (
    <section
      role="dialog"
      aria-label="Assistente da Aura Closet"
      className="fixed bottom-4 right-4 z-50 w-[min(92vw,380px)] h-[min(75vh,580px)] bg-white border border-gray-200 shadow-2xl flex flex-col"
    >
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100">
        <h2 className="text-xs uppercase tracking-widest font-medium">Assistente Aura</h2>
        <div className="flex items-center gap-3">
          {!soSaudacao && (
            <button onClick={novaConversa} className="text-[10px] uppercase tracking-wider text-gray-500 hover:text-black cursor-pointer">
              Nova conversa
            </button>
          )}
          <button onClick={onClose} aria-label="Fechar assistente" className="text-gray-400 hover:text-black text-lg leading-none cursor-pointer">
            ✕
          </button>
        </div>
      </div>

      <div role="log" aria-live="polite" className="flex-1 overflow-y-auto px-4 py-3 space-y-3 text-sm">
        {itens.map((item) => (
          <div key={item.id} className={item.papel === "user" ? "flex justify-end" : "flex justify-start"}>
            <div
              className={`max-w-[85%] px-3 py-2 whitespace-pre-wrap ${
                item.papel === "user"
                  ? "bg-black text-white"
                  : item.erro
                    ? "bg-red-50 text-red-800 border border-red-100"
                    : "bg-gray-50 text-gray-800 border border-gray-100"
              }`}
            >
              {item.texto}
              {item.fontes && item.fontes.length > 0 && (
                <p className="mt-2 text-[11px] text-gray-500">
                  Baseado em: {item.fontes.map((f) => f.titulo).join(" · ")}
                </p>
              )}
            </div>
          </div>
        ))}

        {soSaudacao && (
          <div className="flex flex-wrap gap-2 pt-1">
            {SUGESTOES.map((s) => (
              <button
                key={s}
                onClick={() => enviar(s)}
                className="text-xs border border-gray-200 px-3 py-1 hover:border-black transition-colors cursor-pointer"
              >
                {s}
              </button>
            ))}
          </div>
        )}

        {carregando && (
          <div className="flex justify-start">
            <div className="px-3 py-2 bg-gray-50 border border-gray-100 text-gray-500 animate-pulse">Pensando...</div>
          </div>
        )}

        {ultimoEhErro && !carregando && (
          <button onClick={tentarNovamente} className="text-xs underline text-[#8c4a56] cursor-pointer">
            Tentar novamente
          </button>
        )}
        <div ref={fimRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          enviar(entrada);
        }}
        className="border-t border-gray-100 p-3"
      >
        <div className="flex gap-2">
          <input
            ref={inputRef}
            value={entrada}
            onChange={(e) => setEntrada(e.target.value)}
            maxLength={500}
            placeholder="Pergunte sobre peças, tamanhos, trocas..."
            aria-label="Sua pergunta"
            className="flex-1 border border-gray-200 px-3 py-2 text-sm focus:outline-none focus:border-[#b76e79]"
          />
          <button
            type="submit"
            disabled={carregando || entrada.trim().length < 2}
            className="bg-black text-white text-xs uppercase tracking-widest px-4 hover:bg-[#b76e79] transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Enviar
          </button>
        </div>
        <p className="mt-2 text-[10px] text-gray-500 leading-snug">
          Respostas geradas por IA com base nas informações da loja. Em caso de dúvida, fale com a{" "}
          <a
            href={`https://wa.me/${WHATSAPP_NUMBER}`}
            target="_blank"
            rel="noreferrer"
            className="underline text-[#8c4a56]"
          >
            loja pelo WhatsApp
          </a>
          .
        </p>
      </form>
    </section>
  );
}

export default AssistantWidget;
