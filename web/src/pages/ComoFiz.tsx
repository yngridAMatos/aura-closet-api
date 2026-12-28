import type { ReactNode } from "react";

function Secao({ titulo, children }: { titulo: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="text-base font-medium text-black uppercase tracking-wider">{titulo}</h2>
      {children}
    </section>
  );
}

function Lista({ itens }: { itens: string[] }) {
  return (
    <ul className="list-disc pl-5 space-y-1">
      {itens.map((item) => (
        <li key={item}>{item}</li>
      ))}
    </ul>
  );
}

function ComoFiz() {
  return (
    <div className="min-h-screen bg-white text-black font-sans px-8 py-12 max-w-4xl mx-auto">
      <a href="/" className="text-xs uppercase tracking-widest text-[#8c4a56] hover:underline mb-8 inline-block">
        ← Voltar para a Loja
      </a>

      <h1 className="text-2xl font-light tracking-widest uppercase mb-4">Como Fiz o Projeto</h1>
      <p className="text-sm text-gray-600 mb-8">
        Documentação técnica da Aura Closet: loja headless serverless na AWS, com IA no catálogo, na busca e no atendimento.
      </p>

      <div className="aspect-video bg-gray-50 border border-gray-100 mb-8 flex items-center justify-center">
        <video controls preload="none" className="w-full h-full">
          <source src="/assets/apresentacao-aura-closet.mp4" type="video/mp4" />
          Seu navegador não suporta vídeo em HTML5.
        </video>
      </div>
      <p className="text-xs text-gray-500 mb-10">
        Vídeo de apresentação do primeiro desafio. A captura de tela foi feita com recursos nativos do ambiente de desenvolvimento, o que
        causou pequenas variações de sincronia de áudio e cortes.
      </p>

      <div className="space-y-10 text-sm text-gray-700 leading-relaxed">
        <Secao titulo="1. Arquitetura">
          <p>
            O front (React, TypeScript e Tailwind) fica em um bucket S3 privado, servido pelo CloudFront. A API (API Gateway HTTP e Lambdas em
            TypeScript) está no mesmo domínio, em <code>/api</code>, e usa DynamoDB. Toda a infraestrutura é código, com AWS CDK.
          </p>
          <Lista
            itens={[
              "Síncrono: catálogo, busca, assistente e criação do pedido (a cliente espera a resposta).",
              "Assíncrono: reserva de estoque e aviso por e-mail, via EventBridge, SQS (com fila de erros) e SNS.",
              "O preço do pedido vem sempre do banco, nunca do navegador; a baixa de estoque e a confirmação acontecem na mesma transação e são idempotentes.",
            ]}
          />
        </Secao>

        <Secao titulo="2. IA no catálogo (Amazon Bedrock)">
          <p>
            No deploy, o modelo de texto (Amazon Nova Lite) gera para cada peça uma descrição detalhada, tags de estilo, ocasiões e dicas de
            combinação. O texto consolidado vira um vetor (Titan Text Embeddings V2), guardado no DynamoDB. A carga é automática, não reinicia o
            estoque e só chama o modelo de novo quando o conteúdo muda. Tudo o que a IA escreve aparece identificado como gerado por IA.
          </p>
        </Secao>

        <Secao titulo="3. Busca semântica">
          <p>
            Você descreve o que procura ("look leve para o dia") e a busca compara o significado do texto com o das peças, usando similaridade
            de cosseno sobre os vetores. Preço e estoque vêm do banco, e peças esgotadas não aparecem.
          </p>
        </Secao>

        <Secao titulo="4. Assistente com RAG">
          <p>
            O assistente primeiro <strong>recupera</strong> as políticas da loja e as peças mais parecidas com a pergunta e só então pede ao modelo
            que responda, <strong>somente com esse contexto</strong>. Preço e tamanhos são lidos do banco na hora da pergunta. Se não há nada
            relevante, ele não chama o modelo e orienta a falar com a loja. Há proteção contra instruções maliciosas no texto da pergunta e uma cota
            diária de uso para controlar o custo. Os prompts completos estão no README do repositório.
          </p>
        </Secao>

        <Secao titulo="5. Catálogo preparado para agentes de IA (GEO)">
          <p>
            Cada peça tem uma página estática com dados estruturados (JSON-LD de produto, preço em reais e disponibilidade), além de{" "}
            <code>robots.txt</code>, <code>sitemap.xml</code>, <code>llms.txt</code> e um feed JSON do catálogo. Tudo é gerado do mesmo banco que
            alimenta a loja, para o preço que um agente informa ser o mesmo da página. As páginas funcionam sem JavaScript.
          </p>
        </Secao>

        <Secao titulo="6. Decisões técnicas">
          <Lista
            itens={[
              "Modelos da própria Amazon (Nova Lite e Titan V2): baratos e sem formulário de acesso.",
              "Índice vetorial no DynamoDB, com vetores em binário: simples e barato para dezenas de itens.",
              "Cache do site sem invalidação: o index.html é publicado com no-cache e os arquivos com hash nunca mudam.",
              "Carrinho no localStorage, sem login obrigatório: a vitrine e a sacola ficam abertas a qualquer visitante.",
              "Custos controlados: limite de requisições por rota, cota diária do assistente e alerta de orçamento (estimativa no repositório).",
            ]}
          />
        </Secao>

        <Secao titulo="7. Limitações e trade-offs">
          <Lista
            itens={[
              "Textos gerados por IA podem errar; por isso são marcados e devem ser revisados.",
              "A base de conhecimento do assistente é pequena e as políticas de troca e envio são escritos a mão, devendo ser atualizados periodicamente.",
              "O índice vetorial por varredura não escala para milhares de produtos.",
              "Ainda não há login nem pagamento no site: o pedido é fechado pelo WhatsApp.",
              "A disponibilidade nas páginas para agentes de IA atualiza em cerca de um minuto, não em tempo real.",
              "As notas mínimas da busca e do assistente são valores iniciais, a calibrar com o catálogo real.",
            ]}
          />
        </Secao>

        <Secao titulo="8. Uso de IA no desenvolvimento">
          <p>
            Este projeto foi desenvolvido com o apoio de um assistente de IA (Claude, da Anthropic) para propor a arquitetura e escrever e revisar
            código, testes e documentação. A definição do que construir, a execução, a implantação na AWS, os testes na loja publicada e a revisão
            dos textos foram feitas por mim. O produto em si usa os modelos do Amazon Bedrock descritos acima.
          </p>
        </Secao>

        <p className="text-xs text-gray-500">
          Código, testes, diagramas, estimativa de custos e relatório estão no repositório{" "}
          <a className="underline text-[#8c4a56]" href="https://github.com/yngridAMatos/aura-closet-api" target="_blank" rel="noreferrer">
            yngridAMatos/aura-closet-api
          </a>
          .
        </p>
      </div>
    </div>
  );
}

export default ComoFiz;
