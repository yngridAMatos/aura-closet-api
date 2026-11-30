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

export const fetchProducts = () => request<Product[]>('/api/products');

export const createOrder = (order: OrderRequest) =>
  request<CreatedOrder>('/api/orders', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(order),
  });

export const getOrder = (orderId: string) => request<OrderView>(`/api/orders/${orderId}`);
