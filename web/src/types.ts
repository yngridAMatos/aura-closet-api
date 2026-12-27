export interface Product {
  id: number;
  nome: string;
  categoria: 'vestidos' | 'conjuntos';
  tamanhos: string[];
  preco: number;
  imagem: string;
  descricao: string;
  // Campos gerados pelo Amazon Bedrock (opcionais: só existem depois do enriquecimento).
  descricaoDetalhada?: string;
  tagsEstilo?: string[];
  ocasioes?: string[];
  dicasCombinacao?: string[];
  geradoPorIA?: boolean;
  /** Tamanhos com só 1 ou 2 unidades e quantas restam, ex.: { M: 1 }. Só existe quando há algum. */
  ultimasUnidades?: Record<string, number>;
}

export interface CartItem extends Product {
  quantidade: number;
  tamanhoSelecionado:string;
}

export type SmartStatus = 'idle' | 'loading' | 'done' | 'error';
