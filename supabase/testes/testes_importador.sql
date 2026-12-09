-- Testes do importador (migrações 0001 a 0018)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','rec@a.com','{"nome":"Recepção A"}'),
 ('99999999-9999-9999-9999-999999999999','dono@b.com','{"nome":"Dono B"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset
select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false) \g /dev/null
select public.criar_academia('Academia B') as acadb \gset
reset role; insert into public.membros (academia_id, usuario_id, papel) values
 (:'acad','22222222-2222-2222-2222-222222222222','recepcao');
-- a academia já tem uma aluna cadastrada, com o mesmo CPF que vem na planilha
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.alunos (academia_id, nome, cpf, consentimento_lgpd_em)
values (:'acad','Carla Mendes','52998224725', now()) returning id as carla \gset

\echo '== 1. abrir o lote'
select 'aberto', tipo, status, repetidos, valor_mensal from public.abrir_importacao(
  :'acad', 'alunos', 'export-evo.csv', 'EVO', '{}'::jsonb, 'completar', true, false, true);
select id as imp from public.importacoes where academia_id = :'acad' \gset
\echo '-- a recepção não abre importação (espera erro):'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.abrir_importacao(:'acad', 'alunos');
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null

\echo '== 2. mandar a planilha suja de propósito'
select 'linhas recebidas', public.enviar_linhas(:'imp', $json$[
 {"_linha":2,"nome":"João Pedro Lima","cpf":"111.444.777-35","nascimento":"02/03/1988","telefone":"(14) 99888-7766","email":"joao@teste.com","plano":"Musculação Mensal","valor":"R$ 119,90","inicio":"01/02/2026","dia_vencimento":"10","cidade":"Tupã","uf":"sp"},
 {"_linha":3,"nome":"Carla Mendes","cpf":"529.982.247-25","nascimento":"10/05/1990","telefone":"14998887766","email":"carla@teste.com"},
 {"_linha":4,"nome":"Ro","cpf":"","nascimento":""},
 {"_linha":5,"nome":"Roberto Alves","cpf":"123.456.789-00","nascimento":"1975-07-12"},
 {"_linha":6,"nome":"Lúcia Ferreira","cpf":"","email":"lucia-arroba-teste","nascimento":"20/11/1982"},
 {"_linha":7,"nome":"Marcos Dias","cpf":"","email":"marcos@teste.com","nascimento":"31/13/1990"},
 {"_linha":8,"nome":"Paula Souza","cpf":"","email":"paula@teste.com","nascimento":"15/08/2030"},
 {"_linha":9,"nome":"João Pedro Lima","cpf":"111.444.777-35","nascimento":"02/03/1988"},
 {"_linha":10,"nome":"Ana Beatriz","cpf":"","email":"ana@teste.com","plano":"Plano Que Não Existe"},
 {"_linha":11,"nome":"Pedro Henrique","cpf":"","email":"pedro@teste.com","plano":"Anual Musculação","valor":"1.438,80","meses":"12","inicio":"05/01/2026"}
]$json$::jsonb) as recebidas;

\echo '== 3. conferir (nada é gravado ainda)'
select public.conferir_importacao(:'imp') as resumo \gset
select :'resumo'::json ->> 'prontas' as prontas, :'resumo'::json ->> 'com_erro' as com_erro, :'resumo'::json ->> 'repetidas' as repetidas;
select linha, situacao, aviso from public.linhas_da_importacao(:'imp') order by linha;
select 'ninguém foi criado ainda', count(*) from public.alunos where academia_id = :'acad';

\echo '== 4. aplicar'
select public.aplicar_importacao(:'imp') as r \gset
select :'r'::json ->> 'criadas' as criadas, :'r'::json ->> 'completadas' as completadas;
select 'total de alunos agora', count(*) from public.alunos where academia_id = :'acad';
select 'Carla foi completada, não duplicada', nome, email, data_nascimento
  from public.alunos where academia_id = :'acad' and cpf = '52998224725';
select 'matrícula trazida', plano_nome, data_inicio, data_fim, dia_vencimento, valor_total, status
  from public.matriculas where academia_id = :'acad' order by plano_nome;
select 'plano criado na hora', nome, duracao_meses, valor_total from public.planos
  where academia_id = :'acad' order by nome;
select 'nenhuma cobrança foi gerada', count(*) from public.cobrancas where academia_id = :'acad';
\echo '-- aplicar de novo (espera erro):'
select public.aplicar_importacao(:'imp');

