// Transmite ao emissor as notas que estão na fila.
//
// A NFS-e passou a ter leiaute único no país: o sistema monta a DPS (Declaração
// de Prestação de Serviço), ela é assinada com o certificado A1 da academia e
// vai ao ambiente nacional, que devolve a NFS-e autorizada.
//
// Quem guarda o certificado e assina é o emissor escolhido pela academia. Por
// isso cada emissor é um driver aqui dentro: a academia cola a credencial no
// painel e o Gymbra manda. Para ligar o envio direto ao ambiente nacional, sem
// provedor, falta a parte que assina o XML com o certificado A1 — está marcada
// abaixo e precisa de um certificado de verdade para ser testada.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { emitir, soDigitos, type ConfigEmissor, type NotaParaEmitir } from '../_shared/emissores.ts';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

function json(corpo: unknown, status = 200) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ erro: 'Use POST.' }, 405);

  const autorizacao = req.headers.get('Authorization') ?? '';
  if (!autorizacao) return json({ erro: 'Faça login.' }, 401);

  const url = Deno.env.get('SUPABASE_URL')!;
  const usuario = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: autorizacao } },
  });
  const adm = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  const { data: quem } = await usuario.auth.getUser();
  if (!quem?.user) return json({ erro: 'Faça login.' }, 401);

  let corpo: { academia_id?: string; nota_id?: string } = {};
  try {
    corpo = await req.json();
  } catch {
    /* corpo vazio */
  }
  if (!corpo.academia_id) return json({ erro: 'Informe a academia.' }, 400);

  const { data: podeGerir } = await usuario.rpc('pode_gerir', { p_academia: corpo.academia_id });
  if (!podeGerir) return json({ erro: 'Só o dono ou o coordenador emite nota.' }, 403);

  const { data: config } = await adm
    .from('config_fiscal')
    .select('*')
    .eq('academia_id', corpo.academia_id)
    .maybeSingle();
  const c = config as (ConfigEmissor & { academia_id: string }) | null;
  if (!c || !c.emissor || c.emissor === 'nenhum') {
    return json({ erro: 'Configure o emissor em Financeiro · Nota fiscal.' }, 400);
  }
  if (c.emissor === 'nacional') {
    // Envio direto ao ambiente nacional: monta a DPS, assina com o certificado
    // A1 da academia e transmite. Ainda não ligado — falta um certificado de
    // verdade para testar a assinatura antes de colocar isso no ar.
    return json(
      {
        erro:
          'O envio direto ao ambiente nacional ainda não está ligado: ele depende do certificado digital A1 da academia. Por enquanto escolha um emissor, que cuida do certificado e da assinatura.',
      },
      400,
    );
  }
  if (!c.credencial) return json({ erro: 'Cole a credencial do emissor antes de transmitir.' }, 400);

  const { data: academia } = await adm
    .from('academias')
    .select('cnpj')
    .eq('id', corpo.academia_id)
    .maybeSingle();
  const cnpj = soDigitos((academia as { cnpj: string | null } | null)?.cnpj);
  if (cnpj.length !== 14) return json({ erro: 'A academia está sem CNPJ.' }, 400);

  let busca = adm
    .from('notas_fiscais')
    .select('*')
    .eq('academia_id', corpo.academia_id)
    .eq('status', 'na_fila')
    .order('numero')
    .limit(50);
  if (corpo.nota_id) busca = adm.from('notas_fiscais').select('*').eq('id', corpo.nota_id);

  const { data: notas } = await busca;
  const fila = (notas ?? []) as NotaParaEmitir[];
  if (fila.length === 0) return json({ enviadas: 0, recusadas: 0, detalhe: 'Nada na fila.' });

  let enviadas = 0;
  let recusadas = 0;
  const motivos: string[] = [];

  for (const n of fila) {
    await adm.rpc('marcar_nota_enviada', { p_nota: n.id });
    let r;
    try {
      r = await emitir(n, c as ConfigEmissor, cnpj, fetch);
    } catch (e) {
      r = { ok: false, erro: (e as Error).message };
    }
    if (r.ok) {
      await adm.rpc('marcar_nota_autorizada', {
        p_nota: n.id,
        p_numero: r.numero ?? String(n.numero),
        p_chave: r.chave ?? null,
        p_pdf: r.pdf ?? null,
        p_xml: r.xml ?? null,
        p_protocolo: r.protocolo ?? null,
      });
      enviadas += 1;
    } else {
      await adm.rpc('marcar_nota_rejeitada', { p_nota: n.id, p_erro: r.erro ?? 'Sem detalhe' });
      recusadas += 1;
      if (motivos.length < 10) motivos.push(`${n.tomador_nome}: ${r.erro}`);
    }
  }

  return json({ enviadas, recusadas, motivos });
});
