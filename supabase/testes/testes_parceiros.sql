-- Testes dos parceiros de check-in (Wellhub / TotalPass)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','rec@a.com','{"nome":"Recepção A"}'),
 ('33333333-3333-3333-3333-333333333333','prof@a.com','{"nome":"Professor A"}'),
 ('99999999-9999-9999-9999-999999999999','dono@b.com','{"nome":"Dono B"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset
select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false) \g /dev/null
select public.criar_academia('Academia B') as acadb \gset
reset role; insert into public.membros (academia_id, usuario_id, papel) values
 (:'acad','22222222-2222-2222-2222-222222222222','recepcao'),
 (:'acad','33333333-3333-3333-3333-333333333333','professor');

\echo '== 1. a academia cadastra o Wellhub (sem chave ainda)'
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'cadastrado', nome, tipo, automatico, valor_repasse
  from public.salvar_parceiro(:'acad','wellhub','Wellhub', 'GYM-55512', null, false, 12.50);
select id as wellhub from public.parceiros_da_academia(:'acad') where nome = 'Wellhub' \gset
\echo '-- ligar o automático sem chave (espera erro):'
select public.salvar_parceiro(:'acad','wellhub','Wellhub','GYM-55512', null, true, 12.50, true, :'wellhub');
\echo '-- parceiro inventado (espera erro):'
select public.salvar_parceiro(:'acad','smartfit','SmartFit');
select 'TotalPass também', nome from public.salvar_parceiro(:'acad','totalpass','TotalPass','TP-9', null, false, 9.00);
\echo '-- a recepção não cadastra parceiro (espera erro):'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.salvar_parceiro(:'acad','outro','Convênio da prefeitura');

\echo '== 2. a chave de API nunca sai para o navegador'
reset role;
update public.parceiros_acesso set api_key = 'chave-secreta-do-wellhub', automatico = true where id = :'wellhub'::uuid;
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'o painel só vê que existe chave', nome, tem_chave, automatico from public.parceiros_da_academia(:'acad') where nome = 'Wellhub';
\echo '-- select direto na tabela não devolve nada (nem para o dono):'
select 'nem com select direto', count(*) from public.parceiros_acesso;

\echo '== 3. a recepção valida o check-in e a catraca gira'
reset role;
insert into public.pontes (academia_id, nome, token_hash) values (:'acad'::uuid,'Recepção', 'x') returning id as ponte \gset
insert into public.dispositivos (academia_id, ponte_id, nome, fabricante, endereco, sentido, ativo)
values (:'acad'::uuid, :'ponte'::uuid,'Catraca da entrada','control_id','192.168.0.10','entrada', true);
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select json_extract_path_text(public.validar_checkin_parceiro(:'wellhub', 'abc123', 'Joana Pereira'), 'parceiro') as parceiro,
       json_extract_path_text(public.validar_checkin_parceiro(:'wellhub', 'xyz789', 'Carlos Lima'), 'catraca') as girou_catraca;
select 'acesso registrado como parceiro', count(*) from public.acessos
 where academia_id = :'acad' and origem = 'parceiro' and liberado;
select 'a ponte vê a liberação do visitante', aluno, origem from public.liberacoes_pendentes(:'acad');
\echo '-- o mesmo código de novo no mesmo dia (espera erro):'
select public.validar_checkin_parceiro(:'wellhub', 'abc123');
\echo '-- código curto (espera erro):'
select public.validar_checkin_parceiro(:'wellhub', 'ab');
\echo '-- recusa registra o histórico:'
select 'recusado', validado, resposta->>'recusado' from public.recusar_checkin_parceiro(:'wellhub','naoexiste','Sem check-in no aplicativo');
select 'acesso barrado também fica registrado', count(*) from public.acessos
 where academia_id = :'acad' and origem = 'parceiro' and not liberado;
\echo '-- o professor não valida check-in de parceiro (espera erro):'
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select public.validar_checkin_parceiro(:'wellhub','prof111');
\echo '-- a academia B não valida no parceiro da academia A (espera erro):'
select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false) \g /dev/null
select public.validar_checkin_parceiro(:'wellhub','outra111');
select 'a academia B não vê os check-ins da A', count(*) from public.checkins_parceiro;

\echo '== 4. o visitante do parceiro ocupa vaga de aula'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.definir_areas(:'acad', array['musculacao','coletivas']::public.area_academia[]) \g /dev/null
reset role;
insert into public.salas (academia_id, nome, capacidade) values (:'acad'::uuid,'Sala 1', 10) returning id as sala \gset
insert into public.aulas (academia_id, sala_id, nome, area, modo, dia_semana, hora, duracao_min, capacidade, professor_id, inicio)
values (:'acad'::uuid, :'sala'::uuid, 'Spinning', 'coletivas', 'reserva',
        extract(dow from current_date)::integer, '07:00', 50, 2,
        '33333333-3333-3333-3333-333333333333', current_date - 30) returning id as aula \gset
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'vaga 1', json_extract_path_text(public.validar_checkin_parceiro(:'wellhub','aula001','Visitante 1', :'aula'), 'ok') as ok;
select 'vaga 2', json_extract_path_text(public.validar_checkin_parceiro(:'wellhub','aula002','Visitante 2', :'aula'), 'ok') as ok;
\echo '-- terceira pessoa numa aula de 2 vagas (espera erro):'
select public.validar_checkin_parceiro(:'wellhub','aula003','Visitante 3', :'aula');

\echo '== 5. o que a recepção vê hoje'
select parceiro, codigo, visitante, aula, validado from public.checkins_de_hoje(:'acad') order by codigo;

\echo '== 6. conciliação do repasse'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select parceiro, validados, recusados, valor_unitario, previsto
  from public.conciliacao_parceiros(:'acad', current_date - 30, current_date);
select 'extrato por dia', dia, validados, previsto from public.extrato_parceiro(:'wellhub', current_date - 30, current_date);
\echo '-- a recepção não abre a conciliação (espera erro):'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.conciliacao_parceiros(:'acad', current_date - 30, current_date);

\echo '== 7. parceiro desligado não valida'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'desligado', ativo from public.desligar_parceiro(:'wellhub', false);
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
\echo '-- (espera erro):'
select public.validar_checkin_parceiro(:'wellhub','depois001');
\echo '== fim dos testes de parceiros'
