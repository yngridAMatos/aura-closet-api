/** Monta eventos mínimos do API Gateway e do SQS para chamar os handlers nos testes. */
export function apiEvent(opts: { body?: unknown; rawBody?: string; pathParameters?: Record<string, string>; query?: Record<string, string> } = {}): any {
  return {
    body: opts.rawBody ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)),
    pathParameters: opts.pathParameters,
    queryStringParameters: opts.query,
  };
}

/** Evento do EventBridge entregue pela fila SQS: o corpo da mensagem é o envelope do evento. */
export function sqsEvent(mensagens: { messageId: string; detailType: string; detail: unknown }[]): any {
  return {
    Records: mensagens.map((m) => ({
      messageId: m.messageId,
      body: JSON.stringify({ 'detail-type': m.detailType, source: 'aura.orders', detail: m.detail }),
    })),
  };
}

export const resposta = (r: unknown) => {
  const x = r as { statusCode: number; body: string; headers?: Record<string, string> };
  return { status: x.statusCode, json: x.body ? JSON.parse(x.body) : undefined, headers: x.headers ?? {} };
};
