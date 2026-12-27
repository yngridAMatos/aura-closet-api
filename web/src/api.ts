import type { Product } from './types.ts';

export type OrderStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'FAILED';

export interface OrderRequest {
  cliente: { nome: string; telefone?: string };
  itens: { id: number; tamanho: string; quantidade: number }[];
}

export interface CreatedOrder {
  orderId: string;
  status: OrderStatus;
  total: number;
}

export interface OrderView {
  orderId: string;
  status: OrderStatus;
  total: number;
  motivo?: string;
}

export interface SearchResponse {
  query: string;
  total: number;
  resultados: (Product & { score: number })[];
}

export interface AssistantMessage {
  papel: 'user' | 'assistant';
  texto: string;
}

export interface AssistantFonte {
  tipo: 'produto' | 'politica';
  id: string;
  titulo: string;
}

export interface AssistantAnswer {
  resposta: string;
  fontes: AssistantFonte[];
  fundamentada: boolean;
  geradoPorIA: boolean;
}

// Mesma origem do site: o CloudFront encaminha /api/* para o API Gateway (sem CORS).
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, init);
  const data: unknown = await res.json().catch(() => null);
  if (!res.ok) {
    const erro = (data as { erro?: string } | null)?.erro;
    throw new Error(erro ?? `Erro ${res.status}`);
  }
  return data as T;
}

const postJson = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const fetchProducts = () => request<Product[]>('/api/products');

export const createOrder = (order: OrderRequest) => request<CreatedOrder>('/api/orders', postJson(order));

export const getOrder = (orderId: string) => request<OrderView>(`/api/orders/${orderId}`);

/** Busca semântica. A consulta vai normalizada (minúsculas) para aproveitar o cache do CloudFront. */
export const searchProducts = (q: string) =>
  request<SearchResponse>(`/api/search?q=${encodeURIComponent(q.trim().toLowerCase())}`);

export const askAssistant = (pergunta: string, historico: AssistantMessage[]) =>
  request<AssistantAnswer>('/api/assistant', postJson({ pergunta, historico }));
