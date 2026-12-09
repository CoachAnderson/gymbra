-- Testes da tabela de preços por faixa (migrações 0001 a 0020)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','rec@a.com','{"nome":"Recepção A"}'),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','ana@aluna.com','{"nome":"Ana"}'),
 ('dddddddd-dddd-dddd-dddd-dddddddddddd','admin@medeiroslabs.com','{"nome":"Anderson"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset
reset role; insert into public.membros (academia_id, usuario_id, papel) values
 (:'acad','22222222-2222-2222-2222-222222222222','recepcao');

\echo '== 1. a tabela de preços é aberta: até quem não entrou vê'
reset role; select set_config('request.jwt.claim.sub','',false) \g /dev/null
set role anon;
select nome, ate_alunos, preco_mensal, preco_anual, sob_consulta from public.tabela_de_precos();
select 'as condições do teste também', public.condicoes_do_teste();
\echo '-- mas o visitante não vê a faixa de uma academia (espera erro):'
select public.faixa_da_academia(:'acad');

\echo '== 2. academia sem aluno cai na primeira faixa'
reset role; set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select json_extract_path_text(public.faixa_da_academia(:'acad'), 'faixa') as faixa,
       json_extract_path_text(public.faixa_da_academia(:'acad'), 'preco_mensal') as mensal,
       json_extract_path_text(public.faixa_da_academia(:'acad'), 'preco_anual') as anual,
       json_extract_path_text(public.faixa_da_academia(:'acad'), 'media_alunos') as media;

\echo '== 3. com 150 alunos ativos, sobe de faixa'
reset role;
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total)
 values (:'acad','Mensal','{musculacao}',12,1200.00) returning id as plano \gset
insert into public.alunos (academia_id, nome, consentimento_lgpd_em)
 select :'acad'::uuid, 'Aluno '||g, now() from generate_series(1,150) g;
insert into public.matriculas (academia_id, aluno_id, plano_id, plano_nome, areas, duracao_meses,
  data_inicio, data_fim, valor_total, dia_vencimento, status, contrato_texto)
 select :'acad'::uuid, a.id, :'plano'::uuid, 'Mensal', '{musculacao}'::public.area_academia[], 12,
        current_date - 30, current_date + 300, 1200.00, 5, 'ativa', 'Contrato de teste'
   from public.alunos a where a.academia_id = :'acad'::uuid;
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select json_extract_path_text(public.faixa_da_academia(:'acad'), 'faixa') as faixa,
       json_extract_path_text(public.faixa_da_academia(:'acad'), 'preco_mensal') as mensal,
       json_extract_path_text(public.faixa_da_academia(:'acad'), 'ativos_hoje') as ativos;

\echo '== 4. a cobrança segue a média, não o pico'
reset role;
-- a academia teve 400 alunos por 25 dias e descadastrou tudo ontem
insert into public.medicoes_alunos (academia_id, dia, ativos)
 select :'acad'::uuid, current_date - g, 400 from generate_series(2,26) g;
insert into public.medicoes_alunos (academia_id, dia, ativos) values (:'acad', current_date - 1, 10);
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'a média segura a faixa', json_extract_path_text(public.faixa_da_academia(:'acad'), 'media_alunos') as media,
       json_extract_path_text(public.faixa_da_academia(:'acad'), 'faixa') as faixa;

\echo '== 5. a medição diária roda sozinha'
reset role; delete from public.medicoes_alunos;
select 'medidas', public.medir_alunos() as academias;
select 'guardou os ativos de hoje', ativos from public.medicoes_alunos where academia_id = :'acad';
set role authenticated;
\echo '-- o navegador não dispara a medição (espera erro):'
select public.medir_alunos();

\echo '== 6. desconto de leitor'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'sem código do livro, sem desconto',
       json_extract_path_text(public.faixa_da_academia(:'acad'), 'desconto_pct') as desconto;
reset role;
insert into public.codigos_livro (codigo, descricao, dias_teste, usos_max)
 values ('LIVRO2026', 'Leitores do livro', 30, 1000) on conflict (codigo) do nothing;
update public.academias set codigo_livro = 'LIVRO2026' where id = :'acad';
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'com o código, 30% no primeiro ano',
       json_extract_path_text(public.faixa_da_academia(:'acad'), 'desconto_pct') as desconto,
       json_extract_path_text(public.faixa_da_academia(:'acad'), 'preco_com_desconto') as com_desconto,
       json_extract_path_text(public.faixa_da_academia(:'acad'), 'preco_anual') as anual;
\echo '-- passado o prazo, o desconto acaba:'
reset role; update public.academias set criado_em = now() - interval '14 months' where id = :'acad';
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'desconto depois de 14 meses',
       json_extract_path_text(public.faixa_da_academia(:'acad'), 'desconto_pct') as desconto;

\echo '== 7. quem pode mexer no preço'
\echo '-- o dono de academia não mexe (espera erro):'
select public.salvar_faixa(null, 'Faixa pirata', 50, 1.00, 2, false, 9);
\echo '-- nem nas condições do teste (espera erro):'
select public.salvar_condicoes_do_teste(90, 90, 90, 90);
\echo '-- a recepção também não vê a faixa da academia (espera erro):'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.faixa_da_academia(:'acad');

\echo '== 8. a Medeiros Labs mexe'
select set_config('request.jwt.claim.sub','dddddddd-dddd-dddd-dddd-dddddddddddd',false) \g /dev/null
select public.assumir_plataforma() \g /dev/null
select 'faixa alterada', nome, preco_mensal from public.salvar_faixa(
  (select id from public.faixas_assinatura where ordem = 1), 'Até 100 alunos', 100, 189.00, 2, false, 1);
\echo '-- faixa sem nome (espera erro):'
select public.salvar_faixa(null, 'ab', 50, 10.00, 2, false, 8);
\echo '-- faixa com preço zero sem ser sob consulta (espera erro):'
select public.salvar_faixa(null, 'Faixa nova', 50, 0, 2, false, 8);
select 'condições alteradas', dias_teste_padrao, dias_teste_livro, desconto_leitor_pct
  from public.salvar_condicoes_do_teste(14, 30, 30, 12);
\echo '-- desconto acima de 100 (espera erro):'
select public.salvar_condicoes_do_teste(14, 30, 150, 12);
\echo '== fim dos testes de preços'
