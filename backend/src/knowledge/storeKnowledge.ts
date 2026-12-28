// BASE DE CONHECIMENTO DA LOJA (usada pelo assistente RAG).
//
// ATENÇÃO: o assistente responde SOMENTE com base nestes textos e nos dados do catálogo.

export interface KbDoc {
  id: string;
  titulo: string;
  texto: string;
}

export const KNOWLEDGE_DOCS: KbDoc[] = [
  {
    id: 'sobre-a-loja',
    titulo: 'Sobre a Aura Closet',
    texto:
      'A Aura Closet é uma loja online de moda feminina com vestidos e conjuntos, de identidade própria. ' +
      'No site você pode navegar pela vitrine, filtrar por categoria, usar a busca inteligente (descreva o que procura com suas palavras) ' +
      'e conversar com a assistente virtual. As descrições complementares das peças (estilo, ocasiões de uso e dicas de combinação) ' +
      'são geradas por inteligência artificial para ajudar na escolha e não substituem as informações oficiais da loja. ' +
      'Para qualquer dúvida que o site não responda, o atendimento é feito diretamente com a loja pelo WhatsApp.',
  },
  {
    id: 'como-funciona-pedido',
    titulo: 'Como funciona o pedido',
    texto:
      'O pedido é feito em quatro etapas. 1) A cliente escolhe a peça e o tamanho e clica em "Eu quero", que coloca a peça na sacola. ' +
      '2) Na sacola, informa o nome (o telefone é opcional) e clica em "Finalizar pedido". ' +
      '3) O sistema confere o estoque e confirma o pedido em poucos segundos. Se algum item estiver sem estoque, o pedido não é confirmado, ' +
      'nada é descontado do estoque e a sacola é mantida para a cliente ajustar. ' +
      '4) Com o pedido confirmado, aparece o botão para enviar o pedido pelo WhatsApp, e é por lá que a loja combina pagamento e entrega. ' +
      'O site não processa pagamentos. Os preços e os tamanhos disponíveis mostrados no site são os valores válidos no momento do pedido.',
  },
  {
    id: 'guia-de-tamanhos',
    titulo: 'Guia de tamanhos',
    texto:
      'A loja trabalha com os tamanhos PP, P, M, G e GG, conforme a disponibilidade de cada peça: cada produto mostra apenas os tamanhos ' +
      'que estão disponíveis no momento. As medidas exatas podem variar de uma peça para outra, de acordo com a modelagem. ' +
      'Em caso de dúvida entre dois tamanhos, a recomendação é perguntar à loja pelo WhatsApp antes de comprar, informando as medidas de busto, ' +
      'cintura e quadril. Para se medir: busto na parte mais larga do peito, cintura na parte mais fina do tronco e quadril na parte mais larga, ' +
      'com a fita métrica justa ao corpo, sem apertar.',
  },
  {
    id: 'trocas-e-devolucoes',
    titulo: 'Trocas e devoluções',
    texto:
      'Em compras pela internet, a cliente pode desistir em até 7 dias corridos depois de receber a peça, sem precisar justificar. ' +
      'Nesse caso, o valor pago, incluindo o frete, é devolvido, e a loja arca com o frete da devolução. ' +
      'Se a peça apresentar defeito, a cliente pode reclamar em até 90 dias após o recebimento. ' +
      'A troca por outro tamanho ou modelo, sem defeito, depende das condições da loja e da disponibilidade em estoque. ' +
      'Para solicitar, a cliente deve falar com a loja pelo WhatsApp informando o número do pedido.',
  },
  {
    id: 'prazos-e-envio',
    titulo: 'Prazos e envio',
    texto:
      'O site não calcula frete nem prazo de entrega automaticamente. Depois que o pedido é confirmado, a loja combina com a cliente pelo WhatsApp ' +
      'o valor e o prazo do envio, de acordo com o endereço de entrega, junto com a forma de pagamento.',
  },
];
