-- Testes das notificações push (migrações 0001 a 0014)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','rec@a.com','{"nome":"Recepção A"}'),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','ana@aluna.com','{"nome":"Ana"}'),
 ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','bruno@aluno.com','{"nome":"Bruno"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset
reset role; insert into public.membros (academia_id, usuario_id, papel) values
 (:'acad','22222222-2222-2222-2222-222222222222','recepcao');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total)
values (:'acad','Completo','{musculacao,coletivas}',12,149.90) returning id as plano \gset
insert into public.alunos (academia_id, nome, email, consentimento_lgpd_em)
values (:'acad','Ana Silva','ana@aluna.com', now()) returning id as ana \gset
insert into public.alunos (academia_id, nome, email, consentimento_lgpd_em)
values (:'acad','Bruno Costa','bruno@aluno.com', now()) returning id as bruno \gset
select public.matricular(:'ana', :'plano', current_date - 30, 12) \g /dev/null
select public.matricular(:'bruno', :'plano', current_date - 30, 12) \g /dev/null
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select public.vincular_meu_cadastro() \g /dev/null
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false) \g /dev/null
select public.vincular_meu_cadastro() \g /dev/null

\echo '== 1. o celular se inscreve'
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'Ana inscreveu o celular', aparelho, ativo from public.inscrever_aparelho(
  'https://fcm.googleapis.com/fcm/send/ana-123', 'chave-publica-ana', 'segredo-ana', :'acad', 'Android');
select 'a mesma inscrição não duplica', count(*) from public.aparelhos_push;
select public.inscrever_aparelho('https://fcm.googleapis.com/fcm/send/ana-123', 'nova-chave', 'novo-segredo', :'acad', 'Android') \g /dev/null
select 'continua um aparelho, com a chave nova', count(*), max(p256dh) from public.aparelhos_push;
select 'as preferências nascem com tudo ligado', aula_chegando, cobranca, mural from public.preferencias_aviso;
\echo '-- inscrição sem endereço (espera erro):'
select public.inscrever_aparelho('', 'a', 'b');
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false) \g /dev/null
select public.inscrever_aparelho('https://fcm.googleapis.com/fcm/send/bruno-456', 'chave-bruno', 'segredo-bruno', :'acad', 'iPhone') \g /dev/null
select 'Bruno só vê o aparelho dele', count(*) from public.aparelhos_push;

\echo '== 2. vaga que abre na fila avisa quem estava esperando'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select (current_date + 1) as amanha \gset
select extract(dow from (current_date + 1))::smallint as dow \gset
insert into public.salas (academia_id, nome, area, capacidade) values (:'acad','Sala 1','coletivas',1) returning id as sala \gset
insert into public.aulas (academia_id, nome, area, sala_id, dia_semana, hora, capacidade)
values (:'acad','Ritmo','coletivas', :'sala', :'dow', '19:00', 1) returning id as ritmo \gset
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.reservar(:'ritmo', :'ana', :'amanha') \g /dev/null
select public.reservar(:'ritmo', :'bruno', :'amanha') \g /dev/null
select 'Bruno ficou na fila', status from public.reservas where aluno_id = :'bruno';
select id as res_ana from public.reservas where aluno_id = :'ana' \gset
select public.cancelar_reserva(:'res_ana') \g /dev/null
reset role;
select 'avisou o Bruno da vaga', tipo, titulo, texto from public.fila_push
 where usuario_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb' and tipo = 'vaga_liberada';
select 'e não avisou a Ana', count(*) from public.fila_push
 where usuario_id = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' and tipo = 'vaga_liberada';

\echo '== 3. aula cancelada avisa quem tinha marcado'
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.cancelar_aula_do_dia(:'ritmo', :'amanha', 'Manutenção do ar-condicionado') \g /dev/null
reset role;
select 'avisos de cancelamento', count(*) from public.fila_push where tipo = 'aula_cancelada';
select 'com o motivo no texto', texto like '%ar-condicionado%' as tem_motivo from public.fila_push
 where tipo = 'aula_cancelada' limit 1;

\echo '== 4. treino novo e mural'
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_ficha(:'ana', 'Treino A', 'iniciante', 60) \g /dev/null
insert into public.publicacoes (academia_id, titulo, texto) values (:'acad','Feriado','Dia 25 abrimos só pela manhã.') \g /dev/null
reset role;
select 'avisou do treino novo', titulo from public.fila_push where tipo = 'treino_novo';
select 'avisou os dois alunos do mural', count(*) from public.fila_push where tipo = 'mural';

\echo '== 5. quem desliga o aviso não recebe'
set role authenticated; select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false) \g /dev/null
select 'Bruno desligou o mural', mural from public.salvar_preferencias_aviso('{"mural": false}'::jsonb);
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.publicacoes (academia_id, titulo, texto) values (:'acad','Outro recado','Teste de preferência.') \g /dev/null
reset role;
select 'o segundo recado só foi para a Ana', count(*) from public.fila_push
 where tipo = 'mural' and titulo = 'Outro recado';
select 'e não foi para o Bruno', count(*) from public.fila_push
 where tipo = 'mural' and titulo = 'Outro recado' and usuario_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

\echo '== 6. quem não inscreveu celular não entra na fila'
set role authenticated; select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false) \g /dev/null
select public.desinscrever_aparelho('https://fcm.googleapis.com/fcm/send/bruno-456') \g /dev/null
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.publicacoes (academia_id, titulo, texto) values (:'acad','Terceiro recado','Sem celular inscrito.') \g /dev/null
reset role;
select 'o terceiro recado não gerou aviso para o Bruno', count(*) from public.fila_push
 where titulo = 'Terceiro recado' and usuario_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';

\echo '== 7. a rotina monta os avisos de hora'
-- cobrança que vence amanhã
insert into public.cobrancas (academia_id, aluno_id, tipo, descricao, vencimento, valor)
values (:'acad', :'ana', 'avulsa', 'Mensalidade de teste', current_date + 1, 139.90);
select 'avisos montados pela rotina', public.montar_avisos_do_dia() as quantos;
select 'aviso de cobrança', titulo, texto from public.fila_push where tipo = 'cobranca';
select 'rodar de novo não duplica', public.montar_avisos_do_dia() as quantos;

\echo '== 8. ninguém mexe na fila dos outros'
set role authenticated; select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false) \g /dev/null
select 'Bruno vê só os avisos dele', count(*) = (select count(*) from public.fila_push f where f.usuario_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb') as so_os_dele
  from public.fila_push;
\echo '-- aluno tentando disparar aviso para outro (espera erro):'
select public.avisar('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa'::uuid, 'livre', 'Oi', 'Teste');
\echo '-- aluno tentando rodar a rotina (espera erro):'
select public.montar_avisos_do_dia();
\echo '== fim dos testes de push'
