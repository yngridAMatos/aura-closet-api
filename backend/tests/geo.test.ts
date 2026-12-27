import { describe, expect, it } from 'vitest';
import {
  aplicarShell,
  renderCatalogFeed,
  renderHomePage,
  renderLlmsTxt,
  renderProductPage,
  renderRobots,
  renderSitemap,
} from '../src/geo/render';

// GEO: o que um agente de IA (ou um rastreador sem JavaScript) enxerga. Preço, disponibilidade e escaping.

const SHELL =
  '<!doctype html>\n<html lang="en">\n<head>\n<meta charset="UTF-8" />\n<meta name="description" content="velha" />\n<title>Aura Closet</title>\n' +
  '<script type="module" crossorigin src="/assets/index-AAA.js"></script>\n</head>\n<body>\n<div id="root"></div>\n</body>\n</html>';
const SITE = 'https://d111.cloudfront.net';
const ctx = { siteUrl: SITE, shellHtml: SHELL, generatedAt: '2026-12-22T20:00:00.000Z' };

const emEstoque = {
  id: 1, nome: 'Conjunto "Giz" <b>', categoria: 'conjuntos', preco: 450, imagem: '/assets/img/a.webp', descricao: 'Colete & saia midi.',
  estoque: { M: 2, G: 0 }, descricaoDetalhada: 'Peça elegante </script><script>alert(1)</script> para ocasiões.',
  tagsEstilo: ['elegante'], ocasioes: ['jantar'], dicasCombinacao: ['Sandália'],
};
const esgotado = { id: 2, nome: 'Vestido Esgotado', categoria: 'vestidos', preco: 300.5, imagem: '/assets/img/b.webp', descricao: 'Vestido longo.', estoque: { M: 0 } };

const jsonLd = (html: string) =>
  [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => JSON.parse(m[1]));

describe('página de produto', () => {
  const html = renderProductPage(ctx, emEstoque);
  const [produto, trilha] = jsonLd(html);

  it('mantém os scripts do app e define idioma, título, canonical e Open Graph', () => {
    expect(html).toContain('<html lang="pt-BR"');
    expect(html).toContain('src="/assets/index-AAA.js"');
    expect(html.match(/<title>/g)?.length).toBe(1);
    expect(html).not.toContain('content="velha"');
    expect(html).toContain('rel="canonical" href="https://d111.cloudfront.net/produto/1.html"');
    expect(html).toContain('property="og:image" content="https://d111.cloudfront.net/assets/img/a.webp"');
    expect(html).toContain('property="og:type" content="product"');
  });

  it('JSON-LD: Product com preço em BRL e disponibilidade', () => {
    expect(produto['@type']).toBe('Product');
    expect(produto.offers.priceCurrency).toBe('BRL');
    expect(produto.offers.price).toBe('450.00');
    expect(produto.offers.availability).toBe('https://schema.org/InStock');
    expect(produto.additionalProperty[0].value).toBe('M'); // G sem estoque
    expect(trilha['@type']).toBe('BreadcrumbList');
  });

  it('o preço visível é o mesmo do JSON-LD (sem divergência para o agente de IA)', () => {
    expect(html).toContain('R$ 450,00');
  });

  it('avisa as últimas unidades na página', () => {
    expect(html).toContain('Últimas unidades: M (2).');
  });

  it('o conteúdo aparece sem JavaScript, escapado e sem permitir injeção', () => {
    expect(html).toContain('<div id="root">');
    expect(html).toContain('<h1>Conjunto &quot;Giz&quot; &lt;b&gt;</h1>');
    expect(html).not.toContain('<script>alert(1)');
    expect(html).toContain('gerado por inteligência artificial');
  });

  it('peça esgotada: OutOfStock no JSON-LD e aviso na página', () => {
    const h = renderProductPage(ctx, esgotado);
    const [p] = jsonLd(h);
    expect(p.offers.availability).toBe('https://schema.org/OutOfStock');
    expect(p.offers.price).toBe('300.50');
    expect(h).toContain('Indisponível no momento');
    expect(h).toContain('R$ 300,50');
  });
});

describe('home', () => {
  const html = renderHomePage(ctx, [emEstoque, esgotado]);

  it('traz loja, site, lista de produtos e FAQ como dados estruturados', () => {
    expect(jsonLd(html).map((x) => x['@type'])).toEqual(['OnlineStore', 'WebSite', 'ItemList', 'FAQPage']);
    expect(jsonLd(html)[2].numberOfItems).toBe(2);
  });

  it('lista os produtos com links para as páginas estáticas e avisa quem está sem JavaScript', () => {
    expect(html).toContain('href="/produto/1.html"');
    expect(html).toContain('href="/produto/2.html"');
    expect(html).toContain('<noscript>');
  });
});

describe('arquivos para rastreadores e agentes', () => {
  it('robots.txt libera agentes de IA, bloqueia /api/ e aponta o sitemap', () => {
    const robots = renderRobots(SITE);
    for (const agente of ['GPTBot', 'ClaudeBot', 'PerplexityBot', 'Google-Extended']) {
      expect(robots).toContain(`User-agent: ${agente}`);
    }
    expect(robots).toContain('Disallow: /api/');
    expect(robots).toContain('Sitemap: https://d111.cloudfront.net/sitemap.xml');
  });

  it('sitemap.xml lista a home e cada produto', () => {
    const xml = renderSitemap(SITE, [emEstoque, esgotado], ctx.generatedAt);
    expect(xml).toContain('<loc>https://d111.cloudfront.net/produto/2.html</loc>');
    expect(xml).toContain('<lastmod>2026-12-22</lastmod>');
  });

  it('llms.txt resume a loja, o catálogo com preços e as políticas', () => {
    const txt = renderLlmsTxt(SITE, [emEstoque, esgotado]);
    expect(txt.startsWith('# Aura Closet')).toBe(true);
    expect(txt).toContain('R$ 450,00');
    expect(txt).toContain('catalogo.json');
    expect(txt).toContain('Trocas e devoluções');
  });

  it('feed JSON traz preço numérico e disponibilidade', () => {
    const feed = renderCatalogFeed(SITE, [emEstoque, esgotado], ctx.generatedAt);
    expect(feed.moeda).toBe('BRL');
    expect(feed.produtos.map((p) => [p.preco, p.disponibilidade])).toEqual([[450, 'InStock'], [300.5, 'OutOfStock']]);
  });

  it('recusa um modelo de página inesperado em vez de publicar HTML quebrado', () => {
    expect(() =>
      aplicarShell('<html><head></head><body></body></html>', { titulo: 't', descricao: 'd', canonical: 'c', ogType: 'website', jsonLd: [], corpo: '' }),
    ).toThrow();
  });
});
