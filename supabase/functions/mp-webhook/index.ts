// Avisos do Mercado Pago (publicar com --no-verify-jwt).
//   ?academia=<id>  pagamentos dos alunos, na conta da academia
//   ?conta=gymbra   assinatura do Gymbra, na conta da Medeiros Labs
// Nada do corpo do aviso é tomado como verdade: cada pagamento é consultado de novo na API do Mercado Pago.
import { admin, assinaturaValida, dataBrasil, decifrar, env, formaDoMercadoPago, json, mp } from '../_shared/comum.ts';
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

interface Pagamento {
  id: number;
  status: string;
  transaction_amount: number;
  date_approved?: string;
  external_reference?: string;
  payment_type_id?: string;
  payment_method_id?: string;
  metadata?: { preapproval_id?: string };
}
interface PagamentoAutorizado {
  id: number;
  preapproval_id: string;
  transaction_amount: number;
  debit_date?: string;
  payment?: { id: number; status: string };
}
interface Preapproval {
  id: string;
  status: string;
  external_reference?: string;
}

const STATUS_DEBITO: Record<string, string> = { pending: 'pendente', authorized: 'ativo', paused: 'pausado', cancelled: 'cancelado' };

async function registrar(adm: SupabaseClient, origem: string, academia: string | null, tipo: string, recurso: string, resultado: string) {
  await adm.from('eventos_pagamento').insert({ origem, academia_id: academia, tipo, recurso_id: recurso, resultado });
}

async function eventoDaAcademia(adm: SupabaseClient, academiaId: string, tipo: string, recurso: string) {
  const { data: integ } = await adm.from('integracoes_mp').select('token_cifrado').eq('academia_id', academiaId).maybeSingle();
  if (!integ) return 'academia sem Mercado Pago conectado';
  const token = await decifrar(integ.token_cifrado as string);

  if (tipo === 'payment') {
    const p = await mp<Pagamento>(token, 'GET', `/v1/payments/${recurso}`);
    if (p.status !== 'approved') return `pagamento ${p.status}`;
    const preapproval = p.metadata?.preapproval_id;
    if (preapproval) {
      const { data } = await adm.rpc('baixar_debito_automatico', {
        p_preapproval: preapproval, p_payment_id: String(p.id), p_valor: p.transaction_amount, p_data: dataBrasil(p.date_approved),
      });
      return data ? `débito automático baixou ${data}` : 'débito automático sem parcela em aberto (conferir)';
    }
    const ref = p.external_reference ?? '';
    const { data: c } = await adm.from('cobrancas').select('id, academia_id').eq('id', ref).maybeSingle();
    if (!c || c.academia_id !== academiaId) return 'pagamento sem cobrança correspondente';
    const { data, error } = await adm.rpc('baixar_cobranca_interna', {
      p_cobranca: c.id,
      p_valor: p.transaction_amount,
      p_data: dataBrasil(p.date_approved),
      p_forma: formaDoMercadoPago(p.payment_type_id, p.payment_method_id),
      p_mp_payment_id: String(p.id),
    });
    if (error) throw error;
    return data ? `cobrança ${c.id} recebida` : `cobrança ${c.id} já estava recebida`;
  }

  if (tipo === 'subscription_authorized_payment') {
    const a = await mp<PagamentoAutorizado>(token, 'GET', `/authorized_payments/${recurso}`);
    if (a.payment?.status !== 'approved') return `débito ${a.payment?.status ?? 'sem pagamento'}`;
    const { data } = await adm.rpc('baixar_debito_automatico', {
      p_preapproval: a.preapproval_id, p_payment_id: String(a.payment.id), p_valor: a.transaction_amount, p_data: dataBrasil(a.debit_date),
    });
    return data ? `débito automático baixou ${data}` : 'débito automático já baixado ou sem parcela em aberto';
  }

  if (tipo === 'subscription_preapproval') {
    const pre = await mp<Preapproval>(token, 'GET', `/preapproval/${recurso}`);
    const situacao = STATUS_DEBITO[pre.status];
    if (situacao) await adm.from('matriculas').update({ debito_automatico: situacao }).eq('mp_preapproval_id', pre.id).eq('academia_id', academiaId);
    return `débito automático ${pre.status}`;
  }
  return 'tipo ignorado';
}

async function eventoDoGymbra(adm: SupabaseClient, tipo: string, recurso: string) {
  const token = env('MP_ACCESS_TOKEN_GYMBRA');
  if (tipo === 'subscription_preapproval') {
    const pre = await mp<Preapproval>(token, 'GET', `/preapproval/${recurso}`);
    if (!pre.external_reference) return 'assinatura sem academia';
    await adm.rpc('aplicar_assinatura_gymbra', { p_academia: pre.external_reference, p_preapproval: pre.id, p_status: pre.status, p_pago_ate: null });
    return `assinatura ${pre.status}`;
  }
  if (tipo === 'subscription_authorized_payment') {
    const a = await mp<PagamentoAutorizado>(token, 'GET', `/authorized_payments/${recurso}`);
    if (a.payment?.status !== 'approved') return `mensalidade do Gymbra ${a.payment?.status ?? 'sem pagamento'}`;
    const pre = await mp<Preapproval>(token, 'GET', `/preapproval/${a.preapproval_id}`);
    if (!pre.external_reference) return 'assinatura sem academia';
    const ate = new Date(a.debit_date ?? Date.now());
    ate.setMonth(ate.getMonth() + 1);
    await adm.rpc('aplicar_assinatura_gymbra', { p_academia: pre.external_reference, p_preapproval: pre.id, p_status: pre.status, p_pago_ate: ate.toISOString() });
    return `Gymbra pago até ${dataBrasil(ate.toISOString())}`;
  }
  return 'tipo ignorado';
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ ok: true });
  const url = new URL(req.url);
  let corpo: { type?: string; topic?: string; action?: string; data?: { id?: string | number } } = {};
  try {
    corpo = await req.json();
  } catch {
    // avisos antigos vêm só na URL
  }
  const tipo = corpo.type ?? corpo.topic ?? url.searchParams.get('type') ?? url.searchParams.get('topic') ?? '';
  const recurso = String(corpo.data?.id ?? url.searchParams.get('data.id') ?? url.searchParams.get('id') ?? '');
  if (!tipo || !recurso) return json({ ok: true });

  const adm = admin();
  const academia = url.searchParams.get('academia');
  const ehGymbra = url.searchParams.get('conta') === 'gymbra';

  if (ehGymbra) {
    const segredo = Deno.env.get('MP_WEBHOOK_SECRET_GYMBRA');
    if (segredo && !(await assinaturaValida(req, url, segredo))) return json({ erro: 'assinatura inválida' }, 401);
  } else if (!academia || !/^[0-9a-f-]{36}$/i.test(academia)) {
    return json({ ok: true });
  }

  try {
    const resultado = ehGymbra ? await eventoDoGymbra(adm, tipo, recurso) : await eventoDaAcademia(adm, academia!, tipo, recurso);
    await registrar(adm, ehGymbra ? 'gymbra' : 'academia', ehGymbra ? null : academia, tipo, recurso, resultado);
    return json({ ok: true });
  } catch (e) {
    console.error('webhook', tipo, recurso, e);
    await registrar(adm, ehGymbra ? 'gymbra' : 'academia', ehGymbra ? null : academia, tipo, recurso, `erro: ${(e as Error).message}`);
    // 500 faz o Mercado Pago reenviar o aviso mais tarde
    return json({ erro: 'falha temporária' }, 500);
  }
});
