-- Testes do cashback e das disputas em time (migrações 0001 a 0016)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','rec@a.com','{"nome":"Recepção A"}'),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','ana@aluna.com','{"nome":"Ana"}'),
 ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','bruno@aluno.com','{"nome":"Bruno"}'),
 ('cccccccc-cccc-cccc-cccc-cccccccccccc','clara@aluna.com','{"nome":"Clara"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset
reset role; insert into public.membros (academia_id, usuario_id, papel) values
 (:'acad','22222222-2222-2222-2222-222222222222','recepcao');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total)
values (:'acad','Mensal','{musculacao}',1,120.00) returning id as plano \gset
insert into public.alunos (academia_id, nome, email, consentimento_lgpd_em) values (:'acad','Ana Silva','ana@aluna.com', now()) returning id as ana \gset
insert into public.alunos (academia_id, nome, email, consentimento_lgpd_em) values (:'acad','Bruno Costa','bruno@aluno.com', now()) returning id as bruno \gset
insert into public.alunos (academia_id, nome, email, consentimento_lgpd_em) values (:'acad','Clara Dias','clara@aluna.com', now()) returning id as clara \gset
select public.matricular(:'ana', :'plano', current_date - 10, 12) \g /dev/null
select public.matricular(:'bruno', :'plano', current_date - 10, 12) \g /dev/null
select public.matricular(:'clara', :'plano', current_date - 10, 12) \g /dev/null
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select public.vincular_meu_cadastro() \g /dev/null
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false) \g /dev/null
select public.vincular_meu_cadastro() \g /dev/null
select set_config('request.jwt.claim.sub','cccccccc-cccc-cccc-cccc-cccccccccccc',false) \g /dev/null
select public.vincular_meu_cadastro() \g /dev/null

\echo '== 1. sem cashback ligado, treinar não gera crédito'
reset role;
insert into public.acessos (academia_id, aluno_id, liberado, motivo, momento)
values (:'acad', :'ana', true, 'liberado', now() - interval '5 days');
select 'nenhum crédito', count(*) from public.creditos;

\echo '== 2. a academia liga o cashback'
update public.academias set cashback_ativo = true, cashback_por_treino = 2.00,
  cashback_teto_mes = 20.00, cashback_minimo_resgate = 10.00 where id = :'acad';
-- Ana treina 3 dias (dois no mesmo dia, para provar que conta uma vez)
insert into public.acessos (academia_id, aluno_id, liberado, motivo, momento) values
 (:'acad', :'ana', true, 'liberado', now() - interval '3 days'),
 (:'acad', :'ana', true, 'liberado', now() - interval '3 days' + interval '2 hours'),
 (:'acad', :'ana', true, 'liberado', now() - interval '2 days'),
 (:'acad', :'ana', true, 'liberado', now() - interval '1 day');
select 'três treinos, três créditos', count(*), sum(valor) from public.creditos where aluno_id = :'ana';
\echo '-- entrada barrada não gera crédito:'
insert into public.acessos (academia_id, aluno_id, liberado, motivo, momento)
values (:'acad', :'bruno', false, 'inadimplente', now());
select 'Bruno não ganhou nada', count(*) from public.creditos where aluno_id = :'bruno';
\echo '-- o teto do mês trava:'
insert into public.acessos (academia_id, aluno_id, liberado, motivo, momento)
select :'acad', :'clara', true, 'liberado', date_trunc('day', now()) - make_interval(days => d)
  from generate_series(1, 15) d;
select 'Clara treinou 15 dias e parou no teto', count(*), sum(valor) from public.creditos where aluno_id = :'clara';

\echo '== 3. o aluno vê o saldo no aplicativo'
set role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select json_extract_path_text(public.meu_cashback(:'acad'), 'saldo') as saldo,
       json_extract_path_text(public.meu_cashback(:'acad'), 'treinos_no_mes') as treinos,
       json_extract_path_text(public.meu_cashback(:'acad'), 'por_treino') as por_treino;
select 'Ana não vê o crédito dos outros', count(*) from public.creditos where aluno_id <> :'ana';

