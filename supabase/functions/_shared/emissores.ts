// Os drivers de emissão de nota, separados para poderem ser testados sem Deno:
// aqui não entra nada do Supabase nem do ambiente, só o corpo do pedido e a
// leitura da resposta. Quem chama passa o fetch.

export interface NotaParaEmitir {
  id: string;
  serie: string;
  numero: number;
  competencia: string;
  descricao: string;
  codigo_servico: string;
  valor_servico: number;
  aliquota_iss: number;
  valor_iss: number;
  iss_retido: boolean;
  tomador_nome: string;
  tomador_doc: string | null;
  tomador_email: string | null;
  tomador_cep: string | null;
  tomador_endereco: string | null;
  tomador_numero: string | null;
  tomador_bairro: string | null;
  tomador_municipio: string | null;
  tomador_uf: string | null;
}

export interface ConfigEmissor {
  codigo_municipio: string;
  emissor: string;
  ambiente: string;
  credencial: string | null;
  observacao_nota: string | null;
}

export interface Resultado {
  ok: boolean;
  numero?: string;
  chave?: string;
  pdf?: string;
  xml?: string;
  protocolo?: string;
  erro?: string;
}

export type Buscar = (url: string, init: RequestInit) => Promise<Response>;

export function soDigitos(v: string | null | undefined) {
  return (v ?? '').replace(/\D/g, '');
}

function discriminacao(n: NotaParaEmitir, c: ConfigEmissor) {
  return [n.descricao, c.observacao_nota].filter(Boolean).join(' ').trim();
}

export function corpoFocus(n: NotaParaEmitir, c: ConfigEmissor, cnpj: string) {
  const doc = soDigitos(n.tomador_doc);
  return {
    data_emissao: new Date().toISOString(),
    prestador: { cnpj, codigo_municipio: c.codigo_municipio },
    tomador: {
      ...(doc.length === 14 ? { cnpj: doc } : doc.length === 11 ? { cpf: doc } : {}),
      razao_social: n.tomador_nome,
      ...(n.tomador_email ? { email: n.tomador_email } : {}),
      ...(n.tomador_endereco
        ? {
            endereco: {
              logradouro: n.tomador_endereco,
              numero: n.tomador_numero ?? 'S/N',
              ...(n.tomador_bairro ? { bairro: n.tomador_bairro } : {}),
              codigo_municipio: c.codigo_municipio,
              ...(n.tomador_uf ? { uf: n.tomador_uf } : {}),
              ...(soDigitos(n.tomador_cep) ? { cep: soDigitos(n.tomador_cep) } : {}),
            },
          }
        : {}),
    },
    servico: {
      aliquota: n.aliquota_iss,
      discriminacao: discriminacao(n, c),
      iss_retido: n.iss_retido,
      item_lista_servico: n.codigo_servico,
      valor_servicos: n.valor_servico,
      valor_iss: n.valor_iss,
    },
  };
}

export function corpoPlugNotas(n: NotaParaEmitir, c: ConfigEmissor, cnpj: string) {
  const doc = soDigitos(n.tomador_doc);
  return [
    {
      idIntegracao: n.id,
      prestador: { cpfCnpj: cnpj },
      tomador: {
        ...(doc ? { cpfCnpj: doc } : {}),
        razaoSocial: n.tomador_nome,
        ...(n.tomador_email ? { email: n.tomador_email } : {}),
        ...(n.tomador_endereco
          ? {
              endereco: {
                logradouro: n.tomador_endereco,
                numero: n.tomador_numero ?? 'S/N',
                ...(n.tomador_bairro ? { bairro: n.tomador_bairro } : {}),
                codigoCidade: c.codigo_municipio,
                ...(n.tomador_uf ? { estado: n.tomador_uf } : {}),
                ...(soDigitos(n.tomador_cep) ? { cep: soDigitos(n.tomador_cep) } : {}),
              },
            }
          : {}),
      },
      servico: [
        {
          codigo: n.codigo_servico,
          discriminacao: discriminacao(n, c),
          iss: {
            aliquota: n.aliquota_iss,
            tipoTributacao: 6,
            exigibilidade: 1,
            retido: n.iss_retido,
          },
          valor: { servico: n.valor_servico, issRetido: n.iss_retido ? n.valor_iss : 0 },
        },
      ],
    },
  ];
}

export function enderecoFocus(ambiente: string) {
  return ambiente === 'producao' ? 'https://api.focusnfe.com.br' : 'https://homologacao.focusnfe.com.br';
}

export function enderecoPlugNotas(ambiente: string) {
  return ambiente === 'producao' ? 'https://api.plugnotas.com.br' : 'https://api.sandbox.plugnotas.com.br';
}

export async function viaFocus(
  n: NotaParaEmitir, c: ConfigEmissor, cnpj: string, buscar: Buscar,
): Promise<Resultado> {
  const r = await buscar(`${enderecoFocus(c.ambiente)}/v2/nfse?ref=${encodeURIComponent(n.id)}`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${btoa(`${c.credencial ?? ''}:`)}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(corpoFocus(n, c, cnpj)),
  });
  const dados = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (r.status === 200 || r.status === 201 || r.status === 202) {
    const erros = dados.erros as { mensagem?: string }[] | undefined;
    if (erros && erros.length > 0) return { ok: false, erro: erros[0].mensagem ?? 'Recusada' };
    return {
      ok: true,
      numero: (dados.numero as string) ?? (dados.numero_rps as string) ?? String(n.numero),
      chave: (dados.codigo_verificacao as string) ?? undefined,
      pdf: (dados.url_danfse as string) ?? (dados.caminho_danfse as string) ?? undefined,
      xml: (dados.caminho_xml_nota_fiscal as string) ?? undefined,
      protocolo: (dados.ref as string) ?? n.id,
    };
  }
  const erros = dados.erros as { mensagem?: string }[] | undefined;
  return {
    ok: false,
    erro: (dados.mensagem as string) ?? erros?.[0]?.mensagem ?? `HTTP ${r.status}`,
  };
}

export async function viaPlugNotas(
  n: NotaParaEmitir, c: ConfigEmissor, cnpj: string, buscar: Buscar,
): Promise<Resultado> {
  const r = await buscar(`${enderecoPlugNotas(c.ambiente)}/nfse`, {
    method: 'POST',
    headers: { 'x-api-key': c.credencial ?? '', 'Content-Type': 'application/json' },
    body: JSON.stringify(corpoPlugNotas(n, c, cnpj)),
  });
  const dados = (await r.json().catch(() => ({}))) as Record<string, unknown>;
  if (r.ok) {
    const docs = dados.documents as { idIntegracao?: string }[] | undefined;
    return {
      ok: true,
      numero: docs?.[0]?.idIntegracao ?? String(n.numero),
      protocolo: (dados.protocol as string) ?? undefined,
    };
  }
  const erro = dados.error as { message?: string } | undefined;
  return { ok: false, erro: (dados.message as string) ?? erro?.message ?? `HTTP ${r.status}` };
}

export async function emitir(
  n: NotaParaEmitir, c: ConfigEmissor, cnpj: string, buscar: Buscar,
): Promise<Resultado> {
  if (c.emissor === 'focus') return viaFocus(n, c, cnpj, buscar);
  if (c.emissor === 'plugnotas') return viaPlugNotas(n, c, cnpj, buscar);
  return { ok: false, erro: 'Emissor não reconhecido.' };
}
