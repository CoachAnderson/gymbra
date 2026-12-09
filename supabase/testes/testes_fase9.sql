-- Testes da Fase 9 (banco com auth simulado e migrações 0001 a 0010)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','rec@a.com','{"nome":"Recepção A"}'),
 ('33333333-3333-3333-3333-333333333333','dono@b.com','{"nome":"Dono B"}'),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','ana@aluna.com','{"nome":"Ana"}'),
 ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb','bruno@aluno.com','{"nome":"Bruno"}'),
 ('cccccccc-cccc-cccc-cccc-cccccccccccc','clara@aluna.com','{"nome":"Clara"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select public.criar_academia('Academia B') as acadb \gset
reset role; insert into public.membros (academia_id, usuario_id, papel) values
 (:'acad','22222222-2222-2222-2222-222222222222','recepcao');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null

-- cenário: dois alunos na academia A, um na B
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total)
values (:'acad','Completo','{musculacao,coletivas}',12,149.90) returning id as plano \gset
insert into public.alunos (academia_id, nome, email, consentimento_lgpd_em)
values (:'acad','Ana Silva','ANA@Aluna.com', now()) returning id as ana \gset
insert into public.alunos (academia_id, nome, consentimento_lgpd_em)
values (:'acad','Bruno Costa', now()) returning id as bruno \gset
select public.matricular(:'ana', :'plano', current_date - 30, 12) \g /dev/null
select public.matricular(:'bruno', :'plano', current_date - 30, 12) \g /dev/null
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
insert into public.alunos (academia_id, nome, email, consentimento_lgpd_em)
values (:'acadb','Clara Dias','clara@aluna.com', now()) returning id as clara \gset

\echo '== 1. primeiro acesso do aluno pelo e-mail do cadastro'
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'vinculou (e-mail com maiúsculas também vale)', academia, aluno_id = :'ana' as e_a_ana from public.vincular_meu_cadastro();
select 'minhas academias', academia, aluno from public.minhas_academias();
select 'chamar de novo não duplica', count(*) from public.vincular_meu_cadastro();

\echo '== 2. quem não tem e-mail no cadastro usa o código da recepção'
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false) \g /dev/null
\echo '-- sem e-mail no cadastro, não vincula sozinho:'
select count(*) as vinculos from public.vincular_meu_cadastro();
\echo '-- código inventado (espera erro):'
select public.usar_convite_aluno('ZZZZZZZZ');
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.gerar_convite_aluno(:'bruno') as codigo \gset
select 'recepção gerou um código de 8 letras', length(:'codigo') as tamanho;
\echo '-- gerar convite para quem já tem acesso (espera erro):'
select public.gerar_convite_aluno(:'ana');
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false) \g /dev/null
select 'Bruno entrou com o código', academia, aluno_id = :'bruno' as e_o_bruno from public.usar_convite_aluno(:'codigo');
\echo '-- o mesmo código duas vezes (espera erro):'
select public.usar_convite_aluno(:'codigo');

\echo '== 3. o aluno só enxerga o que é dele'
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'Ana vê só o próprio cadastro', count(*), max(nome) from public.alunos;
select 'Ana vê só as próprias cobranças', count(*) = (select count(*) from public.cobrancas where aluno_id = :'ana') as so_as_dela from public.cobrancas;
select 'Ana vê a própria matrícula', count(*) from public.matriculas;
select 'Ana vê os planos da academia dela', count(*) from public.planos;
select 'Ana não vê a academia B', count(*) from public.academias where id = :'acadb';
\echo '-- Ana tenta o painel da academia B (espera erro):'
select public.meu_painel(:'acadb');
\echo '-- Ana tenta apagar o próprio cadastro (espera erro ou nada apagado):'
delete from public.alunos where id = :'ana';
select 'cadastro continua lá', count(*) from public.alunos where id = :'ana';

\echo '== 4. painel do aluno'
select json_extract_path_text(public.meu_painel(:'acad'), 'nome') as nome,
       json_extract_path_text(public.meu_painel(:'acad'), 'plano') as plano,
       json_extract_path_text(public.meu_painel(:'acad'), 'em_atraso') as em_atraso;

