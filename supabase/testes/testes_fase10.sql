-- Testes da Fase 10 (banco com auth simulado e migrações 0001 a 0011)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','rec@a.com','{"nome":"Recepção A"}'),
 ('33333333-3333-3333-3333-333333333333','dono@b.com','{"nome":"Dono B"}'),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','ana@aluna.com','{"nome":"Ana"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select public.criar_academia('Academia B') as acadb \gset
reset role; insert into public.membros (academia_id, usuario_id, papel) values
 (:'acad','22222222-2222-2222-2222-222222222222','recepcao');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null

\echo '== 1. o plano dos 90 dias vem pronto e abre sozinho na matrícula'
select 'tarefas do modelo', public.semear_90dias(:'acad') as criadas;
select 'rodar de novo não duplica', public.semear_90dias(:'acad') as criadas;
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total)
values (:'acad','Mensal','{musculacao}',1,99.90) returning id as plano \gset
insert into public.alunos (academia_id, nome, telefone, email, data_nascimento, consentimento_lgpd_em)
values (:'acad','Ana Silva','14999990000','ana@aluna.com', current_date - interval '30 years', now()) returning id as ana \gset
insert into public.alunos (academia_id, nome, telefone, data_nascimento, consentimento_lgpd_em)
values (:'acad','Bruno Costa','14999991111', (current_date - interval '25 years')::date, now()) returning id as bruno \gset
insert into public.alunos (academia_id, nome, telefone, consentimento_lgpd_em)
values (:'acad','Carla Dias','14999992222', now()) returning id as carla \gset
select public.matricular(:'ana', :'plano', current_date - 20, 12) \g /dev/null
select public.matricular(:'bruno', :'plano', current_date - 60, 12) \g /dev/null
select public.matricular(:'carla', :'plano', current_date - 5, 12) \g /dev/null
select 'Ana ganhou as 9 tarefas', count(*) from public.tarefas_aluno where aluno_id = :'ana';
select 'com datas a partir da matrícula', min(prevista_para) = current_date - 19 as primeira
  from public.tarefas_aluno where aluno_id = :'ana';
select 'tarefas atrasadas aparecem marcadas', count(*) from public.v_tarefas
 where aluno_id = :'ana' and atrasada;
select id as tarefa from public.tarefas_aluno where aluno_id = :'ana' order by prevista_para limit 1 \gset
select 'concluir a tarefa', feita_em is not null as feita from public.concluir_tarefa(:'tarefa', 'Liguei, gostou do treino');
\echo '-- aluno tentando concluir tarefa (espera erro):'
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select public.vincular_meu_cadastro() \g /dev/null
select public.concluir_tarefa(:'tarefa');
select 'aluno não vê as tarefas da equipe', count(*) from public.tarefas_aluno;

\echo '== 2. radar de evasão'
set role postgres;
-- Bruno vinha direto e parou há 20 dias; Carla veio ontem
insert into public.acessos (academia_id, aluno_id, liberado, motivo, criado_em)
select :'acad', :'bruno', true, 'liberado', now() - make_interval(days => d)
  from generate_series(20, 60, 3) d;
insert into public.acessos (academia_id, aluno_id, liberado, motivo, criado_em) values
 (:'acad', :'carla', true, 'liberado', now() - interval '1 day'),
 (:'acad', :'carla', true, 'liberado', now() - interval '4 days');
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select nome, risco, nivel, dias_sem_vir, motivos, acao from public.radar_evasao(:'acad');
\echo '-- aluno tentando abrir o radar (espera erro):'
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select public.radar_evasao(:'acad');
\echo '-- academia B não enxerga os alunos de A:'
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select public.radar_evasao(:'acad');

\echo '== 3. registrar o contato com o aluno'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'contato gravado', canal, resultado from public.registrar_contato(:'bruno', 'Sumiu há 20 dias', 'whatsapp', 'Oi Bruno, senti sua falta', 'vai_voltar');
\echo '-- contato sem motivo (espera erro):'
select public.registrar_contato(:'bruno', '');
select 'o radar mostra o último contato', ultimo_contato = current_date as hoje
  from public.radar_evasao(:'acad') where aluno_id = :'bruno';

\echo '== 4. mensagens prontas para o WhatsApp'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'modelos criados', public.semear_mensagens(:'acad') as criados;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'mensagem de ausência', texto from public.mensagem_para(:'bruno', 'ausencia');
select 'mensagem de atraso', texto from public.mensagem_para(:'ana', 'atraso');
\echo '-- chave que não existe (espera erro):'
select public.mensagem_para(:'ana', 'nao_existe');
\echo '-- aluno tentando montar mensagem (espera erro):'
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select public.mensagem_para(:'ana', 'ausencia');

