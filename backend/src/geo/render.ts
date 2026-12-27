// GEO (Generative Engine Optimization): páginas HTML estáticas com dados estruturados (JSON-LD), robots.txt, sitemap,
// llms.txt e um feed JSON do catálogo. Tudo é gerado a partir do MESMO dado do banco que alimenta a API e o assistente,
// para que preço e disponibilidade nunca divirjam entre a página, o JSON-LD e o que o agente de IA responde.
import { KNOWLEDGE_DOCS } from '../knowledge/storeKnowledge';
import { toPublicProduct, type ProductRecord } from '../lib/types';

export const STORE_NAME = 'Aura Closet';
export const STORE_DESCRIPTION =
  'Loja online brasileira de moda feminina com vestidos e conjuntos de identidade própria. Atendimento e fechamento do pedido pelo WhatsApp.';

export interface GeoContext {
  /** Endereço público do site, sem barra no final. Ex.: https://dxxxx.cloudfront.net */
  siteUrl: string;
  /** index.html gerado pelo build do front (com os scripts e estilos do app). */
  shellHtml: string;
  /** Data/hora da geração (ISO). */
  generatedAt: string;
}

// ---------------------------------------------------------------- utilidades

export function esc(valor: string): string {
  return valor
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** JSON-LD seguro para ficar dentro de <script>: impede que um texto feche a tag. */
export function jsonLdScript(dados: unknown): string {
  const json = JSON.stringify(dados).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026');
  return `<script type="application/ld+json">${json}</script>`;
}

export const brl = (v: number) => `R$ ${v.toFixed(2).replace('.', ',')}`;

export function absoluteUrl(siteUrl: string, caminho: string): string {
  if (/^https?:\/\//i.test(caminho)) return caminho;
  return `${siteUrl}${caminho.startsWith('/') ? '' : '/'}${caminho}`;
}

/**
 * Páginas de produto usam a extensão .html de propósito: a função do CloudFront reescreve para /index.html qualquer
 * caminho SEM ponto (regra do app React). Com .html o arquivo estático chega aos rastreadores e agentes de IA.
 */
export const productPath = (id: number) => `/produto/${id}.html`;
export const productKey = (id: number) => `produto/${id}.html`;

const cortar = (texto: string, max: number) => (texto.length <= max ? texto : `${texto.slice(0, max - 1).trimEnd()}…`);

function tamanhosDisponiveis(p: ProductRecord): string[] {
  return toPublicProduct(p).tamanhos;
}

const emEstoque = (p: ProductRecord) => tamanhosDisponiveis(p).length > 0;

// ---------------------------------------------------------------- dados estruturados

/** Marcas presentes no nome da peça no catálogo. */
const MARCAS = ['Bana Bana', 'Cactus', 'Lança Perfume', 'Acostamento'];

/** Atributos da ficha técnica por id. Só entra o que está escrito na descrição oficial. */
const FICHA: Record<number, { material?: string; usoIndicado?: string }> = {
  7: { material: 'Cotton', usoIndicado: 'Eventos sofisticados' },
};

export function productJsonLd(siteUrl: string, p: ProductRecord) {
  const pub = toPublicProduct(p);
  const url = absoluteUrl(siteUrl, productPath(p.id));
  return {
    '@context': 'https://schema.org',
    '@type': 'Product',
    '@id': `${url}#product`,
    name: p.nome,
    sku: String(p.id),
    category: p.categoria,
    // Só a descrição oficial: texto gerado por IA não entra nos dados estruturados.
    description: p.descricao,
    image: [absoluteUrl(siteUrl, p.imagem)],
    url,
    brand: { '@type': 'Brand', name: MARCAS.find((m) => p.nome.includes(m)) ?? STORE_NAME },
    additionalProperty: [
      { '@type': 'PropertyValue', name: 'Tamanhos disponíveis', value: pub.tamanhos.join(', ') || 'Indisponível' },
      ...(FICHA[p.id]?.material ? [{ '@type': 'PropertyValue', name: 'Material', value: FICHA[p.id].material }] : []),
      ...(FICHA[p.id]?.usoIndicado ? [{ '@type': 'PropertyValue', name: 'Uso indicado', value: FICHA[p.id].usoIndicado }] : []),
    ],
    offers: {
      '@type': 'Offer',
      url,
      priceCurrency: 'BRL',
      price: p.preco.toFixed(2),
      availability: emEstoque(p) ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
      itemCondition: 'https://schema.org/NewCondition',
      seller: { '@type': 'Organization', name: STORE_NAME },
    },
  };
}

function homeJsonLd(siteUrl: string, produtos: ProductRecord[]) {
  return [
    {
      '@context': 'https://schema.org',
      '@type': 'OnlineStore',
      name: STORE_NAME,
      url: siteUrl,
      description: STORE_DESCRIPTION,
      logo: absoluteUrl(siteUrl, '/favicon.svg'),
      areaServed: 'BR',
      availableLanguage: 'pt-BR',
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: STORE_NAME,
      url: siteUrl,
      inLanguage: 'pt-BR',
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: 'Catálogo Aura Closet',
      numberOfItems: produtos.length,
      itemListElement: produtos.map((p, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        url: absoluteUrl(siteUrl, productPath(p.id)),
        name: p.nome,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: KNOWLEDGE_DOCS.map((d) => ({
        '@type': 'Question',
        name: d.titulo,
        acceptedAnswer: { '@type': 'Answer', text: d.texto },
      })),
    },
  ];
}

function breadcrumbJsonLd(siteUrl: string, p: ProductRecord) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'Vitrine', item: `${siteUrl}/` },
      { '@type': 'ListItem', position: 2, name: p.nome, item: absoluteUrl(siteUrl, productPath(p.id)) },
    ],
  };
}

