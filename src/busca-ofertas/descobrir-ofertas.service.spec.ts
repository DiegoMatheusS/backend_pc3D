import {
  DescobrirOfertasService,
  timeoutBuscaOfertasMs,
} from './descobrir-ofertas.service';
import { postProdutoIa } from '../ia/produto-ia-http';
import { DescobrirOfertasDto } from './dtos/descobrir-ofertas.dto';
import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
jest.mock('../ia/produto-ia-http', () => ({ postProdutoIa: jest.fn() }));
const post = jest.mocked(postProdutoIa);
describe('busca em outras lojas', () => {
  const saved = { ...process.env };
  beforeEach(() => {
    process.env.PRODUTO_IA_URL = 'https://agent.example';
    process.env.PRODUTO_IA_API_KEY = 'test-service';
    post.mockReset();
  });
  afterAll(() => {
    process.env = saved;
  });
  it.each(['MERCADO_LIVRE', 'MAGALU', 'AMAZON'] as const)(
    'encaminha %s à integração interna sem cadastrar automaticamente',
    async (loja) => {
      post.mockResolvedValue(
        new Response(
          JSON.stringify({
            itens: [{ nome: 'RTX 4060', urlAfiliada: null }],
            avisos: [],
          }),
        ),
      );
      const result = await new DescobrirOfertasService().buscar({
        loja,
        consulta: ' RTX 4060 ',
        limite: 12,
      });
      expect(result).toHaveProperty('itens');
      const [url, options] = post.mock.calls[0];
      expect(url).toBe('https://agent.example/ofertas/descobrir');
      expect(JSON.parse(String(options.body))).toMatchObject({
        loja,
        consulta: 'RTX 4060',
      });
    },
  );
  it('falhas de acesso e resposta inválida produzem mensagem utilizável', async () => {
    post.mockResolvedValue(new Response('negado', { status: 403 }));
    await expect(
      new DescobrirOfertasService().buscar({
        loja: 'MAGALU',
        consulta: 'RTX 4060',
      }),
    ).rejects.toThrow('consultar');
    post.mockResolvedValue(new Response('{}'));
    await expect(
      new DescobrirOfertasService().buscar({
        loja: 'MAGALU',
        consulta: 'RTX 4060',
      }),
    ).rejects.toThrow('inválidos');
  });
  it('explica chave divergente e erro do Cloudflare após migração', async () => {
    post.mockResolvedValue(new Response('negado', { status: 401 }));
    await expect(
      new DescobrirOfertasService().buscar({
        loja: 'AMAZON',
        consulta: 'RTX 4060',
      }),
    ).rejects.toThrow('PRODUTO_IA_API_KEY');
    post.mockResolvedValue(new Response('', { status: 530 }));
    await expect(
      new DescobrirOfertasService().buscar({
        loja: 'AMAZON',
        consulta: 'RTX 4060',
      }),
    ).rejects.toThrow('Cloudflare');
  });
  it('tempo esgotado vira 504 com orientação', async () => {
    const erro = new Error('timeout');
    erro.name = 'TimeoutError';
    post.mockRejectedValue(erro);
    await expect(
      new DescobrirOfertasService().buscar({
        loja: 'MAGALU',
        consulta: 'RTX 4060',
      }),
    ).rejects.toThrow('não respondeu em 45s');
  });
  it('timeout configurável com limites', () => {
    process.env.PRODUTO_IA_OFFERS_TIMEOUT_MS = '60000';
    expect(timeoutBuscaOfertasMs()).toBe(60000);
    process.env.PRODUTO_IA_OFFERS_TIMEOUT_MS = '500000';
    expect(timeoutBuscaOfertasMs()).toBe(95000);
    process.env.PRODUTO_IA_OFFERS_TIMEOUT_MS = 'x';
    expect(timeoutBuscaOfertasMs()).toBe(45000);
    delete process.env.PRODUTO_IA_OFFERS_TIMEOUT_MS;
  });
  it('não faz chamadas sem configurar a integração', async () => {
    delete process.env.PRODUTO_IA_API_KEY;
    await expect(
      new DescobrirOfertasService().buscar({
        loja: 'MAGALU',
        consulta: 'RTX 4060',
      }),
    ).rejects.toThrow('configurada');
    expect(post).not.toHaveBeenCalled();
  });
  it('encaminha anúncios lidos pela extensão e valida os links', async () => {
    post.mockResolvedValue(
      new Response(JSON.stringify({ itens: [], avisos: [] })),
    );
    const candidatosNavegador = [
      {
        url: 'https://www.amazon.com.br/dp/B0C7W8GZMJ',
        titulo: 'Placa de Video RTX 4060 MSI',
        preco: 3799.05,
      },
    ];
    await new DescobrirOfertasService().buscar({
      loja: 'AMAZON',
      consulta: 'RTX 4060',
      candidatosNavegador,
    });
    expect(JSON.parse(String(post.mock.calls[0][1].body))).toMatchObject({
      candidatosNavegador,
    });
    const errors = await validate(
      plainToInstance(DescobrirOfertasDto, {
        loja: 'AMAZON',
        consulta: 'RTX 4060',
        candidatosNavegador: [
          { url: 'javascript:alert(1)', titulo: 'x', preco: -1 },
        ],
      }),
    );
    expect(errors.map((e) => e.property)).toContain('candidatosNavegador');
  });
  it('rejeita lojas arbitrárias e limites excessivos', async () => {
    const errors = await validate(
      plainToInstance(DescobrirOfertasDto, {
        loja: 'http://localhost',
        consulta: 'x',
        limite: 1000,
      }),
    );
    expect(errors.map((e) => e.property)).toEqual(
      expect.arrayContaining(['loja', 'consulta', 'limite']),
    );
  });
});
