-- Testes do modo suporte e das faturas (migrações 0001 a 0021)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','rec@a.com','{"nome":"Recepção A"}'),
 ('99999999-9999-9999-9999-999999999999','dono@b.com','{"nome":"Dono B"}'),
 ('dddddddd-dddd-dddd-dddd-dddddddddddd','admin@medeiroslabs.com','{"nome":"Anderson Medeiros"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset
select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false) \g /dev/null
select public.criar_academia('Academia B') as acadb \gset
reset role; insert into public.membros (academia_id, usuario_id, papel) values
 (:'acad','22222222-2222-2222-2222-222222222222','recepcao');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.alunos (academia_id, nome, consentimento_lgpd_em)
 values (:'acad','Carla Mendes', now()) returning id as carla \gset

\echo '== 1. antes de ser admin, ninguém entra em suporte'
select set_config('request.jwt.claim.sub','dddddddd-dddd-dddd-dddd-dddddddddddd',false) \g /dev/null
\echo '-- (espera erro):'
select public.entrar_no_suporte(:'acad', 'Olhando a conta do cliente');
select public.assumir_plataforma() \g /dev/null
select 'agora é admin', public.eh_admin_plataforma() as admin;

\echo '== 2. o admin ainda não enxerga a academia sem abrir suporte'
select 'papel na academia', coalesce(public.papel_em(:'acad')::text, 'nenhum') as papel;
select 'alunos que enxerga', count(*) from public.alunos;

\echo '== 3. entrar em suporte exige motivo escrito'
\echo '-- motivo curto (espera erro):'
select public.entrar_no_suporte(:'acad', 'oi');
\echo '-- academia que não existe (espera erro):'
select public.entrar_no_suporte('00000000-0000-0000-0000-000000000000', 'Conferindo um chamado de suporte');
select 'entrou', motivo, somente_leitura, vale_ate > now() as valendo
  from public.entrar_no_suporte(:'acad', 'Chamado 142: o dono não acha a tela de aulas');

\echo '== 4. agora enxerga, mas não altera'
select 'papel na academia', public.papel_em(:'acad')::text as papel;
select 'alunos que enxerga', count(*) from public.alunos;
select 'o que o suporte está vendo', json_extract_path_text(public.meu_suporte(), 'academia') as academia,
       json_extract_path_text(public.meu_suporte(), 'somente_leitura') as so_leitura;
select 'pode gravar?', public.pode_gravar(:'acad') as pode;
\echo '-- e a academia B continua fora do alcance:'
select 'papel na B', coalesce(public.papel_em(:'acadb')::text, 'nenhum') as papel;

\echo '== 5. suporte com permissão de alterar'
select 'entrou para mexer', somente_leitura from public.entrar_no_suporte(
  :'acad', 'Chamado 143: corrigir o cadastro a pedido do dono', false, 1);
select 'pode gravar agora?', public.pode_gravar(:'acad') as pode;
reset role;
select 'só uma sessão aberta por vez', count(*) from public.sessoes_suporte
  where usuario_id = 'dddddddd-dddd-dddd-dddd-dddddddddddd' and encerrada_em is null;
set role authenticated; select set_config('request.jwt.claim.sub','dddddddd-dddd-dddd-dddd-dddddddddddd',false) \g /dev/null

\echo '== 6. sair do suporte'
select 'saiu', public.sair_do_suporte() as sessoes;
select 'papel depois de sair', coalesce(public.papel_em(:'acad')::text, 'nenhum') as papel;
select 'não vê mais os alunos', count(*) from public.alunos;

\echo '== 7. o dono vê quem entrou na conta dele'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select quem, motivo, somente_leitura from public.entradas_do_suporte(:'acad') order by inicio;
\echo '-- a recepção não vê (espera erro):'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.entradas_do_suporte(:'acad');

\echo '== 8. faturas: boleto e Pix da assinatura'
select set_config('request.jwt.claim.sub','dddddddd-dddd-dddd-dddd-dddddddddddd',false) \g /dev/null
select 'fatura emitida', descricao, valor, vencimento, status from public.gerar_fatura(:'acad');
select id as fat from public.faturas_da_plataforma() limit 1 \gset
select public.gerar_fatura(:'acad') \g /dev/null
select 'emitir de novo atualiza, não duplica', count(*) from public.faturas_da_plataforma();
\echo '-- o boleto chega pelo servidor:'
reset role;
select 'boleto guardado', forma, link_boleto is not null as tem_link from public.guardar_pagamento_fatura(
  :'fat', 'mp-123', 'boleto', 'https://mp/boleto.pdf', '34191.79001 01043.510047 91020.150008 1 96610000017900');
set role authenticated; select set_config('request.jwt.claim.sub','dddddddd-dddd-dddd-dddd-dddddddddddd',false) \g /dev/null
\echo '-- o navegador não dá baixa automática (espera erro):'
select public.baixar_fatura('mp-123', 179.00);
select 'baixa na mão', status, forma, valor_pago from public.baixar_fatura_na_mao(:'fat', 'boleto');
\echo '-- baixar duas vezes (espera erro):'
select public.baixar_fatura_na_mao(:'fat', 'boleto');

\echo '== 9. o dono vê a fatura dele, e só a dele'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select descricao, valor, status, forma, linha_digitavel is not null as tem_linha
  from public.minhas_faturas(:'acad');
\echo '-- o dono da B não vê a fatura da A (espera erro):'
select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false) \g /dev/null
select public.minhas_faturas(:'acad');
select 'nem por select direto', count(*) from public.faturas_gymbra;
\echo '-- e não emite fatura para ninguém (espera erro):'
select public.gerar_fatura(:'acadb');

\echo '== 10. lote do mês e vencimento'
select set_config('request.jwt.claim.sub','dddddddd-dddd-dddd-dddd-dddddddddddd',false) \g /dev/null
select public.gerar_faturas_do_mes((current_date + interval '1 month')::date) as lote \gset
select :'lote'::json ->> 'geradas' as geradas, :'lote'::json ->> 'puladas' as puladas;
reset role; update public.faturas_gymbra set vencimento = current_date - 5
 where status = 'aberta' and academia_id = :'acad'::uuid;
select 'vencidas', public.vencer_faturas() as quantas;
set role authenticated; select set_config('request.jwt.claim.sub','dddddddd-dddd-dddd-dddd-dddddddddddd',false) \g /dev/null
select academia, competencia, valor, status from public.faturas_da_plataforma() order by competencia;

\echo '== 11. ver o aplicativo do aluno sem ser o aluno'
select public.entrar_no_suporte(:'acad', 'Chamado 144: conferir o que o aluno enxerga') \g /dev/null
select json_extract_path_text(public.espelho_do_aluno(:'carla'), 'nome') as aluno,
       json_extract_path_text(public.espelho_do_aluno(:'carla'), 'tem_conta') as tem_conta,
       json_extract_path_text(public.espelho_do_aluno(:'carla'), 'cobrancas_abertas') as abertas;
select public.sair_do_suporte() \g /dev/null
\echo '-- fora do suporte, nem o espelho (espera erro):'
select public.espelho_do_aluno(:'carla');
\echo '== fim dos testes de suporte e faturas'