\echo '== 5. agenda: o aluno marca e desmarca a própria aula'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select (current_date + 1) as amanha \gset
select extract(dow from (current_date + 1))::smallint as dow \gset
insert into public.salas (academia_id, nome, area, capacidade) values (:'acad','Sala 1','coletivas',1) returning id as sala \gset
insert into public.aulas (academia_id, nome, area, sala_id, dia_semana, hora, capacidade)
values (:'acad','Ritmo','coletivas', :'sala', :'dow', '19:00', 1) returning id as ritmo \gset
insert into public.aulas (academia_id, nome, area, sala_id, dia_semana, hora, capacidade, modo)
values (:'acad','Natação','coletivas', :'sala', :'dow', '08:00', 5, 'turma_fixa') returning id as fixa \gset
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'Ana reservou', status from public.reservar_minha_aula(:'ritmo', :'amanha');
select 'a grade dela mostra a reserva', nome, meu_status, vagas from public.minha_grade(:'acad', :'amanha', :'amanha') where nome = 'Ritmo';
\echo '-- turma fixa não é marcada pelo app (espera erro):'
select public.reservar_minha_aula(:'fixa', :'amanha');
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false) \g /dev/null
select 'Bruno entrou na fila (lotou)', status, posicao_fila from public.reservar_minha_aula(:'ritmo', :'amanha');
select id as res_bruno from public.reservas where aula_id = :'ritmo' and aluno_id = :'bruno' \gset
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
\echo '-- Ana tenta cancelar a reserva do Bruno (espera erro):'
select public.cancelar_minha_reserva(:'res_bruno');
select id as res_ana from public.reservas where aula_id = :'ritmo' and aluno_id = :'ana' \gset
select 'Ana cancelou a dela', status from public.cancelar_minha_reserva(:'res_ana');
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false) \g /dev/null
select 'Bruno subiu da fila sozinho', meu_status from public.minha_grade(:'acad', :'amanha', :'amanha') where nome = 'Ritmo';

\echo '== 6. treino: o aluno anota a carga só na ficha dele'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.semear_exercicios(:'acad') \g /dev/null
select id as ex from public.exercicios where academia_id = :'acad' limit 1 \gset
select public.criar_ficha(:'ana', 'Treino A', 'iniciante', 60) as ficha \gset
select public.salvar_itens_ficha(:'ficha', json_build_array(json_build_object('exercicio_id', :'ex', 'nome', 'Supino reto', 'series', 3, 'repeticoes', '12', 'ordem', 1))::jsonb) \g /dev/null
select id as item from public.ficha_itens where ficha_id = :'ficha' limit 1 \gset
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'Ana vê a ficha dela', count(*) from public.fichas;
select 'Ana vê os exercícios da ficha', count(*) from public.ficha_itens;
select 'Ana anotou a carga', carga from public.registrar_minha_carga(:'item', '42.5');
select 'a ficha guardou a última carga', carga from public.ficha_itens where id = :'item';
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false) \g /dev/null
\echo '-- Bruno tenta anotar carga na ficha da Ana (espera erro):'
select public.registrar_minha_carga(:'item', '100');
select 'Bruno não vê a ficha da Ana', count(*) from public.fichas;

\echo '== 7. desafios'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.desafios (academia_id, nome, descricao, tipo, meta, premio, inicio, fim)
values (:'acad','Dezembro em movimento','Venha 12 vezes no mês','frequencia',12,'Camiseta', date_trunc('month', current_date)::date, (date_trunc('month', current_date) + interval '1 month - 1 day')::date)
returning id as desafio \gset
insert into public.desafios (academia_id, nome, tipo, meta, inicio, fim)
values (:'acad','Desafio que já acabou','aulas',10, current_date - 60, current_date - 30)
returning id as velho \gset
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'Ana vê os desafios da academia', count(*) from public.desafios;
select 'Ana entrou', inscrito_em is not null as entrou from public.entrar_no_desafio(:'desafio');
\echo '-- entrar num desafio que já acabou (espera erro):'
select public.entrar_no_desafio(:'velho');
select set_config('request.jwt.claim.sub','bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',false) \g /dev/null
select public.entrar_no_desafio(:'desafio') \g /dev/null
-- Bruno treinou 3 dias, Ana nenhum
reset role; insert into public.acessos (academia_id, aluno_id, liberado, motivo, criado_em) values
 (:'acad', :'bruno', true, 'liberado', now() - interval '1 day'),
 (:'acad', :'bruno', true, 'liberado', now() - interval '2 days'),
 (:'acad', :'bruno', true, 'liberado', now());
