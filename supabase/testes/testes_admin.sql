-- Testes da tela de administração da plataforma (migrações 0001 a 0015)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('99999999-9999-9999-9999-999999999999','labs@medeiros.com','{"nome":"Anderson"}'),
 ('88888888-8888-8888-8888-888888888888','socio@medeiros.com','{"nome":"Sócio"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset

\echo '== 1. o primeiro administrador assume'
select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false) \g /dev/null
select 'virou admin', usuario_id = '99999999-9999-9999-9999-999999999999' as eu from public.assumir_plataforma();
\echo '-- o segundo não assume sozinho (espera erro):'
select set_config('request.jwt.claim.sub','88888888-8888-8888-8888-888888888888',false) \g /dev/null
select public.assumir_plataforma();
\echo '-- e não abre o painel (espera erro):'
select public.painel_plataforma();
select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false) \g /dev/null
select 'o admin libera o sócio', nome from public.liberar_admin('socio@medeiros.com');
select 'agora são dois', count(*) from public.admins_da_plataforma();
\echo '-- liberar quem não tem conta (espera erro):'
select public.liberar_admin('ninguem@lugar.com');
\echo '-- tirar o próprio acesso (espera erro):'
select public.tirar_admin('99999999-9999-9999-9999-999999999999');
select public.tirar_admin('88888888-8888-8888-8888-888888888888') \g /dev/null
select 'sócio removido', count(*) from public.admins_da_plataforma();

\echo '== 2. códigos do livro'
select 'código criado', codigo, dias_teste, usos_max from public.criar_codigo_livro('LIVRO2027', 'Primeira tiragem', 45, 500);
select 'o código vira maiúsculo', codigo from public.criar_codigo_livro('feira-sp', 'Feira de São Paulo', 60, 100);
\echo '-- código repetido (espera erro):'
select public.criar_codigo_livro('livro2027');
\echo '-- código curto demais (espera erro):'
select public.criar_codigo_livro('AB');
select 'lista com uso', codigo, descricao, usos, academias, ativo from public.listar_codigos_livro() order by codigo;
select 'desativar', codigo, ativo from public.mudar_codigo_livro('FEIRA-SP', false);
\echo '-- mudar código que não existe (espera erro):'
select public.mudar_codigo_livro('NAOEXISTE', false);

\echo '== 3. uma academia nasce com o código e aparece no painel'
reset role;
insert into public.codigos_livro (codigo, descricao, dias_teste) values ('TESTE123','Para o teste',30)
on conflict do nothing;
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia do Livro', null, null, 'Tupã', 'SP', 'TESTE123') as acad2 \gset
select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false) \g /dev/null
select 'o código contou o uso', codigo, usos from public.listar_codigos_livro() where codigo = 'TESTE123';
select json_extract_path_text(public.painel_plataforma(), 'academias') as academias,
       json_extract_path_text(public.painel_plataforma(), 'vieram_do_livro') as do_livro,
       json_extract_path_text(public.painel_plataforma(), 'em_teste') as em_teste;

\echo '== 4. preço e dias de teste'
select 'configuração atual', dias_teste_padrao, dias_teste_livro, preco_assinatura from public.ver_configuracoes_plataforma();
select 'preço salvo', preco_assinatura, dias_teste_padrao from public.salvar_configuracoes_plataforma(21, 45, 149.90);
\echo '-- preço negativo (espera erro):'
select public.salvar_configuracoes_plataforma(null, null, -10);
select 'o painel usa o preço novo', json_extract_path_text(public.painel_plataforma(), 'preco') as preco;

\echo '== 5. estender teste e mudar situação'
select 'teste antes', teste_ate::date from public.academias where id = :'acad2';
select 'teste depois de +30', teste_ate::date from public.estender_teste(:'acad2', 30);
\echo '-- dias fora da faixa (espera erro):'
select public.estender_teste(:'acad2', 0);
select 'virou pagante', status from public.mudar_status_academia(:'acad2', 'ativa');
select 'e o painel conta', json_extract_path_text(public.painel_plataforma(), 'pagantes') as pagantes;

\echo '== 6. a ficha de uma academia'
select json_extract_path_text(public.academia_na_plataforma(:'acad2'), 'nome') as nome,
       json_extract_path_text(public.academia_na_plataforma(:'acad2'), 'alunos') as alunos,
       json_extract_path_text(public.academia_na_plataforma(:'acad2'), 'equipe') as equipe,
       json_extract_path_text(public.academia_na_plataforma(:'acad2'), 'codigo_livro') as codigo;
\echo '-- academia que não existe (espera erro):'
select public.academia_na_plataforma('00000000-0000-0000-0000-000000000000');

\echo '== 7. dono de academia não entra em nada disso'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo '-- (esperam erro):'
select public.listar_codigos_livro();
select public.criar_codigo_livro('PIRATA');
select public.salvar_configuracoes_plataforma(999, 999, 0);
select public.estender_teste(:'acad2', 300);
select public.mudar_status_academia(:'acad2', 'ativa');
select public.academia_na_plataforma(:'acad2');
select public.admins_da_plataforma();
select 'e não vê a tabela de admins', count(*) from public.admins_plataforma;
\echo '== fim dos testes de administração'
