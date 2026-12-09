// Valida um check-in de parceiro (Wellhub / TotalPass).
//
// Modo manual: a recepção digita o código que aparece no aplicativo do
// visitante e o Gymbra registra o acesso. É assim que a academia já trabalha
// hoje no portal do parceiro.
//
// Modo automático: a academia cadastrou a chave de API do parceiro. Aí o
// Gymbra pergunta ao parceiro se aquele check-in existe antes de liberar a
// catraca. A chave fica no banco e nunca chega ao navegador.
//
// A chave de API do Wellhub é fornecida pela equipe técnica deles
// (integrations@gympass.com) depois que a academia indica o Gymbra como seu
// sistema de gestão no Portal do Parceiro.

import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function resposta(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

// Pergunta ao parceiro se o check-in existe.
async function perguntarAoParceiro(
  tipo: string, chave: string, gymId: string | null, codigo: string,
): Promise<{ existe: boolean; detalhe: unknown; erro?: string }> {
  try {
    if (tipo === 'wellhub') {
      // Access Control API do Wellhub
      const r = await fetch('https://api.gympass.com/access-control/v1/validate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ gym_id: gymId, user_token: codigo }),
      });
      const corpo = await r.json().catch(() => ({}));
      return { existe: r.ok, detalhe: corpo, erro: r.ok ? undefined : `HTTP ${r.status}` };
    }
    if (tipo === 'totalpass') {
      const r = await fetch('https://api.totalpass.com/v1/checkins/validate', {
        method: 'POST',
        headers: { Authorization: `Bearer ${chave}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ gym_id: gymId, token: codigo }),
      });
      const corpo = await r.json().catch(() => ({}));
      return { existe: r.ok, detalhe: corpo, erro: r.ok ? undefined : `HTTP ${r.status}` };
    }
    return { existe: false, detalhe: null, erro: 'parceiro sem integração automática' };
  } catch (e) {
    return { existe: false, detalhe: null, erro: (e as Error).message };
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return resposta({ erro: 'Use POST.' }, 405);

  const autorizacao = req.headers.get('Authorization') ?? '';
  if (!autorizacao) return resposta({ erro: 'Faça login.' }, 401);

  const url = Deno.env.get('SUPABASE_URL')!;
  // cliente do usuário: confirma quem está pedindo e aplica as permissões
  const usuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: autorizacao } },
  });
  const adm = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: quem } = await usuario.auth.getUser();
  if (!quem?.user) return resposta({ erro: 'Faça login.' }, 401);

  let corpo: { parceiro_id?: string; codigo?: string; visitante?: string; aula_id?: string } = {};
  try { corpo = await req.json(); } catch { /* corpo vazio */ }

  const parceiroId = corpo.parceiro_id;
  const codigo = (corpo.codigo ?? '').trim().toUpperCase();
  if (!parceiroId || codigo.length < 3) {
    return resposta({ erro: 'Informe o parceiro e o código do visitante.' }, 400);
  }

  // a chave só é lida com a chave de serviço, aqui dentro
  const { data: parceiro } = await adm.from('parceiros_acesso')
    .select('id, academia_id, tipo, nome, gym_id, api_key, automatico, ativo')
    .eq('id', parceiroId).maybeSingle();
  if (!parceiro) return resposta({ erro: 'Parceiro não encontrado.' }, 404);
  if (!parceiro.ativo) return resposta({ erro: 'Este parceiro está desligado.' }, 400);

  // quem está pedindo precisa poder atender nesta academia
  const { data: podeAtender } = await usuario.rpc('pode_atender', { p_academia: parceiro.academia_id });
  if (!podeAtender) return resposta({ erro: 'Você não atende nesta academia.' }, 403);

  let consulta: { existe: boolean; detalhe: unknown; erro?: string } | null = null;
  if (parceiro.automatico && parceiro.api_key) {
    consulta = await perguntarAoParceiro(parceiro.tipo, parceiro.api_key, parceiro.gym_id, codigo);
    if (!consulta.existe) {
      // registra a recusa para a academia ter o histórico
      await usuario.rpc('recusar_checkin_parceiro', {
        p_parceiro: parceiroId, p_codigo: codigo,
        p_motivo: `${parceiro.nome} não confirmou o check-in (${consulta.erro ?? 'sem check-in'})`,
      });
      return resposta({
        ok: false,
        erro: `O ${parceiro.nome} não confirmou o check-in deste código. Peça para a pessoa abrir o aplicativo e fazer o check-in de novo.`,
        detalhe: consulta.erro,
      }, 200);
    }
  }

  const { data, error } = await usuario.rpc('validar_checkin_parceiro', {
    p_parceiro: parceiroId,
    p_codigo: codigo,
    p_visitante: corpo.visitante ?? null,
    p_aula: corpo.aula_id ?? null,
    p_resposta: consulta ? consulta.detalhe : null,
  });
  if (error) return resposta({ ok: false, erro: error.message }, 200);

  return resposta({ ...data, modo: parceiro.automatico && parceiro.api_key ? 'automatico' : 'manual' });
});
