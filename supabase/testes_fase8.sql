-- Testes da Fase 8 (banco com auth simulado e migrações 0001 a 0009)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','rec@a.com','{"nome":"Recepção A"}'),
 ('33333333-3333-3333-3333-333333333333','dono@b.com','{"nome":"Dono B"}'),
 ('44444444-4444-4444-4444-444444444444','prof@a.com','{"nome":"Prof A"}'),
 ('55555555-5555-5555-5555-555555555555','prof2@a.com','{"nome":"Prof Substituto"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select public.criar_academia('Academia B') as acadb \gset
reset role; insert into public.membros (academia_id, usuario_id, papel) values
 (:'acad','22222222-2222-2222-2222-222222222222','recepcao'),
 (:'acad','44444444-4444-4444-4444-444444444444','professor'),
 (:'acad','55555555-5555-5555-5555-555555555555','professor');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null

\echo '== 1. áreas da academia ligam e desligam os módulos'
select 'começa com musculação e coletivas', areas from public.academias where id = :'acad';
select 'tem coletivas', public.tem_area(:'acad','coletivas'), 'tem piscina', public.tem_area(:'acad','aquatica');
select public.definir_areas(:'acad', array['musculacao','coletivas','aquatica','espaco_kids','personal','grupos_especiais']::public.area_academia[]) as areas;
select 'agora tem piscina', public.tem_area(:'acad','aquatica');
\echo '-- recepção não mexe nas áreas (espera erro):'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.definir_areas(:'acad', array['musculacao']::public.area_academia[]);
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo '-- lista vazia é recusada (espera erro):'
select public.definir_areas(:'acad', array[]::public.area_academia[]);

\echo '== 2. grade: sala, aula e alunos'
insert into public.salas (academia_id, nome, area, capacidade) values (:'acad','Sala 1','coletivas',3) returning id as sala \gset
insert into public.salas (academia_id, nome, area, capacidade) values (:'acad','Piscina','aquatica',12) returning id as piscina \gset
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total)
values (:'acad','Completo','{musculacao,coletivas,aquatica,grupos_especiais}',12,149.90) returning id as plano \gset
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total)
values (:'acad','Só musculação','{musculacao}',12,99.90) returning id as plano_simples \gset
insert into public.alunos (academia_id, nome, consentimento_lgpd_em) values (:'acad','Ana Reserva', now()) returning id as ana \gset
insert into public.alunos (academia_id, nome, consentimento_lgpd_em) values (:'acad','Bruno Fila', now()) returning id as bruno \gset
insert into public.alunos (academia_id, nome, consentimento_lgpd_em) values (:'acad','Clara Fila', now()) returning id as clara \gset
insert into public.alunos (academia_id, nome, consentimento_lgpd_em) values (:'acad','Davi Musculacao', now()) returning id as davi \gset
select public.matricular(:'ana', :'plano', current_date - 30, 12) \g /dev/null
select public.matricular(:'bruno', :'plano', current_date - 30, 12) \g /dev/null
select public.matricular(:'clara', :'plano', current_date - 30, 12) \g /dev/null
select public.matricular(:'davi', :'plano_simples', current_date - 30, 12) \g /dev/null
-- a aula é amanhã, capacidade 2
select (current_date + 1) as amanha \gset
select extract(dow from (current_date + 1))::smallint as dow \gset
insert into public.aulas (academia_id, nome, area, sala_id, professor_id, dia_semana, hora, capacidade)
values (:'acad','Ritmo', 'coletivas', :'sala', '44444444-4444-4444-4444-444444444444', :'dow', '19:00', 2)
returning id as ritmo \gset
select 'grade de amanhã', nome, hora, sala, professor, capacidade, vagas, status
  from public.grade(:'acad', :'amanha', :'amanha');

\echo '== 3. reserva, lotação e fila de espera'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'Ana', status, posicao_fila from public.reservar(:'ritmo', :'ana', :'amanha');
select 'Bruno', status, posicao_fila from public.reservar(:'ritmo', :'bruno', :'amanha');
select 'Clara (lotou, vai para a fila)', status, posicao_fila from public.reservar(:'ritmo', :'clara', :'amanha');
select 'vagas agora', ocupadas, fila, vagas from public.grade(:'acad', :'amanha', :'amanha');
\echo '-- reservar duas vezes o mesmo aluno (espera erro):'
select public.reservar(:'ritmo', :'ana', :'amanha');
\echo '-- plano sem a área da aula (espera erro):'
select public.reservar(:'ritmo', :'davi', :'amanha');
\echo '-- dia da semana errado (espera erro):'
select public.reservar(:'ritmo', :'ana', (:'amanha'::date + 1));
\echo '-- aluno de outra academia (espera erro):'
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select public.reservar(:'ritmo', :'ana', :'amanha');
select 'academia B não vê a grade de A', count(*) from public.grade(:'acadb', :'amanha', :'amanha');

\echo '== 4. cancelar reserva promove quem está na fila'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select id as res_ana from public.reservas where aula_id = :'ritmo' and aluno_id = :'ana' \gset
select 'cancelada', status from public.cancelar_reserva(:'res_ana');
select 'Clara subiu da fila', aluno, status, posicao_fila from public.v_reservas
 where aula_id = :'ritmo' and aluno_id = :'clara';
