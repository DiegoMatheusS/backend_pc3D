type Publicacao = {
  urlOriginal?: unknown;
  codigoMarketplace?: unknown;
  vendedorIdentificador?: unknown;
};

function normalizar(valor: unknown): string {
  return String(valor ?? '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]/gu, '');
}

function urlPublicacao(valor: unknown): URL | null {
  try {
    const url = new URL(String(valor ?? '').trim());
    return ['http:', 'https:'].includes(url.protocol) ? url : null;
  } catch {
    return null;
  }
}

function itemMercadoLivre(url: URL | null): string {
  if (
    !url ||
    !/(^|\.)(mercadolivre\.com(?:\.br)?|mercadolibre\.com)$/iu.test(
      url.hostname,
    )
  )
    return '';
  const parametros = [url.searchParams, new URLSearchParams(url.hash.slice(1))];
  for (const params of parametros) {
    for (const chave of ['item_id', 'wid', 'pdp_filters']) {
      for (const valor of params.getAll(chave)) {
        const match =
          chave === 'pdp_filters'
            ? /item_id\s*:\s*(MLB-?\d{6,})\b/iu.exec(valor)
            : /\b(MLB-?\d{6,})\b/iu.exec(valor);
        if (match) return normalizar(match[1]);
      }
    }
  }
  // /p/MLB... identifica o catálogo compartilhado, não um anúncio.
  if (/\/p\/MLB\d+/iu.test(url.pathname)) return '';
  return normalizar(/\/(MLB-?\d{6,})(?:[-/]|$)/iu.exec(url.pathname)?.[1]);
}

function codigoNaUrl(url: URL) {
  const host = url.hostname;
  const path = url.pathname;
  if (/(^|\.)(mercadolivre\.com(?:\.br)?|mercadolibre\.com)$/iu.test(host)) {
    const anuncio = itemMercadoLivre(url);
    const catalogo = /\/p\/(MLB\d+)(?:\/|$)/iu.exec(path)?.[1];
    return {
      loja: 'MERCADO_LIVRE',
      tipo: anuncio ? 'ANUNCIO' : 'CATALOGO',
      codigo: anuncio || normalizar(catalogo),
      vendedor: null,
    };
  }

  const lojas = [
    [
      'AMAZON',
      /(^|\.)amazon\.com(?:\.br)?$/iu,
      /\/(?:dp|gp\/(?:product|aw\/d)|product)\/([a-z0-9]{10})(?:\/|$)/iu,
    ],
    [
      'MAGALU',
      /(^|\.)(magazineluiza\.com\.br|magazinevoce\.com\.br|magalu\.com)$/iu,
      /\/p\/([^/]+)/iu,
    ],
    [
      'SHOPEE',
      /(^|\.)shopee\.com\.br$/iu,
      /(?:\/product\/(\d+)\/(\d+)|-i\.(\d+)\.(\d+))(?:\/|$)/iu,
    ],
  ] as const;
  for (const [loja, dominio, padrao] of lojas) {
    if (!dominio.test(host)) continue;
    const match = padrao.exec(path);
    const codigo =
      loja === 'SHOPEE'
        ? match && `${match[1] || match[3]}-${match[2] || match[4]}`
        : match?.[1];
    return {
      loja,
      tipo: 'ANUNCIO',
      codigo: loja === 'SHOPEE' ? (codigo ?? '') : normalizar(codigo),
      vendedor: loja === 'MAGALU' ? url.searchParams.get('seller_id') : null,
    };
  }
  return null;
}

/** Evita usar preços de outro anúncio, inclusive após resolver o link afiliado. */
export function redirecionouParaOutraPublicacao(
  origem: unknown,
  destino: unknown,
): boolean {
  const origemUrl = urlPublicacao(origem);
  const destinoUrl = urlPublicacao(destino);
  if (!origemUrl || !destinoUrl) return false;
  const anterior = codigoNaUrl(origemUrl);
  const novo = codigoNaUrl(destinoUrl);
  if (!anterior?.codigo) return false;
  if (!novo?.codigo || anterior.loja !== novo.loja) return true;
  if (
    anterior.loja === 'AMAZON' &&
    origemUrl.hostname.endsWith('.br') !== destinoUrl.hostname.endsWith('.br')
  )
    return true;
  if (anterior.vendedor && novo.vendedor && anterior.vendedor !== novo.vendedor)
    return true;
  // O catálogo do Mercado Livre pode apontar para um anúncio específico.
  return anterior.tipo === novo.tipo && anterior.codigo !== novo.codigo;
}

export function codigosMarketplaceDivergem(
  salvo: string | null,
  encontrado: string | null,
): boolean {
  if (!salvo || !encontrado || salvo.includes('/')) return false;
  const codigo = /^shopee(?:-(\d+))?-(\d+)$/iu;
  const anterior = codigo.exec(salvo.trim());
  const novo = codigo.exec(encontrado.trim());
  if (anterior?.[1] && novo?.[1] && anterior[1] !== novo[1]) return true;
  return (
    normalizar(anterior?.[2] ?? salvo) !== normalizar(novo?.[2] ?? encontrado)
  );
}

export function mesmaPublicacaoMarketplace(
  atual: Publicacao,
  nova: Publicacao,
): boolean {
  const vendedorAtual = normalizar(atual.vendedorIdentificador);
  const vendedorNovo = normalizar(nova.vendedorIdentificador);
  if (vendedorAtual && vendedorNovo && vendedorAtual !== vendedorNovo)
    return false;

  const urlAtual = urlPublicacao(atual.urlOriginal);
  const urlNova = urlPublicacao(nova.urlOriginal);
  const codigoAtual = normalizar(atual.codigoMarketplace);
  const codigoNovo = normalizar(nova.codigoMarketplace);
  const itemAtual = itemMercadoLivre(urlAtual);
  const itemNovo = itemMercadoLivre(urlNova);
  if (itemAtual || itemNovo) {
    // A identidade específica prevalece sobre URL de catálogo e código legado.
    return Boolean(
      (itemAtual || codigoAtual) &&
      (itemAtual || codigoAtual) === (itemNovo || codigoNovo),
    );
  }
  if (codigoAtual && codigoNovo) return codigoAtual === codigoNovo;
  if (!urlAtual || !urlNova) return false;
  const canonica = (url: URL) =>
    `${url.protocol}//${url.host.toLowerCase()}${url.pathname.replace(/\/+$/u, '') || '/'}`;
  return canonica(urlAtual) === canonica(urlNova);
}
