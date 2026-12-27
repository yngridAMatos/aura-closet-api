export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'FAILED';

/** Conteúdo gerado pelo Amazon Bedrock para enriquecer um produto. */
export interface Enriquecimento {
  descricaoDetalhada: string;
  tagsEstilo: string[];
  ocasioes: string[];
  dicasCombinacao: string[];
}

/** Rastreia COMO e QUANDO o enriquecimento foi gerado (transparência e idempotência). */
export interface EnriquecimentoMeta {
  modelo: string;
  versao: number;
  geradoEm: string;
  hashOrigem: string;
}

/** Item da tabela de produtos. `estoque` guarda a quantidade por tamanho, ex.: { M: 3, G: 1 }. */
export interface ProductRecord extends Partial<Enriquecimento> {
  id: number;
  nome: string;
  categoria: string;
  preco: number;
  imagem: string;
  descricao: string;
  estoque: Record<string, number>;
  textoIndexacao?: string;
  enriquecimento?: EnriquecimentoMeta;
}

/** Abaixo ou igual a este número de unidades em um tamanho, a loja avisa "últimas unidades". */
export const LOW_STOCK_LIMIT = 2;

/** Formato público do produto: compatível com o `Product` que o front já usa (campos novos são opcionais). */
export interface PublicProduct extends Partial<Enriquecimento> {
  id: number;
  nome: string;
  categoria: string;
  tamanhos: string[];
  preco: number;
  imagem: string;
  descricao: string;
  /** true quando os textos extras vieram de IA (o front deve sinalizar isso ao cliente). */
  geradoPorIA?: boolean;
  /** Tamanhos com poucas unidades (1 ou 2) e quantas restam, ex.: { M: 1 }. Só existe quando há algum. */
  ultimasUnidades?: Record<string, number>;
}

export interface OrderItemRequest {
  id: number;
  tamanho: string;
  quantidade: number;
}

export interface OrderRequest {
  cliente: { nome: string; telefone?: string };
  itens: OrderItemRequest[];
}

export interface OrderItem extends OrderItemRequest {
  nome: string;
  precoUnitario: number;
}

/** Corpo (detail) do evento OrderCreated publicado no EventBridge. */
export interface OrderCreatedDetail {
  orderId: string;
  cliente: { nome: string; telefone?: string };
  itens: OrderItem[];
  total: number;
}

const SIZE_ORDER = ['PP', 'P', 'M', 'G', 'GG'];

export function toPublicProduct(p: ProductRecord): PublicProduct {
  const tamanhos = Object.entries(p.estoque ?? {})
    .filter(([, qtd]) => qtd > 0)
    .map(([tam]) => tam)
    .sort((a, b) => SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b));
  const ultimas = Object.fromEntries(
    Object.entries(p.estoque ?? {}).filter(([, qtd]) => qtd > 0 && qtd <= LOW_STOCK_LIMIT),
  );
  return {
    id: p.id,
    nome: p.nome,
    categoria: p.categoria,
    tamanhos,
    preco: p.preco,
    imagem: p.imagem,
    descricao: p.descricao,
    descricaoDetalhada: p.descricaoDetalhada,
    tagsEstilo: p.tagsEstilo,
    ocasioes: p.ocasioes,
    dicasCombinacao: p.dicasCombinacao,
    geradoPorIA: p.enriquecimento ? true : undefined,
    ultimasUnidades: Object.keys(ultimas).length > 0 ? ultimas : undefined,
  };
}