select 'ocupação depois', ocupadas, fila, vagas from public.grade(:'acad', :'amanha', :'amanha');

\echo '== 5. presença'
-- uma aula que já aconteceu ontem (a grade é montada pela gestão)
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select (current_date - 1) as ontem \gset
select extract(dow from (current_date - 1))::smallint as dow_ontem \gset
insert into public.aulas (academia_id, nome, area, sala_id, professor_id, dia_semana, hora, capacidade, abre_horas, fecha_min, inicio)
values (:'acad','Alongamento','coletivas', :'sala', '44444444-4444-4444-4444-444444444444', :'dow_ontem', '07:00', 10, 720, 0, current_date - 30)
returning id as along \gset
-- a reserva de ontem foi feita no dia; aqui só montamos o estado
reset role; insert into public.reservas (academia_id, aula_id, aluno_id, data, status)
values (:'acad', :'along', :'bruno', :'ontem', 'reservada') returning id as res_b \gset
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
\echo '-- reservar uma aula que já passou (espera erro):'
select public.reservar(:'along', :'clara', :'ontem');
select 'presente', status from public.marcar_presenca(:'res_b', true);
select 'a aula do dia virou realizada', status from public.ocorrencias where aula_id = :'along' and data = :'ontem';
select 'presença avulsa de quem não reservou', status from public.presenca_avulsa(:'along', :'clara', :'ontem');
\echo '-- marcar presença em aula que ainda não aconteceu (espera erro):'
select id as res_c from public.reservas where aula_id = :'ritmo' and aluno_id = :'clara' \gset
select public.marcar_presenca(:'res_c', true);

\echo '== 6. cancelar o dia e substituir professor'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'substituto', professor_id = '55555555-5555-5555-5555-555555555555' as trocou
  from public.substituir_professor(:'ritmo', :'amanha', '55555555-5555-5555-5555-555555555555');
select 'grade mostra o substituto', professor from public.grade(:'acad', :'amanha', :'amanha');
\echo '-- substituto que não é da equipe (espera erro):'
select public.substituir_professor(:'ritmo', :'amanha', '33333333-3333-3333-3333-333333333333');
\echo '-- cancelar sem motivo (espera erro):'
select public.cancelar_aula_do_dia(:'ritmo', :'amanha', '');
select 'cancelada', status, motivo from public.cancelar_aula_do_dia(:'ritmo', :'amanha', 'Manutenção do ar-condicionado');
select 'as reservas do dia caíram junto', status, count(*) from public.reservas
 where aula_id = :'ritmo' and data = :'amanha' group by status order by 1;
\echo '-- reservar em aula cancelada no dia (espera erro):'
select public.reservar(:'ritmo', :'ana', :'amanha');

\echo '== 7. turma fixa (natação): nível e lotação'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.aulas (academia_id, nome, area, sala_id, professor_id, dia_semana, hora, capacidade, modo, nivel, inicio)
values (:'acad','Natação adulto','aquatica', :'piscina', '44444444-4444-4444-4444-444444444444', :'dow', '08:00', 2, 'turma_fixa', 'Iniciante', current_date - 30)
returning id as natacao \gset
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'Ana na turma', nivel, ativa from public.matricular_turma(:'natacao', :'ana', 'Iniciante');
select 'Bruno na turma', nivel from public.matricular_turma(:'natacao', :'bruno', 'Intermediário');
\echo '-- turma cheia (espera erro):'
select public.matricular_turma(:'natacao', :'clara', 'Iniciante');
\echo '-- aula de reserva não aceita turma fixa (espera erro):'
select public.matricular_turma(:'ritmo', :'clara');
select 'turma hoje', aula, aluno, nivel from public.v_turmas where aula_id = :'natacao' order by aluno;
select id as mt_ana from public.matriculas_turma where aula_id = :'natacao' and aluno_id = :'ana' \gset
select 'saiu da turma', ativa, ate = current_date as data_de_saida from public.remover_da_turma(:'mt_ana');
select 'abriu vaga', count(*) from public.matriculas_turma where aula_id = :'natacao' and ativa;

\echo '== 8. piscina: qualidade da água'
select 'dentro do padrão', ph, cloro, dentro_do_padrao from public.registrar_agua(:'acad', :'piscina', 7.4, 1.8, 90, 28.5, 'boa');
select 'fora do padrão', ph, cloro, dentro_do_padrao, acao from public.registrar_agua(:'acad', :'piscina', 8.4, 0.4, 70, 28.0, 'regular', 'Corrigir pH e clorar');
\echo '-- academia sem a área aquática não registra água (espera erro):'
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select public.registrar_agua(:'acadb', null, 7.4, 1.8);
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null

