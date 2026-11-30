export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'FAILED';

/** Item da tabela de produtos. `estoque` guarda a quantidade por tamanho, ex.: { M: 3, G: 1 }. */
export interface ProductRecord {
  id: number;
  nome: string;
  categoria: string;
  preco: number;
  imagem: string;
  descricao: string;
  estoque: Record<string, number>;
}

/** Formato público do produto: igual ao `Product` que o front já usa. */
export interface PublicProduct {
  id: number;
  nome: string;
  categoria: string;
  tamanhos: string[];
  preco: number;
  imagem: string;
  descricao: string;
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
  return {
    id: p.id,
    nome: p.nome,
    categoria: p.categoria,
    tamanhos,
    preco: p.preco,
    imagem: p.imagem,
    descricao: p.descricao,
  };
}
