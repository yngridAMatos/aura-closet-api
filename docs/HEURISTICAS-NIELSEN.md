# Heurísticas de Nielsen na interface

Autoavaliação das telas da loja (`web/`) segundo as 10 heurísticas de usabilidade de Nielsen.
**Limite desta avaliação:** foi feita pela autora com base no código e no uso da loja, **sem teste com usuários reais**
e sem auditoria completa de acessibilidade.

| # | Heurística | Como a interface atende | Onde |
|---|---|---|---|
| 1 | Visibilidade do status do sistema | "Buscando..." com esqueleto de cards na busca inteligente; "Pensando..." no assistente; "Enviando..." ao finalizar; "Confirmando disponibilidade..." enquanto o pedido é processado em segundo plano; esqueleto na página de produto; selo e aviso de 'Últimas unidades' no cartão e na página do produto | `SmartSearch`, `Home`, `AssistantWidget`, `CartDrawer`, `ProductPage` |
| 2 | Correspondência com o mundo real | Linguagem de moda e varejo em português ("sacola", "Eu quero", "ocasiões", "como combinar"); nenhum código técnico aparece (erros viram frases) | todas as telas |
| 3 | Controle e liberdade do usuário | "Limpar busca", "Ver catálogo completo", "Voltar para a vitrine", remover item e ajustar quantidade na sacola, fechar o assistente com ✕ ou Esc, "Nova conversa", "Voltar ao carrinho" quando o pedido é rejeitado | `Home`, `ProductPage`, `CartDrawer`, `AssistantWidget` |
| 4 | Consistência e padrões | Botão primário preto com destaque rosé ao passar o mouse; botão secundário com borda cinza; mesmo cabeçalho e rodapé em todas as telas (`Layout`); mesmos termos em toda a loja | `Layout`, `Header` |
| 5 | Prevenção de erros | Tamanhos sem estoque desabilitados e riscados; busca exige 2 letras antes de chamar a API; limite de 10 unidades por item (o mesmo da API); nome obrigatório e tamanhos máximos nos campos do pedido; o preço nunca vem do navegador; aviso de poucas unidades antes de a cliente tentar comprar algo que pode esgotar | `ProductPage`, `SmartSearch`, `cartLogic`, `CartDrawer` |
| 6 | Reconhecimento em vez de memorização | Exemplos de busca clicáveis ("Look leve para o dia", "Vestido para evento noturno"); perguntas prontas no assistente; fontes citadas sob cada resposta; tamanhos e categorias sempre visíveis | `SmartSearch`, `AssistantWidget` |
| 7 | Flexibilidade e eficiência | Filtro rápido por nome e categoria **e** busca inteligente; atalhos no cabeçalho (Vitrine, Assistente, Como Fiz, Carrinho); Enter envia busca e pergunta; Esc fecha o assistente | `Home`, `Header`, `AssistantWidget` |
| 8 | Estética e design minimalista | Banner grande só na vitrine; páginas com apenas o que importa; paleta neutra com um único destaque | `Header` (`showHero`), `ProductPage` |
| 9 | Ajudar a reconhecer, diagnosticar e corrigir erros | Busca sem resultado sugere outras formas de descrever; erro da busca e do assistente oferece "Tentar novamente"; falha de rede na página de produto; pedido rejeitado explica o motivo e mantém a sacola; página 404 amigável; produto inexistente com caminho de volta | `Home`, `AssistantWidget`, `ProductPage`, `NotFound`, `CartDrawer` |
| 10 | Ajuda e documentação | Guia de tamanhos na página do produto; assistente que responde sobre trocas, prazos e tamanhos; aviso de que textos são gerados por IA; página "Como Fiz" | `ProductPage`, `AssistantWidget`, `ComoFiz` |

## Pontos ainda fracos

- Sem login, não há tela "Entrar / Criar conta" para avaliar o equilíbrio entre as duas ações.
- Acessibilidade: há rótulos (`aria-label`), papéis (`role`) e foco no campo do assistente, mas não houve auditoria com leitor de tela
  nem verificação formal de contraste.
- O guia de tamanhos é um texto genérico; uma tabela de medidas por peça seria melhor (depende de dados reais da loja).