set role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'ranking', posicao, aluno, feito, meta, sou_eu from public.ranking_desafio(:'desafio');
select set_config('request.jwt.claim.sub','cccccccc-cccc-cccc-cccc-cccccccccccc',false) \g /dev/null
select public.vincular_meu_cadastro() \g /dev/null
\echo '-- aluna da academia B tenta ver o ranking da A (espera erro):'
select public.ranking_desafio(:'desafio');

\echo '== 8. mural'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
insert into public.publicacoes (academia_id, titulo, texto, fixado)
values (:'acad','Feriado','Dia 25 abrimos só pela manhã.', true) returning id as post \gset
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'Ana lê o mural', titulo, autor from public.v_mural where academia_id = :'acad';
\echo '-- aluno tentando publicar no mural (espera erro):'
insert into public.publicacoes (academia_id, titulo, texto) values (:'acad','Vendo suplemento','Chama no zap');
select set_config('request.jwt.claim.sub','cccccccc-cccc-cccc-cccc-cccccccccccc',false) \g /dev/null
select 'aluna da B não lê o mural da A', count(*) from public.v_mural where academia_id = :'acad';

\echo '== 9. o dia da equipe'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select json_extract_path_text(public.meu_dia(:'acad'), 'aulas_da_casa') as aulas_hoje,
       json_extract_path_text(public.meu_dia(:'acad'), 'alunos_no_dia') as alunos_no_dia,
       json_extract_path_text(public.meu_dia(:'acad'), 'sem_ficha') as sem_ficha;
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
\echo '-- aluno tentando abrir a tela da equipe (espera erro):'
select public.meu_dia(:'acad');
\echo '-- aluno tentando chamar as funções da equipe (espera erro):'
select public.reservar(:'ritmo', :'bruno', :'amanha');
select public.relatorio_aulas(:'acad', current_date - 7, current_date);
select public.gerar_convite_aluno(:'bruno');
\echo '-- aluno tentando chamar o miolo direto (espera erro):'
select public.reservar_interna(:'ritmo', :'bruno', :'amanha');
\echo '== 10. check-in pelo aplicativo, como no Wellhub'
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
\echo '-- quem está devendo não entra, igual na catraca:'
select 'Ana devendo', liberado, motivo from public.meu_checkin(:'acad');
-- a recepção recebe o que estava em atraso
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.receber_cobranca(c.id, 'pix') from public.cobrancas c
 where c.aluno_id = :'ana' and c.status = 'aberta' and c.vencimento < current_date \g /dev/null
select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select 'Ana em dia pede para entrar', liberado, motivo, mensagem from public.meu_checkin(:'acad');
select 'apertar de novo devolve a mesma liberação', liberado, vale_ate is not null as tem_prazo from public.meu_checkin(:'acad');
select 'só uma liberação em aberto', count(*) from public.liberacoes_app where usado_em is null;
select 'o QR do app vale por poucos minutos', length(codigo) as tamanho, vale_ate > now() as valendo from public.meu_qr(:'acad');
select 'o QR é o mesmo enquanto a credencial vale', codigo = (select codigo from public.meu_qr(:'acad')) as mesmo from public.meu_qr(:'acad');
\echo '-- aluno tentando ver a fila de liberações da catraca (espera erro):'
select public.liberacoes_pendentes(:'acad');
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'a recepção (e a Ponte) vê quem pediu', aluno from public.liberacoes_pendentes(:'acad');
select id as lib from public.liberacoes_app where usado_em is null limit 1 \gset
select public.marcar_liberacao_usada(:'lib') \g /dev/null
select 'depois que a catraca girou, sai da fila', count(*) from public.liberacoes_pendentes(:'acad');
select set_config('request.jwt.claim.sub','cccccccc-cccc-cccc-cccc-cccccccccccc',false) \g /dev/null
\echo '-- aluna da academia B tentando check-in na A (espera erro):'
select public.meu_checkin(:'acad');
\echo '== fim dos testes da Fase 9'
