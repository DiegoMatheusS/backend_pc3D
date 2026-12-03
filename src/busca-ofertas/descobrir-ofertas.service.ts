import {
  Injectable,
  ServiceUnavailableException,
  BadGatewayException,
  GatewayTimeoutException,
} from '@nestjs/common';
import { postProdutoIa } from '../ia/produto-ia-http';
import { DescobrirOfertasDto } from './dtos/descobrir-ofertas.dto';

// O ProjetoIA encerra a busca em OFFER_SEARCH_DEADLINE_SECONDS (22s por padrão).
// A folga cobre fila, partida a frio de container e o túnel do Cloudflare.
export function timeoutBuscaOfertasMs() {
  const valor = Number(process.env.PRODUTO_IA_OFFERS_TIMEOUT_MS);
  if (!Number.isFinite(valor) || valor <= 0) return 45000;
  return Math.min(95000, Math.max(15000, valor));
}

function mensagemHttp(status: number) {
  if (status === 401)
    return 'O ProjetoIA recusou a chave. Confira se PRODUTO_IA_API_KEY é a mesma no backend e no ProjetoIA.';
  if (status === 503)
    return 'O ProjetoIA está sem PRODUTO_IA_API_KEY configurada no ambiente.';
  if (status === 404)
    return 'Endereço do ProjetoIA não encontrado. Confira PRODUTO_IA_URL no backend.';
  if (status >= 520 && status <= 530)
    return `O Cloudflare não conseguiu falar com o ProjetoIA (HTTP ${status}). Verifique se o serviço está no ar.`;
  return 'Não foi possível consultar a loja agora. Tente novamente ou use a extensão.';
}

function config() {
  return {
    base: process.env.PRODUTO_IA_URL?.trim().replace(/\/+$/, ''),
    key: process.env.PRODUTO_IA_API_KEY?.trim(),
  };
}

@Injectable()
export class DescobrirOfertasService {
  async status() {
    const { base, key } = config();
    const resultado: Record<string, unknown> = {
      projetoIaConfigurado: Boolean(base && key),
      lojas: ['SHOPEE', 'MERCADO_LIVRE', 'MAGALU', 'AMAZON'],
    };
    if (!base || !key) return resultado;
    try {
      // redirect: 'error' evita reenviar a chave a outra origem.
      const response = await fetch(`${base}/ofertas/descobrir/status`, {
        headers: { 'X-API-Key': key },
        redirect: 'error',
        signal: AbortSignal.timeout(8000),
      });
      resultado.projetoIa = response.ok
        ? await response.json()
        : { erro: mensagemHttp(response.status) };
    } catch {
      resultado.projetoIa = { erro: 'O ProjetoIA não respondeu ao status.' };
    }
    return resultado;
  }

  async buscar(dados: DescobrirOfertasDto) {
    const { base, key } = config();
    if (!base || !key)
      throw new ServiceUnavailableException(
        'Integração de busca não configurada.',
      );
    const timeout = timeoutBuscaOfertasMs();
    try {
      const response = await postProdutoIa(`${base}/ofertas/descobrir`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-API-Key': key },
        body: JSON.stringify({ ...dados, consulta: dados.consulta.trim() }),
        signal: AbortSignal.timeout(timeout),
      });
      if (!response.ok)
        throw new BadGatewayException(mensagemHttp(response.status));
      const body: unknown = await response.json();
      if (
        !body ||
        typeof body !== 'object' ||
        !Array.isArray((body as Record<string, unknown>).itens)
      )
        throw new BadGatewayException('A busca retornou dados inválidos.');
      return body;
    } catch (error) {
      if (error instanceof BadGatewayException) throw error;
      const nome = error instanceof Error ? error.name : '';
      if (nome === 'TimeoutError' || nome === 'AbortError')
        throw new GatewayTimeoutException(
          `O ProjetoIA não respondeu em ${Math.round(timeout / 1000)}s. Se ele estava parado, pode estar iniciando: tente de novo em instantes.`,
        );
      throw new BadGatewayException(
        'A loja está temporariamente indisponível para busca. Tente novamente ou use a extensão.',
      );
    }
  }
}