// ---------------------------------------------------------------- montagem do HTML

const STATIC_CSS = `
<style>
  #root .geo{max-width:960px;margin:0 auto;padding:24px;font-family:system-ui,-apple-system,"Segoe UI",sans-serif;color:#111;line-height:1.5}
  #root .geo h1{font-size:1.6rem;letter-spacing:.08em;text-transform:uppercase;font-weight:300;margin:0 0 .5rem}
  #root .geo h2{font-size:1rem;letter-spacing:.06em;text-transform:uppercase;margin:2rem 0 .75rem}
  #root .geo a{color:#8c4a56}
  #root .geo img{max-width:100%;height:auto;background:#f5f5f5}
  #root .geo ul{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(220px,1fr));gap:24px}
  #root .geo .preco{font-weight:600}
  #root .geo .nota{font-size:.75rem;color:#666}
</style>`;

interface Pagina {
  titulo: string;
  descricao: string;
  canonical: string;
  ogImage?: string;
  ogType: 'website' | 'product';
  jsonLd: unknown[];
  corpo: string;
}

/** Injeta título, metadados, Open Graph, JSON-LD e o conteúdo estático no index.html gerado pelo build do front. */
export function aplicarShell(shell: string, pagina: Pagina): string {
  if (!shell.includes('<div id="root"></div>')) {
    throw new Error('app-shell.html inesperado: não encontrei <div id="root"></div>.');
  }
  if (!shell.includes('</head>')) throw new Error('app-shell.html inesperado: não encontrei </head>.');

  const descricao = cortar(pagina.descricao, 300);
  const cabecalho = [
    `<title>${esc(pagina.titulo)}</title>`,
    `<meta name="description" content="${esc(descricao)}" />`,
    `<link rel="canonical" href="${esc(pagina.canonical)}" />`,
    `<meta property="og:site_name" content="${STORE_NAME}" />`,
    `<meta property="og:locale" content="pt_BR" />`,
    `<meta property="og:type" content="${pagina.ogType}" />`,
    `<meta property="og:title" content="${esc(pagina.titulo)}" />`,
    `<meta property="og:description" content="${esc(descricao)}" />`,
    `<meta property="og:url" content="${esc(pagina.canonical)}" />`,
    ...(pagina.ogImage
      ? [
          `<meta property="og:image" content="${esc(pagina.ogImage)}" />`,
          `<meta name="twitter:card" content="summary_large_image" />`,
          `<meta name="twitter:image" content="${esc(pagina.ogImage)}" />`,
        ]
      : [`<meta name="twitter:card" content="summary" />`]),
    `<meta name="twitter:title" content="${esc(pagina.titulo)}" />`,
    `<meta name="twitter:description" content="${esc(descricao)}" />`,
    ...pagina.jsonLd.map(jsonLdScript),
    STATIC_CSS,
  ].join('\n    ');

  return shell
    .replace(/<html lang="[^"]*"/, '<html lang="pt-BR"')
    .replace(/<title>[\s\S]*?<\/title>/i, '')
    .replace(/<meta\s+name="description"[^>]*>/i, '')
    .replace('</head>', () => `    ${cabecalho}\n  </head>`)
    .replace('<div id="root"></div>', () => `<div id="root">${pagina.corpo}</div>`);
}

