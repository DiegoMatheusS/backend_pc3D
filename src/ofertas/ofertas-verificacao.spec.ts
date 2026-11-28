import { OfertasService } from './ofertas.service';
import { PrismaService } from '../prisma/prisma.service';
import { VerificadorPrecosOfertasService } from './verificador-precos-ofertas.service';
import { StatusOferta } from '../generated/prisma/enums';

describe('integração de verificação individual de ofertas', () => {
  function setup(
    origemPreco = 'JSON_LD',
    status: StatusOferta = StatusOferta.ATIVA,
  ) {
    const offer = {
      id: 42,
      preco: 100,
      precoAnterior: null,
      urlOriginal: 'https://loja.com/item',
      urlAfiliada: null,
      codigoMarketplace: null,
      status,
      atualizadoEm: new Date('2026-11-01T00:00:00Z'),
      produto: {
        id: 7,
        nome: 'GPU',
        marca: null,
        modelo: null,
        mpn: null,
        gtin: null,
      },
      parceiro: { id: 1, nome: 'Loja' },
    };

    const prisma = {
      oferta: {
        findMany: jest.fn().mockResolvedValue([offer]),
        count: jest.fn().mockResolvedValue(1),
        update: jest.fn().mockResolvedValue({}),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      historicoPrecoOferta: {
        create: jest.fn().mockResolvedValue({}),
      },
      $transaction: jest.fn(),
    };

    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) =>
      fn(prisma),
    );

    const checker = {
      verificarOferta: jest.fn().mockResolvedValue({
        status: 'SUCESSO',
        preco: 90,
        origemPreco,
        urlFinal: offer.urlOriginal,
        urlConsultada: 'ORIGINAL',
      }),
      confirmarComProdutoIa: jest
        .fn()
        .mockResolvedValue({ status: 'ERRO', motivo: 'Sem confirmação' }),
    };

    const service = new OfertasService(
      prisma as unknown as PrismaService,
      checker as unknown as VerificadorPrecosOfertasService,
    );

    return { service, prisma, checker, offer };
  }

  it('continua sem selecionar IDs já verificados', async () => {
    const { service, prisma } = setup();
    const result = await service.verificarPrecosOfertas(
      48,
      undefined,
      [10, 11],
    );
    expect(prisma.oferta.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ id: { notIn: [10, 11] } }),
        take: 48,
      }),
    );
    expect(result.suportaContinuacao).toBe(true);
    expect(result.verificadas).toBe(1);
  });

  it('filtra pelo id pedido e grava preço e histórico na mesma transação', async () => {
    const { service, prisma } = setup();
    const result = await service.verificarPrecoOferta(42);

    expect(prisma.oferta.findMany.mock.calls).toMatchObject([
      [{ where: { id: 42 }, take: 1 }],
    ]);

    expect(result.ofertaId).toBe(42);
    expect(result.status).toBe('ATUALIZADO');
    expect(prisma.historicoPrecoOferta.create).toHaveBeenCalledTimes(1);

    expect(prisma.oferta.updateMany.mock.calls).toMatchObject([
      [{ data: { preco: 90, precoAnterior: 100 } }],
    ]);
  });

  it('preserva preço heurístico mesmo com variação pequena quando não confirmado', async () => {
    const { service, prisma, checker } = setup('HTML_MARKETPLACE');
    const result = await service.verificarPrecoOferta(42);

    expect(checker.confirmarComProdutoIa).toHaveBeenCalled();
    expect(result.status).toBe('REVISAR');
    expect(prisma.historicoPrecoOferta.create).not.toHaveBeenCalled();

    const chamadas = prisma.oferta.update.mock.calls as Array<
      [{ data: Record<string, unknown> }]
    >;

    expect(chamadas).toHaveLength(1);
    expect(chamadas[0][0].data.preco).toBeUndefined();
  });

  it('não reativa uma oferta que a segunda coleta confirmou esgotada', async () => {
    const { service, prisma, checker } = setup('HTML_MARKETPLACE');

    checker.confirmarComProdutoIa.mockResolvedValue({
      status: 'SUCESSO',
      preco: null,
      disponivel: false,
      identidade: {
        mpn: null,
        gtin: null,
        marca: null,
        modelo: null,
      },
    });

    const result = await service.verificarPrecoOferta(42);

    expect(result.status).toBe('INDISPONIVEL');
    expect(prisma.historicoPrecoOferta.create).not.toHaveBeenCalled();
  });

  it('mantém o preço salvo quando a confirmação coincide com ele', async () => {
    const { service, prisma, checker } = setup('HTML_MARKETPLACE');
    checker.verificarOferta.mockResolvedValue({
      status: 'SUCESSO',
      preco: 99,
      origemPreco: 'HTML_MARKETPLACE',
      urlFinal: 'https://loja.com/item',
    });
    checker.confirmarComProdutoIa.mockResolvedValue({
      status: 'SUCESSO',
      preco: 100,
      precoAnterior: null,
      disponivel: true,
      identidade: { mpn: null, gtin: null, marca: null, modelo: null },
    });

    const result = await service.verificarPrecoOferta(42);

    expect(result).toMatchObject({
      status: 'SEM_ALTERACAO',
      precoEncontrado: 100,
    });
    expect(prisma.historicoPrecoOferta.create).not.toHaveBeenCalled();
  });

  it('não reativa uma oferta esgotada com base apenas no preço', async () => {
    const { service, prisma } = setup('JSON_LD', StatusOferta.INDISPONIVEL);
    const result = await service.verificarPrecoOferta(42);
    expect(result).toMatchObject({
      disponibilidadeVerificada: null,
      reativada: false,
    });
    expect(
      prisma.oferta.updateMany.mock.calls[0][0].data.status,
    ).toBeUndefined();
  });

  it('reativa quando o anúncio confirma estoque, mesmo com preço igual', async () => {
    const { service, prisma, checker, offer } = setup(
      'JSON_LD',
      StatusOferta.INDISPONIVEL,
    );
    checker.verificarOferta.mockResolvedValue({
      status: 'SUCESSO',
      origemPreco: 'JSON_LD',
      preco: offer.preco,
      disponivel: true,
      urlFinal: offer.urlOriginal,
    });
    expect(await service.verificarPrecoOferta(42)).toMatchObject({
      status: 'ATUALIZADO',
      disponibilidadeVerificada: true,
      reativada: true,
    });
    expect(prisma.oferta.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: StatusOferta.ATIVA }),
      }),
    );
    expect(prisma.historicoPrecoOferta.create).not.toHaveBeenCalled();
  });

  it('preserva uma edição concorrente e não grava histórico para o preço descartado', async () => {
    const { service, prisma, offer } = setup();
    prisma.oferta.updateMany.mockResolvedValueOnce({ count: 0 });
    expect(await service.verificarPrecoOferta(42)).toMatchObject({
      status: 'REVISAR',
    });
    expect(prisma.oferta.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: offer.id, atualizadoEm: offer.atualizadoEm },
      }),
    );
    expect(prisma.historicoPrecoOferta.create).not.toHaveBeenCalled();
  });
});