\echo '== 9. grupos especiais: liberação médica e aferição antes da aula'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
-- turma de amanhã, para testar a reserva
insert into public.aulas (academia_id, nome, area, sala_id, professor_id, dia_semana, hora, capacidade, exige_afericao, exige_liberacao, inicio)
values (:'acad','Hipertensos','grupos_especiais', :'sala', '44444444-4444-4444-4444-444444444444', :'dow', '09:00', 10, true, true, current_date - 30)
returning id as especial \gset
-- a mesma turma no dia de hoje, para testar a presença
insert into public.aulas (academia_id, nome, area, sala_id, professor_id, dia_semana, hora, capacidade, exige_afericao, exige_liberacao, inicio)
values (:'acad','Hipertensos manhã','grupos_especiais', :'sala', '44444444-4444-4444-4444-444444444444', extract(dow from current_date)::smallint, '09:00', 10, true, true, current_date - 30)
returning id as especial_hoje \gset
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
\echo '-- sem liberação médica não reserva (espera erro):'
select public.reservar(:'especial', :'clara', :'amanha');
reset role; update public.alunos set liberacao_medica_ate = current_date + 60 where id = :'clara';
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'reservou com liberação em dia', status from public.reservar(:'especial', :'clara', :'amanha');
\echo '-- presença de hoje sem aferição (espera erro):'
select public.presenca_avulsa(:'especial_hoje', :'clara', current_date);
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
select 'pressão alta NÃO libera', pa_sistolica, liberado from public.aferir(:'clara', :'especial_hoje', 175, 105, 88);
\echo '-- aferição reprovada não libera a presença (espera erro):'
select public.presenca_avulsa(:'especial_hoje', :'clara', current_date);
select 'pressão normal libera', pa_sistolica, liberado from public.aferir(:'clara', :'especial_hoje', 128, 82, 76);
select 'agora marca presença', status from public.presenca_avulsa(:'especial_hoje', :'clara', current_date);
\echo '-- aluno sem liberação médica não entra nem pela presença avulsa (espera erro):'
select public.presenca_avulsa(:'especial_hoje', :'bruno', current_date);
\echo '-- presença em aula que ainda não aconteceu (espera erro):'
select public.presenca_avulsa(:'especial', :'clara', :'amanha');
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'recepção NÃO vê aferição (dado de saúde)', count(*) from public.afericoes;

\echo '== 10. espaço kids: entrada e saída com autorizado'
insert into public.criancas (academia_id, responsavel_id, nome, data_nascimento, alergias)
values (:'acad', :'ana', 'Lelê', current_date - interval '5 years', 'Amendoim') returning id as lele \gset
insert into public.autorizados (academia_id, crianca_id, nome, parentesco, documento)
values (:'acad', :'lele', 'Avó Rita', 'avó', '12345678900') returning id as rita \gset
select id as estada from public.checkin_kids(:'lele', 'Ana Reserva') \gset
select 'entrou', crianca, alergias, responsavel from public.v_kids where id = :'estada';
\echo '-- a mesma criança duas vezes (espera erro):'
select public.checkin_kids(:'lele', 'Ana Reserva');
\echo '-- retirar sem dizer quem (espera erro):'
select public.checkout_kids(:'estada');
\echo '-- pessoa não autorizada (espera erro):'
select public.checkout_kids(:'estada', null, '00000000-0000-0000-0000-000000000000');
select 'saiu com a avó autorizada', retirada_por, saida is not null as saiu from public.checkout_kids(:'estada', null, :'rita');
\echo '-- retirar duas vezes (espera erro):'
select public.checkout_kids(:'estada', 'Qualquer um');

\echo '== 11. personais'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.personais (academia_id, nome, cref, mensalidade, dia_vencimento)
values (:'acad','Rafael Personal','123456-G/SP', 350.00, 10) returning id as rafael \gset
select 'recebido no caixa', valor, categoria, centro_custo from public.receber_personal(:'rafael', 350.00, 'pix', 'dezembro/2026');
\echo '-- valor zerado (espera erro):'
select public.receber_personal(:'rafael', 0, 'pix');
insert into public.atendimentos_personal (academia_id, personal_id, aluno_id, hora)
values (:'acad', :'rafael', :'clara', '18:00') returning id as atend \gset
select 'atendimento registrado', count(*) from public.atendimentos_personal where personal_id = :'rafael';

\echo '== 12. ocupação das aulas com decisão sugerida'
select aula, encontros, presencas, ocupacao, decisao
  from public.relatorio_aulas(:'acad', current_date - 7, current_date)
 order by aula;
\echo '-- recepção não abre o relatório (espera erro):'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select count(*) from public.relatorio_aulas(:'acad', current_date - 7, current_date);

\echo '== 13. uma academia não alcança a outra'
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select 'B não vê aulas de A', count(*) from public.aulas;
select 'B não vê reservas de A', count(*) from public.reservas;
select 'B não vê crianças de A', count(*) from public.criancas;
select 'B não vê personais de A', count(*) from public.personais;
select 'B não vê a água de A', count(*) from public.registros_agua;
\echo '-- B tenta cancelar reserva de A (espera erro):'
select public.cancelar_reserva((select id from public.reservas limit 1));
\echo '-- B tenta ver o relatório de A (espera erro):'
select count(*) from public.relatorio_aulas(:'acad', current_date - 7, current_date);
\echo '== fim dos testes da Fase 8'