\echo '== 5. quem avisar hoje'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select tipo, aluno, detalhe from public.avisos_de_hoje(:'acad') order by tipo, aluno;

\echo '== 6. pesquisa NPS'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.pesquisas (academia_id, nome) values (:'acad','Satisfação de dezembro') returning id as pesq \gset
select 'convidados', public.abrir_pesquisa(:'pesq') as quantos;
select 'abrir de novo não duplica', public.abrir_pesquisa(:'pesq') as quantos;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'a pesquisa aparece para a aluna', pesquisa, pergunta from public.minha_pesquisa(:'acad');
select resposta_id as resp from public.minha_pesquisa(:'acad') \gset
\echo '-- nota fora de 0 a 10 (espera erro):'
select public.responder_nps(:'resp', 11::smallint);
select 'Ana respondeu', nota, comentario is not null as comentou from public.responder_nps(:'resp', 5::smallint, 'O chuveiro vive frio');
\echo '-- responder duas vezes (espera erro):'
select public.responder_nps(:'resp', 9::smallint);
select 'não aparece mais para ela', count(*) from public.minha_pesquisa(:'acad');
-- os outros respondem
set role postgres;
update public.respostas_nps set nota = 10, respondida_em = now() where aluno_id = :'bruno';
update public.respostas_nps set nota = 8, respondida_em = now() where aluno_id = :'carla';
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select json_extract_path_text(public.resumo_nps(:'acad'), 'responderam') as responderam,
       json_extract_path_text(public.resumo_nps(:'acad'), 'promotores') as promotores,
       json_extract_path_text(public.resumo_nps(:'acad'), 'detratores') as detratores,
       json_extract_path_text(public.resumo_nps(:'acad'), 'nps') as nps,
       json_extract_path_text(public.resumo_nps(:'acad'), 'detratores_sem_retorno') as sem_retorno;
select 'quem reclamou aparece para a equipe', aluno, nota, grupo, comentario from public.v_nps
 where academia_id = :'acad' and grupo = 'detrator';
select 'o radar soma a nota baixa', risco, 'deu nota 5 na pesquisa' = any(motivos) as conta_a_nota
  from public.radar_evasao(:'acad') where aluno_id = :'ana';
select public.marcar_nps_tratado(:'resp') \g /dev/null
select 'depois do retorno some da fila', json_extract_path_text(public.resumo_nps(:'acad'), 'detratores_sem_retorno') as sem_retorno;
\echo '-- aluna vê só a resposta dela:'
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'respostas que a aluna enxerga', count(*) from public.respostas_nps;

\echo '== 7. TV da academia'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.publicacoes (academia_id, titulo, texto, fixado)
values (:'acad','Feriado','Dia 25 abrimos só pela manhã.', true) \g /dev/null
insert into public.anunciantes (academia_id, nome, telefone, valor_mensal, dia_vencimento)
values (:'acad','Padaria do Zé','14999993333', 300.00, 10) returning id as ze \gset
insert into public.anuncios (academia_id, anunciante_id, titulo, texto, segundos)
values (:'acad', :'ze', 'Padaria do Zé','Pão quente das 6h às 20h. 10% para aluno.', 12) \g /dev/null
insert into public.anuncios (academia_id, titulo, texto, inicio, fim)
values (:'acad','Anúncio vencido','Não deve aparecer', current_date - 30, current_date - 1) \g /dev/null
select token as tv from public.criar_tela(:'acad', 'TV da recepção') \gset
select 'tela criada com token', left(:'tv', 3) = 'tv_' as formato;
reset role;
select 'a TV da parede lê sem login', json_extract_path_text(public.tv(:'tv'), 'academia') as academia,
       json_array_length(json_extract_path(public.tv(:'tv'), 'anuncios')::json) as anuncios,
       json_array_length(json_extract_path(public.tv(:'tv'), 'mural')::json) as mural,
       json_array_length(json_extract_path(public.tv(:'tv'), 'aniversarios')::json) as aniversarios;
\echo '-- token inventado (espera erro):'
select public.tv('tv_naoexiste');
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'anunciante pago entra no caixa', valor, categoria, centro_custo from public.receber_anunciante(:'ze', 300.00, 'pix', 'dezembro/2026');
\echo '-- recepção não cria tela (espera erro):'
select public.criar_tela(:'acad', 'TV da sala');
\echo '-- academia B não vê os anunciantes de A:'
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select 'anunciantes que B vê', count(*) from public.anunciantes;
select 'telas que B vê', count(*) from public.telas;
\echo '== fim dos testes da Fase 10'
