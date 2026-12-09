\set ON_ERROR_STOP 0
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','prof@a.com','{"nome":"Prof A"}'),
 ('33333333-3333-3333-3333-333333333333','dono@b.com','{"nome":"Dono B"}');
insert into public.codigos_livro (codigo, descricao, usos_max) values ('LIVRO2026','Livro 1a edicao', 2);
select 'perfis criados', count(*) from public.perfis;

-- Dono A cria academia com codigo do livro
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select 'cria A' t, public.criar_academia('Academia A','12.345.678/0001-90','(14) 99999-0000','Tupã','sp','livro2026') is not null;
select 'dias teste A ~30', round(extract(epoch from teste_ate-now())/86400) from public.academias;
select 'unidade criada', count(*) from public.unidades;
-- codigo invalido
select public.criar_academia('X',null,null,null,null,'NAOEXISTE');
-- tenta mudar status (deve ser ignorado)
update public.academias set status='ativa', teste_ate=now()+interval '999 days', nome='Academia A2';
select 'status protegido', status, nome, round(extract(epoch from teste_ate-now())/86400) from public.academias;
-- convite para professor
insert into public.convites (academia_id, email, papel) select id,'prof@a.com','professor' from public.academias;
-- convite para dono (deve falhar)
insert into public.convites (academia_id, email, papel) select id,'x@a.com','dono' from public.academias;

-- Dono B cria academia sem codigo; nao enxerga A
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false);
select 'cria B', public.criar_academia('Academia B') is not null;
select 'B ve academias', count(*) from public.academias;
select 'B ve convites de A', count(*) from public.convites;
select 'dias teste B ~14', round(extract(epoch from teste_ate-now())/86400) from public.academias;
-- B tenta ler unidades de A
select 'B ve unidades', count(*) from public.unidades;

-- Prof aceita convite com email certo
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false);
select 'prof antes', count(*) from public.academias;
reset role; select token as tok from public.convites limit 1 \gset
set role authenticated;
select 'ver convite', academia_nome, papel, expirado, aceito from public.ver_convite(:'tok');
select 'aceita', public.aceitar_convite(:'tok') is not null;
select 'prof depois', count(*) from public.academias;
select 'prof ve perfis da equipe', count(*) from public.perfis;
-- prof nao pode inserir unidade
insert into public.unidades (academia_id, nome) select id,'Filial' from public.academias;
-- prof tenta remover dono
select public.remover_membro((select id from public.academias), '11111111-1111-1111-1111-111111111111');
-- reusar convite
select public.aceitar_convite(:'tok');

-- Dono A: nao pode rebaixar a si mesmo sendo unico dono
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false);
select public.alterar_papel_membro((select id from public.academias), '11111111-1111-1111-1111-111111111111', 'coordenador');
select public.alterar_papel_membro((select id from public.academias), '22222222-2222-2222-2222-222222222222', 'coordenador');
select 'papel prof', papel from public.membros where usuario_id='22222222-2222-2222-2222-222222222222';
insert into public.unidades (academia_id, nome) select id,'Filial Centro' from public.academias;
select 'unidades A', count(*) from public.unidades;

-- Expira teste de A: vira somente leitura
reset role; update public.academias set teste_ate = now() - interval '1 day' where nome like 'Academia A%';
set role authenticated;
insert into public.unidades (academia_id, nome) select id,'Filial 3' from public.academias;
update public.academias set nome='Mudou';
select 'nome apos expirar (nao muda)', nome from public.academias;
select 'ainda le unidades', count(*) from public.unidades;
-- codigo com usos: 1 usado de 2
reset role; select 'usos codigo', usos from public.codigos_livro;