\echo '== 5. importar as cobranças em aberto'
select 'lote de cobranças', tipo from public.abrir_importacao(:'acad', 'cobrancas', 'cobrancas.csv', 'EVO');
select id as impc from public.importacoes where academia_id = :'acad' and tipo = 'cobrancas' \gset
select public.enviar_linhas(:'impc', $json$[
 {"_linha":2,"cpf":"111.444.777-35","nome":"João Pedro Lima","descricao":"Mensalidade novembro","vencimento":"10/11/2026","valor":"119,90"},
 {"_linha":3,"cpf":"111.444.777-35","nome":"João Pedro Lima","descricao":"Mensalidade dezembro","vencimento":"10/12/2026","valor":"119,90"},
 {"_linha":4,"cpf":"999.999.999-99","nome":"Fulano Que Não Existe","descricao":"Mensalidade","vencimento":"10/12/2026","valor":"100,00"},
 {"_linha":5,"cpf":"111.444.777-35","nome":"João Pedro Lima","descricao":"Sem valor","vencimento":"10/12/2026","valor":""},
 {"_linha":6,"cpf":"111.444.777-35","nome":"João Pedro Lima","descricao":"Data estranha","vencimento":"amanhã","valor":"50,00"}
]$json$::jsonb) \g /dev/null
select public.conferir_importacao(:'impc') as rc \gset
select :'rc'::json ->> 'prontas' as prontas, :'rc'::json ->> 'com_erro' as com_erro;
select linha, situacao, aviso from public.linhas_da_importacao(:'impc') where situacao = 'erro' order by linha;
select public.aplicar_importacao(:'impc') \g /dev/null
select 'cobranças importadas', descricao, vencimento, valor, status from public.cobrancas
  where academia_id = :'acad' order by vencimento;
\echo '-- conferir de novo a mesma planilha agora acusa repetida:'
select id as impc2 from public.abrir_importacao(:'acad', 'cobrancas', 'cobrancas2.csv', 'EVO') \gset
select public.enviar_linhas(:'impc2', $json$[{"_linha":2,"cpf":"111.444.777-35","descricao":"Mensalidade novembro","vencimento":"10/11/2026","valor":"119,90"}]$json$::jsonb) \g /dev/null
select public.conferir_importacao(:'impc2') as rr \gset
select :'rr'::json ->> 'repetidas' as repetidas;

\echo '== 6. desfazer'
\echo '-- desfazer as cobranças importadas:'
select public.desfazer_importacao(:'impc') as d \gset
select :'d'::json ->> 'cobrancas' as cobrancas_apagadas;
select 'sobrou', count(*) from public.cobrancas where academia_id = :'acad';
\echo '-- aluno com movimento trava o desfazer (espera erro):'
reset role;
insert into public.acessos (academia_id, aluno_id, liberado, motivo, momento)
select :'acad'::uuid, id, true, 'liberado', now() from public.alunos
 where academia_id = :'acad'::uuid and cpf = '11144477735';
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.desfazer_importacao(:'imp');
\echo '-- desfazer uma importação já desfeita (espera erro):'
select public.desfazer_importacao(:'impc');

\echo '== 6b. quando a planilha traz o total do plano, e não a mensalidade'
select id as impt from public.abrir_importacao(
  :'acad', 'alunos', 'anuais.csv', 'Pacto', '{}'::jsonb, 'ignorar', true, false, false) \gset
select public.enviar_linhas(:'impt', $json$[
 {"_linha":2,"nome":"Beatriz Nunes","email":"bia@teste.com","plano":"Anual Combo","valor":"1.438,80","meses":"12","inicio":"05/01/2026"}
]$json$::jsonb) \g /dev/null
select public.conferir_importacao(:'impt') \g /dev/null
select 'o aviso mostra o total', aviso from public.linhas_da_importacao(:'impt');
select public.aplicar_importacao(:'impt') \g /dev/null
select 'total certo, sem multiplicar', nome, duracao_meses, valor_total from public.planos
  where academia_id = :'acad' and nome = 'Anual Combo';

\echo '== 7. a academia B não alcança nada disso'
select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false) \g /dev/null
\echo '-- (espera erro):'
select public.linhas_da_importacao(:'imp');
\echo '-- (espera erro):'
select public.aplicar_importacao(:'imp');
select 'não vê os lotes da A', count(*) from public.importacoes;

\echo '== 8. o histórico'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select tipo, arquivo, status, total, prontas, com_erro, criadas, repetidos, quem
  from public.importacoes_da_academia(:'acad') order by tipo, status;
\echo '== fim dos testes do importador'
