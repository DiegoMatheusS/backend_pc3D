import { ProdutoIaPythonService } from '../ia/produto-ia-python.service';
import { VerificadorPrecosOfertasService } from './verificador-precos-ofertas.service';

type ExtratorTeste = {
  extrairPrecoEstruturado(
    html: string,
    url?: URL,
  ): {
    preco: number | null;
    origem: 'JSON_LD' | 'META' | 'JSON_EMBUTIDO' | 'HTML_MARKETPLACE' | null;
    indisponivel: boolean;
    disponivel?: boolean;
  };
};

describe('VerificadorPrecosOfertasService', () => {
  const produtoIa = {
    importarUrl: jest.fn(),
  } as unknown as ProdutoIaPythonService;
  const service = new VerificadorPrecosOfertasService(produtoIa);
  const extrator = service as unknown as ExtratorTeste;

  it('aceita confirmação explícita de oferta esgotada sem preço', async () => {
    jest.mocked(produtoIa.importarUrl).mockResolvedValueOnce({
      ofertaColetada: { disponivel: false },
    } as Awaited<ReturnType<ProdutoIaPythonService['importarUrl']>>);

    await expect(
      service.confirmarComProdutoIa('https://loja.com/item'),
    ).resolves.toMatchObject({
      status: 'SUCESSO',
      disponivel: false,
      preco: null,
    });
  });

  it('extrai preço confiável de Offer em JSON-LD', () => {
    const html = `
      <html><head>
        <script type="application/ld+json">
          {
            "@context":"https://schema.org",
            "@type":"Product",
            "name":"Produto teste",
            "offers":{"@type":"Offer","price":"3699.90","availability":"https://schema.org/InStock"}
          }
        </script>
      </head></html>`;

    expect(extrator.extrairPrecoEstruturado(html)).toEqual({
      preco: 3699.9,
      origem: 'JSON_LD',
      indisponivel: false,
      disponivel: true,
    });
  });

  it('aceita meta product:price:amount quando não existe JSON-LD utilizável', () => {
    const html =
      '<html><head><meta property="product:price:amount" content="1.299,90"></head></html>';

    expect(extrator.extrairPrecoEstruturado(html)).toEqual({
      preco: 1299.9,
      origem: 'META',
      indisponivel: false,
    });
  });

  it('detecta indisponibilidade estruturada sem inventar preço', () => {
    const html = `
      <script type="application/ld+json">
        {"@type":"Product","offers":{"@type":"Offer","availability":"https://schema.org/OutOfStock"}}
      </script>`;

    expect(extrator.extrairPrecoEstruturado(html)).toEqual({
      preco: null,
      origem: null,
      indisponivel: true,
    });
  });

  it('extrai preço atual de JSON de hidratação e ignora preço antigo', () => {
    const html = `
      <script id="__NEXT_DATA__" type="application/json">
        {
          "props": {
            "pageProps": {
              "product": {
                "originalPrice": 2999.90,
                "currentPrice": {"value": 2571.22}
              }
            }
          }
        }
      </script>`;

    expect(
      extrator.extrairPrecoEstruturado(
        html,
        new URL('https://www.magazineluiza.com.br/produto/p/123'),
      ),
    ).toEqual({
      preco: 2571.22,
      origem: 'JSON_EMBUTIDO',
      indisponivel: false,
    });
  });

  it('extrai preço principal do HTML do Mercado Livre', () => {
    const html = `
      <div class="ui-pdp-price__second-line">
        <span class="andes-money-amount">
          <span class="andes-money-amount__currency-symbol">R$</span>
          <span class="andes-money-amount__fraction">2.099</span>
          <span class="andes-money-amount__cents">00</span>
        </span>
      </div>`;

    expect(
      extrator.extrairPrecoEstruturado(
        html,
        new URL('https://produto.mercadolivre.com.br/MLB-123'),
      ),
    ).toEqual({
      preco: 2099,
      origem: 'HTML_MARKETPLACE',
      indisponivel: false,
    });
  });

  it('prefere preço no Pix no HTML do Magalu', () => {
    const html = `
      <main>
        <h1>Placa-mãe teste</h1>
        <span>R$ 2.858,22</span>
        <div>Preço <strong>R$ 2.571,22</strong> no Pix</div>
        <div>Ou R$ 2.706,55 em 10x de R$ 270,66 sem juros</div>
      </main>`;

    expect(
      extrator.extrairPrecoEstruturado(
        html,
        new URL('https://www.magazineluiza.com.br/produto/p/123'),
      ),
    ).toEqual({
      preco: 2571.22,
      origem: 'HTML_MARKETPLACE',
      indisponivel: false,
    });
  });

  it('extrai o preço selecionado da Amazon em priceToPay', () => {
    const html = `
      <div id="corePriceDisplay_desktop_feature_div">
        <span class="a-price a-text-price"><span class="a-offscreen">R$ 2.399,90</span></span>
        <span class="a-price priceToPay">
          <span class="a-offscreen">R$ 1.999,90</span>
          <span class="a-price-whole">1.999</span><span class="a-price-fraction">90</span>
        </span>
      </div>`;

    expect(
      extrator.extrairPrecoEstruturado(
        html,
        new URL('https://www.amazon.com.br/dp/B0ABC12345'),
      ),
    ).toEqual({
      preco: 1999.9,
      origem: 'HTML_MARKETPLACE',
      indisponivel: false,
    });
  });

  it('não escolhe preço antigo da Amazon quando priceToPay existe', () => {
    const html = `
      <span class="a-price a-text-price"><span class="a-offscreen">R$ 3.199,90</span></span>
      <div id="apex_desktop">
        <span class="a-price priceToPay">
          <span class="a-offscreen">R$ 2.799,00</span>
        </span>
      </div>`;

    expect(
      extrator.extrairPrecoEstruturado(
        html,
        new URL('https://www.amazon.com.br/dp/B0XYZ12345'),
      ),
    ).toEqual({
      preco: 2799,
      origem: 'HTML_MARKETPLACE',
      indisponivel: false,
    });
  });

  it.each([
    [
      'KaBuM',
      'https://www.kabum.com.br/produto/123/teste',
      '<div data-testid="price">R$ 1.899,90</div>',
    ],
    [
      'Pichau',
      'https://www.pichau.com.br/produto-teste-x1',
      '<span id="valor-promocional">R$ 2.499,00</span>',
    ],
    [
      'Terabyte',
      'https://www.terabyteshop.com.br/produto/123/teste',
      '<div id="valVista">R$ 3.199,90</div>',
    ],
    [
      'AliExpress',
      'https://pt.aliexpress.com/item/1005001234567890.html',
      '<div class="product-price-value">R$ 799,50</div>',
    ],
  ])(
    'extrai preço principal de %s por marcador semântico',
    (_loja, url, html) => {
      expect(extrator.extrairPrecoEstruturado(html, new URL(url))).toEqual({
        preco: url.includes('kabum')
          ? 1899.9
          : url.includes('pichau')
            ? 2499
            : url.includes('terabyte')
              ? 3199.9
              : 799.5,
        origem: 'HTML_MARKETPLACE',
        indisponivel: false,
      });
    },
  );

  it('ignora preço antigo quando a loja também expõe um preço final', () => {
    const html = `
      <div class="oldPrice">R$ 2.999,90</div>
      <div class="finalPrice">R$ 2.499,90</div>
    `;
    expect(
      extrator.extrairPrecoEstruturado(
        html,
        new URL('https://www.kabum.com.br/produto/123/teste'),
      ),
    ).toEqual({
      preco: 2499.9,
      origem: 'HTML_MARKETPLACE',
      indisponivel: false,
    });
  });

  it('converte preço escalado da Shopee em JSON embutido', () => {
    const html = `
      <script type="application/json" id="__NEXT_DATA__">
        {"product":{"price_before_discount":199900000,"price":177455000}}
      </script>`;

    expect(
      extrator.extrairPrecoEstruturado(
        html,
        new URL('https://shopee.com.br/produto-i.1.2'),
      ),
    ).toEqual({
      preco: 1774.55,
      origem: 'JSON_EMBUTIDO',
      indisponivel: false,
    });
  });

  it('não usa frete da Shopee como preço do produto no fallback HTML', () => {
    const html = `
      <main>
        <div>R$ 1.774,55</div>
        <h1>Produto teste</h1>
        <div>Frete grátis R$ 8,65 com cupom</div>
      </main>`;

    expect(
      extrator.extrairPrecoEstruturado(
        html,
        new URL('https://shopee.com.br/produto-i.1.2'),
      ),
    ).toEqual({
      preco: 1774.55,
      origem: 'HTML_MARKETPLACE',
      indisponivel: false,
    });
  });
});