function blocoEnriquecido(p: ProductRecord): string {
  if (!p.descricaoDetalhada && !p.tagsEstilo?.length && !p.ocasioes?.length && !p.dicasCombinacao?.length) return '';
  return `
    <section aria-label="Detalhes complementares">
      <h2>Para se inspirar</h2>
      ${p.descricaoDetalhada ? `<p>${esc(p.descricaoDetalhada)}</p>` : ''}
      ${p.tagsEstilo?.length ? `<p><strong>Estilo:</strong> ${esc(p.tagsEstilo.join(', '))}.</p>` : ''}
      ${p.ocasioes?.length ? `<p><strong>Ocasiões:</strong> ${esc(p.ocasioes.join(', '))}.</p>` : ''}
      ${p.dicasCombinacao?.length ? `<p><strong>Como combinar:</strong></p><ul style="display:block">${p.dicasCombinacao.map((d) => `<li>${esc(d)}</li>`).join('')}</ul>` : ''}
      <p class="nota">Texto complementar gerado por inteligência artificial para ajudar na escolha. A descrição oficial da peça é a que aparece acima.</p>
    </section>`;
}

export function renderProductPage(ctx: GeoContext, p: ProductRecord): string {
  const tamanhos = tamanhosDisponiveis(p);
  const ultimas = toPublicProduct(p).ultimasUnidades;
  const avisoUltimas = ultimas
    ? ` Últimas unidades: ${Object.entries(ultimas).map(([tam, qtd]) => `${tam} (${qtd})`).join(', ')}.`
    : '';
  const disponibilidade = tamanhos.length
    ? `Em estoque. Tamanhos disponíveis: ${tamanhos.join(', ')}.${avisoUltimas}`
    : 'Indisponível no momento.';
  const corpo = `
  <main class="geo">
    <nav><a href="/">← Voltar para a vitrine</a></nav>
    <article>
      <h1>${esc(p.nome)}</h1>
      <p class="nota">${esc(p.categoria)}</p>
      <img src="${esc(p.imagem)}" alt="${esc(p.nome)}" width="480" />
      <p class="preco">${brl(p.preco)}</p>
      <p>${esc(disponibilidade)}</p>
      <p>${esc(p.descricao)}</p>
      ${blocoEnriquecido(p)}
      <noscript><p>Para adicionar à sacola é preciso ativar o JavaScript do navegador, ou falar com a loja pelo WhatsApp.</p></noscript>
    </article>
  </main>`;
  return aplicarShell(ctx.shellHtml, {
    titulo: `${p.nome} | ${STORE_NAME}`,
    descricao: `${p.nome}: ${p.descricao} ${brl(p.preco)}. ${disponibilidade}`,
    canonical: absoluteUrl(ctx.siteUrl, productPath(p.id)),
    ogImage: absoluteUrl(ctx.siteUrl, p.imagem),
    ogType: 'product',
    jsonLd: [productJsonLd(ctx.siteUrl, p), breadcrumbJsonLd(ctx.siteUrl, p)],
    corpo,
  });
}

export function renderHomePage(ctx: GeoContext, produtos: ProductRecord[]): string {
  const itens = produtos
    .map(
      (p) => `
      <li>
        <a href="${productPath(p.id)}"><img src="${esc(p.imagem)}" alt="${esc(p.nome)}" width="240" loading="lazy" /></a>
        <h3><a href="${productPath(p.id)}">${esc(p.nome)}</a></h3>
        <p class="preco">${brl(p.preco)}</p>
        <p class="nota">${esc(emEstoque(p) ? `Tamanhos: ${tamanhosDisponiveis(p).join(', ')}` : 'Indisponível no momento')}</p>
        <p>${esc(p.descricao)}</p>
      </li>`,
    )
    .join('');
  const faq = KNOWLEDGE_DOCS.map((d) => `<details><summary>${esc(d.titulo)}</summary><p>${esc(d.texto)}</p></details>`).join('');
  const corpo = `
  <main class="geo">
    <h1>${STORE_NAME}</h1>
    <p>${esc(STORE_DESCRIPTION)}</p>
    <section aria-label="Catálogo">
      <h2>Catálogo</h2>
      <ul>${itens}</ul>
    </section>
    <section aria-label="Perguntas frequentes">
      <h2>Perguntas frequentes</h2>
      ${faq}
    </section>
    <noscript><p>Para comprar pelo site é preciso ativar o JavaScript do navegador, ou falar com a loja pelo WhatsApp.</p></noscript>
  </main>`;
  return aplicarShell(ctx.shellHtml, {
    titulo: `${STORE_NAME} | Vestidos e conjuntos femininos`,
    descricao: STORE_DESCRIPTION,
    canonical: `${ctx.siteUrl}/`,
    ogImage: produtos[0] ? absoluteUrl(ctx.siteUrl, produtos[0].imagem) : undefined,
    ogType: 'website',
    jsonLd: homeJsonLd(ctx.siteUrl, produtos),
    corpo,
  });
}

