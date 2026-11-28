import {
  mesmaPublicacaoMarketplace,
  redirecionouParaOutraPublicacao,
} from './identidade-publicacao';

describe('identidade em redirecionamentos de ofertas', () => {
  it.each([
    [
      'https://amazon.com.br/dp/B000000001',
      'https://www.amazon.com.br/dp/B000000002',
    ],
    [
      'https://www.amazon.com.br/dp/B000000001',
      'https://www.amazon.com.br/s?k=ssd',
    ],
    [
      'https://www.magazineluiza.com.br/ssd/p/abcd1234/?seller_id=loja1',
      'https://www.magazineluiza.com.br/ssd/p/abcd1234/?seller_id=loja2',
    ],
    [
      'https://shopee.com.br/product/123/456',
      'https://shopee.com.br/SSD-i.123.457',
    ],
    [
      'https://www.mercadolivre.com.br/ssd/p/MLB123456?wid=MLB123457',
      'https://produto.mercadolivre.com.br/MLB-123458-ssd',
    ],
  ])('identifica troca entre %s e %s', (origem, destino) => {
    expect(redirecionouParaOutraPublicacao(origem, destino)).toBe(true);
  });

  it('aceita a mesma publicação com outro formato de URL', () => {
    expect(
      redirecionouParaOutraPublicacao(
        'https://www.amazon.com.br/Produto/dp/B000000001',
        'https://www.amazon.com.br/gp/product/B000000001?tag=afiliado',
      ),
    ).toBe(false);
  });
});

describe('identidade de publicação', () => {
  const catalogo = 'https://www.mercadolivre.com.br/fonte/p/MLB37817321';
  const atual = {
    urlOriginal: `${catalogo}?wid=MLB5953835688`,
    codigoMarketplace: 'MLB37817321',
  };

  it.each([
    '?wid=MLB6740306774',
    '?item_id=MLB6740306774',
    '?pdp_filters=item_id%3AMLB6740306774',
    '#wid=MLB6740306774',
    '#pdp_filters=item_id:MLB6740306774',
  ])('distingue outro anúncio no mesmo catálogo: %s', (params) => {
    expect(
      mesmaPublicacaoMarketplace(atual, {
        ...atual,
        urlOriginal: catalogo + params,
      }),
    ).toBe(false);
  });

  it.each([
    '?item_id=MLB5953835688&utm_source=afiliado',
    '#wid=MLB5953835688',
    '?pdp_filters=item_id:MLB5953835688',
  ])('reconhece reenvio do mesmo anúncio: %s', (params) => {
    expect(
      mesmaPublicacaoMarketplace(atual, {
        urlOriginal: catalogo + params,
        codigoMarketplace: 'MLB5953835688',
      }),
    ).toBe(true);
  });

  it('reconhece anúncio tradicional mesmo quando o título ou domínio muda', () => {
    expect(
      mesmaPublicacaoMarketplace(atual, {
        urlOriginal:
          'https://produto.mercadolivre.com.br/MLB-5953835688-fonte-_JM',
      }),
    ).toBe(true);
  });

  it('não usa catálogo sem anúncio específico para sobrescrever anúncio conhecido', () => {
    expect(
      mesmaPublicacaoMarketplace(atual, {
        urlOriginal: catalogo,
        codigoMarketplace: 'MLB37817321',
      }),
    ).toBe(false);
  });

  it('reconhece código específico salvo mesmo quando a URL antiga não o guardou', () => {
    expect(
      mesmaPublicacaoMarketplace(
        { urlOriginal: catalogo, codigoMarketplace: 'MLB5953835688' },
        atual,
      ),
    ).toBe(true);
  });

  it('distingue vendedores identificados mesmo sem anúncio na URL', () => {
    expect(
      mesmaPublicacaoMarketplace(
        {
          urlOriginal: catalogo,
          codigoMarketplace: 'MLB37817321',
          vendedorIdentificador: '100',
        },
        {
          urlOriginal: catalogo,
          codigoMarketplace: 'MLB37817321',
          vendedorIdentificador: '200',
        },
      ),
    ).toBe(false);
  });

  it('códigos diferentes não caem na comparação por caminho igual', () => {
    expect(
      mesmaPublicacaoMarketplace(
        { urlOriginal: 'https://loja.com/produto', codigoMarketplace: 'A' },
        { urlOriginal: 'https://loja.com/produto', codigoMarketplace: 'B' },
      ),
    ).toBe(false);
  });

  it('mantém reenvio fora do Mercado Livre sem depender de rastreadores', () => {
    expect(
      mesmaPublicacaoMarketplace(
        { urlOriginal: 'https://shopee.com.br/produto/123?utm_source=a' },
        { urlOriginal: 'https://shopee.com.br/produto/123/' },
      ),
    ).toBe(true);
  });
});