describe('seleção conservadora de preços', () => {
  const service = new VerificadorPrecosOfertasService(
    {} as ProdutoIaPythonService,
  ) as unknown as ExtratorTeste;
  const extract = (value: unknown) =>
    service.extrairPrecoEstruturado(
      `<script type="application/ld+json">${JSON.stringify(value)}</script>`,
      new URL('https://loja.com/item'),
    );

  it('ignora preços em listas de recomendação', () => {
    expect(
      extract({
        '@type': 'ItemList',
        itemListElement: [
          { '@type': 'Product', offers: { '@type': 'Offer', price: 20 } },
        ],
      }).preco,
    ).toBeNull();
  });
  it('seleciona produto correspondente à URL quando há vários produtos', () => {
    expect(
      extract([
        {
          '@type': 'Product',
          url: 'https://loja.com/outro',
          offers: { '@type': 'Offer', price: 20 },
        },
        {
          '@type': 'Product',
          url: 'https://loja.com/item',
          offers: { '@type': 'Offer', price: 1500 },
        },
      ]).preco,
    ).toBe(1500);
  });
  it('não usa menor preço de variantes como preço exato', () => {
    expect(
      extract({
        '@type': 'Product',
        offers: { '@type': 'AggregateOffer', lowPrice: 100, highPrice: 300 },
      }).preco,
    ).toBeNull();
  });
  it('não reativa uma oferta esgotada que ainda tem preço no JSON', () => {
    expect(
      extract({
        '@type': 'Product',
        offers: {
          '@type': 'Offer',
          price: 100,
          availability: 'https://schema.org/OutOfStock',
        },
      }).indisponivel,
    ).toBe(true);
  });
  it('usa a oferta em estoque quando outra do mesmo item está esgotada', () => {
    expect(
      extract({
        '@type': 'Product',
        offers: [
          {
            '@type': 'Offer',
            price: 80,
            availability: 'https://schema.org/OutOfStock',
          },
          {
            '@type': 'Offer',
            price: 110,
            availability: 'https://schema.org/InStock',
          },
        ],
      }),
    ).toMatchObject({ preco: 110, indisponivel: false, disponivel: true });
  });
  it('não confirma um preço explicitamente em outra moeda', () => {
    expect(
      extract({
        '@type': 'Product',
        offers: { '@type': 'Offer', price: 100, priceCurrency: 'USD' },
      }).preco,
    ).toBeNull();
  });
  it('ignora preço melhor de recomendação em hidratação', () => {
    const html =
      '<script type="application/json">{"product":{"price":1500},"recommendations":[{"pixPrice":20}]}</script>';
    expect(service.extrairPrecoEstruturado(html).preco).toBe(1500);
  });
});