\echo '== 4. usar o crédito na mensalidade'
select id as cob from public.cobrancas where aluno_id = :'ana' and status = 'aberta' order by vencimento limit 1 \gset
\echo '-- abaixo do mínimo de resgate (espera erro):'
select public.usar_credito(:'cob');
reset role; update public.academias set cashback_minimo_resgate = 0 where id = :'acad';
set role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'valor da cobrança antes', valor from public.cobrancas where id = :'cob';
select 'depois do cashback', valor, descricao from public.usar_credito(:'cob');
select 'saldo zerou', public.saldo_credito(:'ana') as saldo;
\echo '-- usar de novo sem saldo (espera erro):'
select public.usar_credito(:'cob');
\echo '-- usar crédito na cobrança de outro aluno (espera erro):'
reset role; insert into public.creditos (academia_id, aluno_id, valor, origem, descricao)
values (:'acad', :'bruno', 50.00, 'ajuste', 'Para o teste');
insert into public.cobrancas (academia_id, aluno_id, tipo, descricao, vencimento, valor)
values (:'acad', :'bruno', 'avulsa', 'Mensalidade do Bruno', current_date + 5, 100.00) returning id as cob_bruno \gset
set role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select public.usar_credito(:'cob_bruno');

\echo '== 5. a gestão ajusta crédito na mão'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'crédito de cortesia', valor, origem from public.ajustar_credito(:'ana', 15.00, 'Cortesia pelo problema no chuveiro');
\echo '-- ajuste sem motivo (espera erro):'
select public.ajustar_credito(:'ana', 10, '');
\echo '-- recepção não ajusta crédito (espera erro):'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.ajustar_credito(:'ana', 100, 'Presente');

\echo '== 6. disputa em time entre empresas'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.parcerias (academia_id, nome, tipo) values (:'acad','Prefeitura de Tupã','empresa') returning id as empresa \gset
insert into public.desafios (academia_id, nome, descricao, tipo, meta, modo, max_por_time, premio_credito, inicio, fim)
values (:'acad','Dezembro em movimento','Quem treina mais','frequencia', 10, 'times', 5, 25.00,
        date_trunc('month', current_date)::date, (date_trunc('month', current_date) + interval '1 month - 1 day')::date)
returning id as desafio \gset
insert into public.desafios (academia_id, nome, tipo, meta, inicio, fim)
values (:'acad','Desafio individual','frequencia', 5, current_date - 10, current_date + 20)
returning id as individual \gset
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'Ana criou o time', nome, codigo is not null as tem_codigo from public.criar_time(:'desafio', 'Time da Prefeitura', :'empresa');
select codigo as cod from public.times where desafio_id = :'desafio' \gset
\echo '-- criar time em desafio individual (espera erro):'
select public.criar_time(:'individual', 'Não vale');
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false) \g /dev/null
select 'Bruno entrou pelo código', nome from public.entrar_no_time(:'cod');
\echo '-- código inventado (espera erro):'
select public.entrar_no_time('ZZZZZZ');
select set_config('request.jwt.claim.sub','cccccccc-cccc-cccc-cccc-cccccccccccc',false) \g /dev/null
select public.criar_time(:'desafio', 'Os Amigos do Treino') \g /dev/null
select 'agora são dois times', count(*) from public.times where desafio_id = :'desafio';
\echo '-- Clara tentando entrar no outro time também (espera erro):'
select public.entrar_no_time(:'cod');

\echo '== 7. a tabela da disputa'
select posicao, time_nome, empresa, pessoas, total, media, meu_time from public.ranking_times(:'desafio');
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'meu time', time_nome, aluno, feito, sou_eu from public.meu_time(:'desafio');

\echo '== 8. premiar quem bateu a meta'
reset role; update public.desafios set meta = 5 where id = :'desafio';
set role authenticated;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'premiados', public.premiar_desafio(:'desafio') as quantos;
select 'premiar de novo não repete', public.premiar_desafio(:'desafio') as quantos;
select 'crédito de prêmio', aluno_id = :'clara' as foi_a_clara, valor from public.creditos where origem = 'desafio';
\echo '-- desafio sem prêmio em crédito (espera erro):'
select public.premiar_desafio(:'individual');

\echo '== 9. relatório para a academia'
select json_extract_path_text(public.relatorio_cashback(:'acad', current_date - 60, current_date), 'distribuido') as distribuido,
       json_extract_path_text(public.relatorio_cashback(:'acad', current_date - 60, current_date), 'usado') as usado,
       json_extract_path_text(public.relatorio_cashback(:'acad', current_date - 60, current_date), 'alunos_premiados') as alunos;
\echo '-- recepção não abre o relatório (espera erro):'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.relatorio_cashback(:'acad', current_date - 60, current_date);
\echo '== fim dos testes de cashback e times'
