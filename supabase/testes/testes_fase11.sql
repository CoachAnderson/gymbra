-- Testes da Fase 11 (banco com auth simulado e migrações 0001 a 0012)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','rec@a.com','{"nome":"Recepção A"}'),
 ('44444444-4444-4444-4444-444444444444','prof@a.com','{"nome":"Prof Ana"}'),
 ('33333333-3333-3333-3333-333333333333','dono@b.com','{"nome":"Dono B"}'),
 ('99999999-9999-9999-9999-999999999999','labs@medeiros.com','{"nome":"Medeiros Labs"}'),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','ana@aluna.com','{"nome":"Ana"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select public.criar_academia('Academia B') as acadb \gset
reset role; insert into public.membros (academia_id, usuario_id, papel, entrou_em) values
 (:'acad','22222222-2222-2222-2222-222222222222','recepcao', current_date - 400),
 (:'acad','44444444-4444-4444-4444-444444444444','professor', current_date - 20);
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null

-- cenário com números
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total)
values (:'acad','Mensal','{musculacao}',1,120.00) returning id as plano \gset
insert into public.alunos (academia_id, nome, consentimento_lgpd_em) values (:'acad','Ana Silva', now()) returning id as ana \gset
insert into public.alunos (academia_id, nome, consentimento_lgpd_em) values (:'acad','Bruno Costa', now()) returning id as bruno \gset
insert into public.alunos (academia_id, nome, consentimento_lgpd_em) values (:'acad','Carla Dias', now()) returning id as carla \gset
select public.matricular(:'ana', :'plano', current_date - 10, 12) \g /dev/null
select public.matricular(:'bruno', :'plano', current_date - 200, 12) as mat_bruno \gset
select public.matricular(:'carla', :'plano', current_date - 100, 12) \g /dev/null
-- movimento de caixa
reset role;
insert into public.lancamentos (academia_id, tipo, valor, forma, categoria, descricao, data) values
 (:'acad','entrada', 3600, 'pix', 'Mensalidades','Recebimentos', current_date - 3),
 (:'acad','saida', 1200, 'pix', 'Aluguel','Aluguel', current_date - 3),
 (:'acad','saida', 400, 'pix', 'Marketing','Impulsionamento', current_date - 5);
update public.academias set custo_fixo_mensal = 6000 where id = :'acad';
-- um cancelamento para medir evasão e permanência
update public.matriculas set status = 'cancelada', cancelada_em = now() - interval '2 days'
 where aluno_id = :'carla';
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null

\echo '== 1. indicadores de ouro'
select json_extract_path_text(public.indicadores(:'acad'), 'alunos_ativos') as ativos,
       json_extract_path_text(public.indicadores(:'acad'), 'alunos_novos') as novos,
       json_extract_path_text(public.indicadores(:'acad'), 'cancelamentos') as cancelados,
       json_extract_path_text(public.indicadores(:'acad'), 'ticket_medio') as ticket,
       json_extract_path_text(public.indicadores(:'acad'), 'mrr') as mrr;
select json_extract_path_text(public.indicadores(:'acad'), 'receita') as receita,
       json_extract_path_text(public.indicadores(:'acad'), 'despesa') as despesa,
       json_extract_path_text(public.indicadores(:'acad'), 'resultado') as resultado,
       json_extract_path_text(public.indicadores(:'acad'), 'cac') as cac,
       json_extract_path_text(public.indicadores(:'acad'), 'ponto_equilibrio_alunos') as equilibrio;
select json_extract_path_text(public.indicadores(:'acad'), 'inadimplentes') as inadimplentes,
       json_extract_path_text(public.indicadores(:'acad'), 'inadimplencia_pct') as inad_pct,
       json_extract_path_text(public.indicadores(:'acad'), 'alunos_em_risco') as em_risco;
select 'a curva dos últimos meses', count(*) as meses from public.indicadores_mensais(:'acad', 6);
\echo '-- recepção não abre os indicadores (espera erro):'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.indicadores(:'acad');
\echo '-- academia B não vê os números de A (espera erro):'
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select public.indicadores(:'acad');

\echo '== 2. assistente responde com os dados da casa'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select json_extract_path_text(public.perguntar(:'acad', 'Quantos alunos ativos eu tenho?'), 'resposta') as r1;
select json_extract_path_text(public.perguntar(:'acad', 'Quanto entrou este mês?'), 'resposta') as r2;
select json_extract_path_text(public.perguntar(:'acad', 'Qual é o meu ticket médio?'), 'resposta') as r3;
select json_extract_path_text(public.perguntar(:'acad', 'Quem está devendo?'), 'resposta') as r4;
select json_extract_path_text(public.perguntar(:'acad', 'quem esta em risco de cancelar'), 'titulo') as t5;
select json_extract_path_text(public.perguntar(:'acad', 'Quantos alunos novos entraram este mês?'), 'resposta') as r6;
select json_extract_path_text(public.perguntar(:'acad', 'me fala uma piada'), 'titulo') as t7,
       json_array_length(json_extract_path(public.perguntar(:'acad', 'me fala uma piada'), 'sugestoes')) as sugestoes;
