// Vetores são guardados no DynamoDB como binário (Float32): 512 dimensões = 2 KB por item,
// contra ~10 KB se fossem uma lista de números. Isso reduz custo de leitura da busca.

export function encodeVector(v: number[]): Uint8Array {
  return new Uint8Array(new Float32Array(v).buffer);
}

export function decodeVector(bytes: Uint8Array): number[] {
  // Copia para um buffer alinhado: o Uint8Array vindo do SDK pode ter byteOffset arbitrário.
  const copia = Uint8Array.from(bytes);
  return Array.from(new Float32Array(copia.buffer, 0, copia.byteLength / 4));
}

export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) throw new Error(`Vetores com dimensões diferentes: ${a.length} e ${b.length}`);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  if (na === 0 || nb === 0) return 0;
  return dot / (Math.sqrt(na) * Math.sqrt(nb));
}
