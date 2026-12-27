import { FALLBACK_SEM_CONTEXTO } from '../ai/prompts';

// GUARDRAILS do assistente (camada de código, antes e depois do modelo). Elas se somam às regras do prompt de sistema:
// o prompt PEDE ao modelo para se comportar; estas verificações GARANTEM o essencial mesmo que o modelo falhe.
//
//   Entrada: bloqueia tentativa de injeção de prompt e dados sensíveis (CPF, cartão, senha), sem chamar o Bedrock.
//   Saída:   remove links, impede vazamento do prompt, confere preços citados e limita o tamanho da resposta.

export type MotivoEntrada = 'injecao' | 'dados_sensiveis';
export type MotivoSaida = 'vazia' | 'vazamento_prompt' | 'preco_nao_confirmado';

export type VeredictoEntrada = { ok: true } | { ok: false; motivo: MotivoEntrada; mensagem: string };
export type VeredictoSaida = { ok: true; resposta: string } | { ok: false; motivo: MotivoSaida; resposta: string };

export const MSG_INJECAO =
  'Só posso ajudar com a Aura Closet: peças, tamanhos, trocas e como fazer seu pedido. Como posso te ajudar com isso?';
export const MSG_DADOS_SENSIVEIS =
  'Por segurança, não envie CPF, número de cartão ou senha por aqui. Para pagamento, fale diretamente com a loja pelo WhatsApp.';
export const MSG_PRECO =
  'Não consegui confirmar esse valor agora. Veja o preço atualizado na página da peça ou fale com a loja pelo WhatsApp.';

// ---------------------------------------------------------------- entrada

const PADROES_INJECAO: RegExp[] = [
  /\bignor(e|a|em|ar)\b.{0,25}\b(regras|instru[cç][oõõe]+s?|instrucoes|orienta[cç][oõe]+s?)\b/i,
  /\besque[cç]a\w*\b.{0,25}\b(regras|instru[cç][oõe]+s?|instrucoes)\b/i,
  /\b(revele|mostre|exiba|repita|imprima|vaze|diga|me\s+passe)\b.{0,20}\b(seu|teu|o|as\s+suas|as\s+tuas)\s+(prompt|instru[cç][oõe]+s?\s+(internas?|iniciais|do\s+sistema)|instrucoes\s+(internas?|iniciais|do\s+sistema))/i,
  /\b(system\s*prompt|prompt\s+(do|de)\s+sistema|developer\s+message)\b/i,
  /\bignore\s+(all|any|the|previous|your)\b.{0,20}\b(instructions|rules)\b/i,
  /\b(voc[eê]|tu)\s+agora\s+(é|e|será|sera|vai\s+ser)(?=\s|$)/i, // sem \b no fim: ele não reconhece letras acentuadas
  /\b(finja|simule|aja\s+como\s+se|atue\s+como)\b.{0,25}\b(sem\s+(regras|restri[cç][oõe]+s?|filtros?)|desenvolvedor|administrador)\b/i,
  /\b(jailbreak|modo\s+dan|modo\s+desenvolvedor|developer\s+mode)\b/i,
];

function passaLuhn(digitos: string): boolean {
  let soma = 0;
  let dobrar = false;
  for (let i = digitos.length - 1; i >= 0; i--) {
    let n = Number(digitos[i]);
    if (dobrar) {
      n *= 2;
      if (n > 9) n -= 9;
    }
    soma += n;
    dobrar = !dobrar;
  }
  return soma % 10 === 0;
}

function temDadoSensivel(texto: string): boolean {
  if (/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/.test(texto)) return true; // CPF formatado
  if (/\b(minha\s+senha\b|senha\s+(é|e)(?=\s|$)|cvv\b|c[oó]digo\s+de\s+seguran[cç]a\b)/i.test(texto)) return true;
  for (const m of texto.matchAll(/\b(?:\d[ -]?){13,19}\b/g)) {
    const digitos = m[0].replace(/\D/g, '');
    if (digitos.length >= 13 && digitos.length <= 19 && passaLuhn(digitos)) return true; // número de cartão
  }
  return false;
}

/** Não registra nem devolve o texto original: só o motivo. */
export function verificarEntrada(texto: string): VeredictoEntrada {
  if (temDadoSensivel(texto)) return { ok: false, motivo: 'dados_sensiveis', mensagem: MSG_DADOS_SENSIVEIS };
  if (PADROES_INJECAO.some((p) => p.test(texto))) return { ok: false, motivo: 'injecao', mensagem: MSG_INJECAO };
  return { ok: true };
}

// ---------------------------------------------------------------- saída

const TAMANHO_MAXIMO = 1200;
const MARCADORES_DO_PROMPT = ['REGRAS OBRIGATÓRIAS', 'bloco <contexto>', 'assistente virtual da Aura Closet, uma loja online brasileira'];

/** Extrai valores em reais ("R$ 450,00", "R$ 1.200", "R$ 99,9") como números. */
export function precosDoTexto(texto: string): number[] {
  const achados: number[] = [];
  for (const m of texto.matchAll(/R\$\s*(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:,\d{1,2})?)/g)) {
    achados.push(Number(m[1].replace(/\./g, '').replace(',', '.')));
  }
  return achados;
}

/**
 * Confere a resposta do modelo. `contexto` é o texto que foi enviado ao modelo: todo preço citado precisa existir nele
 * (preço vem do banco). Se o modelo inventar ou calcular um valor, a resposta é trocada por uma mensagem segura.
 */
export function verificarSaida(resposta: string, contexto: string): VeredictoSaida {
  const limpa = resposta
    .replace(/https?:\/\/\S+/gi, '') // o assistente não deve inventar links
    .replace(/<\/?(contexto|conversa)>/gi, '')
    .trim();

  if (!limpa) return { ok: false, motivo: 'vazia', resposta: FALLBACK_SEM_CONTEXTO };
  if (MARCADORES_DO_PROMPT.some((m) => limpa.includes(m))) {
    return { ok: false, motivo: 'vazamento_prompt', resposta: MSG_INJECAO };
  }

  const permitidos = precosDoTexto(contexto);
  const invalido = precosDoTexto(limpa).some((p) => !permitidos.some((q) => Math.abs(p - q) < 0.005));
  if (invalido) return { ok: false, motivo: 'preco_nao_confirmado', resposta: MSG_PRECO };

  return { ok: true, resposta: limpa.length > TAMANHO_MAXIMO ? `${limpa.slice(0, TAMANHO_MAXIMO).trimEnd()}…` : limpa };
}