\echo '-- aluno tentando usar o assistente (espera erro):'
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select public.perguntar(:'acad', 'Quem está devendo?');

\echo '== 3. equipe: carreira, onboarding e avaliação'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'níveis e onboarding criados', public.semear_carreira(:'acad') as itens;
select 'tarefas do professor novo', public.abrir_onboarding('44444444-4444-4444-4444-444444444444', :'acad', current_date - 10) as tarefas;
select id as tq from public.tarefas_equipe where usuario_id = '44444444-4444-4444-4444-444444444444' order by prevista_para limit 1 \gset
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
select 'a própria pessoa conclui a tarefa dela', feita_em is not null as feita from public.concluir_tarefa_equipe(:'tq');
select 'e vê só as tarefas dela', count(*) from public.tarefas_equipe;
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.avaliacoes_equipe (academia_id, usuario_id, periodo, tecnica, atendimento, pontualidade, equipe, iniciativa, pontos_fortes, a_melhorar)
values (:'acad','44444444-4444-4444-4444-444444444444'::uuid, '4º trimestre de 2026', 5, 4, 5, 5, 3, 'Muito querido pelos alunos', 'Precisa propor mais coisas') \g /dev/null
select 'avaliação registrada', count(*) from public.avaliacoes_equipe where academia_id = :'acad';
select 'a ficha da equipe mostra a nota', nome, nivel, nota_media, tarefas_abertas
  from public.v_equipe where academia_id = :'acad' and usuario_id = '44444444-4444-4444-4444-444444444444';
select 'desempenho da equipe', nome, fichas_montadas, nota_media from public.desempenho_equipe(:'acad', current_date - 30, current_date) order by nome;
\echo '-- a pessoa vê a própria avaliação:'
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
select 'avaliações que o professor enxerga', count(*) from public.avaliacoes_equipe;
\echo '-- mas não avalia ninguém (espera erro):'
insert into public.avaliacoes_equipe (academia_id, usuario_id, periodo, tecnica)
values (:'acad', '11111111-1111-1111-1111-111111111111', 'teste', 1);
\echo '-- e não abre o desempenho da equipe (espera erro):'
select public.desempenho_equipe(:'acad', current_date - 30, current_date);
\echo '-- recepção não vê a avaliação do professor:'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'avaliações que a recepção enxerga', count(*) from public.avaliacoes_equipe;

\echo '== 4. escala da semana'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.escalas (academia_id, usuario_id, dia_semana, inicio, fim, funcao) values
 (:'acad','44444444-4444-4444-4444-444444444444', 1, '06:00','12:00','Sala de musculação'),
 (:'acad','22222222-2222-2222-2222-222222222222', 1, '14:00','22:00','Recepção') \g /dev/null
select 'escala gravada', count(*) from public.escalas where academia_id = :'acad';
\echo '-- hora de fim antes do início (espera erro):'
insert into public.escalas (academia_id, usuario_id, dia_semana, inicio, fim)
values (:'acad','44444444-4444-4444-4444-444444444444', 2, '18:00','09:00');
\echo '-- professor não monta escala (espera erro):'
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
insert into public.escalas (academia_id, usuario_id, dia_semana, inicio, fim)
values (:'acad','44444444-4444-4444-4444-444444444444', 3, '06:00','12:00');
select 'mas enxerga a escala da casa', count(*) from public.escalas;

\echo '== 5. painel da Medeiros Labs'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo '-- dono de academia não abre o painel da plataforma (espera erro):'
select public.painel_plataforma();
select public.academias_da_plataforma();
reset role; insert into public.admins_plataforma (usuario_id, nome) values ('99999999-9999-9999-9999-999999999999','Medeiros Labs');
set role authenticated; select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false) \g /dev/null
select json_extract_path_text(public.painel_plataforma(), 'academias') as academias,
       json_extract_path_text(public.painel_plataforma(), 'em_teste') as em_teste,
       json_extract_path_text(public.painel_plataforma(), 'pagantes') as pagantes,
       json_extract_path_text(public.painel_plataforma(), 'alunos_no_total') as alunos;
select 'lista das academias', nome, status, alunos from public.academias_da_plataforma() order by nome;
\echo '== fim dos testes da Fase 11'
