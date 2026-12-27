// DynamoDB falso, em memória, que entende as expressões usadas por ESTE projeto (não é um DynamoDB completo).
// Serve para testar regras de negócio (preço, estoque, idempotência) sem rede e sem AWS.

type Item = Record<string, any>;

export function conditionalFail(): Error {
  return Object.assign(new Error('The conditional request failed'), { name: 'ConditionalCheckFailedException' });
}

export class FakeDynamo {
  tables: Record<string, Map<unknown, Item>> = {};
  /** Se definido, a próxima TransactWrite falha com este erro (simula queda do serviço). */
  transactError: Error | null = null;
  commands: string[] = [];

  constructor(tableNames: string[]) {
    for (const nome of tableNames) this.tables[nome] = new Map();
  }

  put(table: string, key: unknown, item: Item) {
    this.tables[table].set(key, structuredClone(item));
  }

  get(table: string, key: unknown): Item | undefined {
    return this.tables[table].get(key);
  }

  async send(cmd: { constructor: { name: string }; input: any }): Promise<any> {
    const nome = cmd.constructor.name;
    const input = cmd.input;
    this.commands.push(nome);

    switch (nome) {
      case 'BatchGetCommand': {
        const respostas: Record<string, Item[]> = {};
        for (const [table, req] of Object.entries<any>(input.RequestItems)) {
          respostas[table] = req.Keys.map((k: Item) => this.tables[table].get(Object.values(k)[0])).filter(Boolean).map((i: Item) => structuredClone(i));
        }
        return { Responses: respostas };
      }
      case 'GetCommand': {
        const item = this.tables[input.TableName].get(Object.values<any>(input.Key)[0]);
        return { Item: item ? structuredClone(item) : undefined };
      }
      case 'ScanCommand':
        return { Items: [...this.tables[input.TableName].values()].map((i) => structuredClone(i)) };
      case 'PutCommand': {
        const chave = input.Item.orderId ?? input.Item.id ?? input.Item.docId;
        if (input.ConditionExpression?.includes('attribute_not_exists') && this.tables[input.TableName].has(chave)) throw conditionalFail();
        this.tables[input.TableName].set(chave, structuredClone(input.Item));
        return {};
      }
      case 'UpdateCommand': {
        const key = Object.values<any>(input.Key)[0];
        const v = input.ExpressionAttributeValues ?? {};
        if (':um' in v) {
          // contador (cota diária): ADD #c :um com condição de limite
          const registro = this.tables[input.TableName].get(key) ?? { docId: key };
          if ((registro.contagem ?? 0) >= v[':max']) throw conditionalFail();
          registro.contagem = (registro.contagem ?? 0) + 1;
          this.tables[input.TableName].set(key, registro);
          return {};
        }
        const item = this.tables[input.TableName].get(key);
        if (!item) throw conditionalFail();
        if (input.ConditionExpression?.includes('#s = :pending') && item.status !== v[':pending']) throw conditionalFail();
        if (':failed' in v) item.status = v[':failed'];
        else if (':rejected' in v) Object.assign(item, { status: v[':rejected'], motivo: v[':m'] });
        else throw new Error('UpdateCommand não suportado pelo fake');
        item.updatedAt = v[':now'];
        return {};
      }
      case 'TransactWriteCommand': {
        if (this.transactError) throw this.transactError;
        const itens: any[] = input.TransactItems.map((t: any) => t.Update);
        // 1) avalia TODAS as condições; 2) só então aplica (tudo ou nada, como no DynamoDB)
        const resultados = itens.map((u) => {
          const registro = this.tables[u.TableName].get(Object.values<any>(u.Key)[0]);
          const v = u.ExpressionAttributeValues;
          if (!registro) return false;
          if (u.ConditionExpression.includes('estoque.#t')) return (registro.estoque?.[u.ExpressionAttributeNames['#t']] ?? -1) >= v[':q'];
          return registro.status === v[':pending'];
        });
        if (resultados.some((ok) => !ok)) {
          throw Object.assign(new Error('Transaction cancelled'), {
            name: 'TransactionCanceledException',
            CancellationReasons: resultados.map((ok) => ({ Code: ok ? 'None' : 'ConditionalCheckFailed' })),
          });
        }
        for (const u of itens) {
          const registro = this.tables[u.TableName].get(Object.values<any>(u.Key)[0])!;
          const v = u.ExpressionAttributeValues;
          if (u.ConditionExpression.includes('estoque.#t')) registro.estoque[u.ExpressionAttributeNames['#t']] -= v[':q'];
          else Object.assign(registro, { status: v[':confirmed'], updatedAt: v[':now'] });
        }
        return {};
      }
    }
    throw new Error(`Comando não suportado pelo fake: ${nome}`);
  }
}