// ---------------------------------------------------------------- arquivos para rastreadores e agentes

// Busca e consultas feitas a pedido de uma pessoa entram; coleta para treino de modelos não.
const AGENTES_DE_BUSCA = ['OAI-SearchBot', 'ChatGPT-User', 'Claude-User', 'Claude-SearchBot', 'PerplexityBot'];
const AGENTES_DE_TREINO = ['GPTBot', 'ClaudeBot', 'Google-Extended', 'Applebot-Extended', 'CCBot'];

export function renderRobots(siteUrl: string): string {
  const linhas = [`# ${STORE_NAME}: aberta a busca e assistentes de IA, fechada para treino de modelos.`, 'User-agent: *', 'Allow: /', 'Disallow: /api/', ''];
  for (const agente of AGENTES_DE_BUSCA) linhas.push(`User-agent: ${agente}`, 'Allow: /', 'Disallow: /api/', '');
  for (const agente of AGENTES_DE_TREINO) linhas.push(`User-agent: ${agente}`, 'Disallow: /', '');
  linhas.push(`Sitemap: ${siteUrl}/sitemap.xml`, '');
  return linhas.join('\n');
}

export function renderSitemap(siteUrl: string, produtos: ProductRecord[], lastmod: string): string {
  const dia = lastmod.slice(0, 10);
  const urls = [
    { loc: `${siteUrl}/`, prioridade: '1.0' },
    ...produtos.map((p) => ({ loc: absoluteUrl(siteUrl, productPath(p.id)), prioridade: '0.8' })),
  ];
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    ...urls.map((u) => `  <url><loc>${esc(u.loc)}</loc><lastmod>${dia}</lastmod><priority>${u.prioridade}</priority></url>`),
    '</urlset>',
    '',
  ].join('\n');
}

export function renderLlmsTxt(siteUrl: string, produtos: ProductRecord[]): string {
  const linhas = [
    `# ${STORE_NAME}`,
    '',
    `> ${STORE_DESCRIPTION}`,
    '',
    'Preços em reais (BRL). Preço e disponibilidade abaixo são os mesmos exibidos no site e no JSON-LD de cada página.',
    '',
    '## Catálogo',
    ...produtos.map((p) => {
      const tam = tamanhosDisponiveis(p);
      return `- [${p.nome}](${absoluteUrl(siteUrl, productPath(p.id))}): ${p.descricao} ${brl(p.preco)}. ${tam.length ? `Tamanhos: ${tam.join(', ')}.` : 'Indisponível no momento.'}`;
    }),
    '',
    '## Políticas e atendimento',
    ...KNOWLEDGE_DOCS.map((d) => `- **${d.titulo}**: ${d.texto}`),
    '',
    '## Dados estruturados',
    `- [Feed JSON do catálogo](${siteUrl}/catalogo.json)`,
    `- [Sitemap](${siteUrl}/sitemap.xml)`,
    '',
  ];
  return linhas.join('\n');
}

export function renderCatalogFeed(siteUrl: string, produtos: ProductRecord[], generatedAt: string) {
  return {
    loja: STORE_NAME,
    moeda: 'BRL',
    atualizadoEm: generatedAt,
    produtos: produtos.map((p) => {
      const tam = tamanhosDisponiveis(p);
      return {
        id: p.id,
        nome: p.nome,
        categoria: p.categoria,
        preco: Number(p.preco.toFixed(2)),
        disponibilidade: tam.length ? 'InStock' : 'OutOfStock',
        tamanhosDisponiveis: tam,
        url: absoluteUrl(siteUrl, productPath(p.id)),
        imagem: absoluteUrl(siteUrl, p.imagem),
        descricao: p.descricao,
        descricaoComplementarGeradaPorIA: p.descricaoDetalhada ?? null,
        tags: p.tagsEstilo ?? [],
        ocasioes: p.ocasioes ?? [],
      };
    }),
  };
}
