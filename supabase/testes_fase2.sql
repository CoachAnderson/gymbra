\set ON_ERROR_STOP 0
reset role;
update public.academias set teste_ate = now() + interval '30 days' where nome like 'Academia A%';
select id as acad from public.academias where nome like 'Academia A%' \gset
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total, taxa_matricula, dias_max_trancamento, multa_cancelamento_pct)
values (:'acad','Musculação semestral','{musculacao}',6,600,50,30,20) returning id as plano \gset
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total) values (:'acad','Combo água','{musculacao,aquatica}',1,180);
insert into public.alunos (academia_id, nome, cpf, telefone, autoriza_imagem, consentimento_lgpd_em) values (:'acad','Maria Souza','52998224725','(14) 99999-1111', true, now()) returning id as aluno \gset
-- cpf duplicado
insert into public.alunos (academia_id, nome, cpf) values (:'acad','Outra','52998224725');
select 'matricula' t, public.matricular(:'aluno', :'plano', current_date, 10, 60) as mat \gset
select 'fim', data_fim, (data_inicio + interval '6 months' - interval '1 day')::date = data_fim from public.matriculas;
select 'contrato tem nome/valor', position('Maria Souza' in contrato_texto)>0, position('R$ 540,00' in contrato_texto)>0, position('R$ 90,00' in contrato_texto)>0, position('{{' in contrato_texto)=0 from public.matriculas;
-- dupla matricula
select public.matricular(:'aluno', :'plano', current_date, 10, 0);
select 'situacao', situacao, plano_atual from public.v_alunos;
-- professor (usuario 2 é coordenador agora); muda pra professor e testa
reset role; update public.membros set papel='professor' where usuario_id='22222222-2222-2222-2222-222222222222';
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'prof ve alunos', count(*) from public.v_alunos;
insert into public.alunos (academia_id, nome) values (:'acad','Prof cria');
select public.trancar_matricula(:'mat', current_date, current_date + 9, 'viagem');
-- B não vê
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select 'B ve alunos/matriculas', (select count(*) from public.alunos), (select count(*) from public.matriculas);
select public.cancelar_matricula(:'mat','outro');
-- dono tranca 10 dias
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select data_fim as fim0 from public.matriculas \gset
select public.trancar_matricula(:'mat', current_date, current_date + 9, 'viagem');
select 'trancada', status, data_fim - :'fim0'::date as dias_extra from public.matriculas;
select 'situacao', situacao from public.v_alunos;
-- excede limite (já 10, pede 25)
select public.trancar_matricula(:'mat', current_date, current_date + 24, 'x');
select public.reativar_matricula(:'mat');
select 'reativada', status, data_fim - :'fim0'::date as dias_extra_restantes, (select fim_real from public.trancamentos) from public.matriculas;
select 'multa sugerida', public.multa_sugerida(:'mat');
-- contrato publico (anon)
reset role; select contrato_token as tok from public.matriculas \gset
set role anon;
select 'anon ve contrato', aluno_nome, assinado_em is null from public.ver_contrato(:'tok');
select public.assinar_contrato(:'tok','Maria Souza','111.111.111-11');
select 'assina', public.assinar_contrato(:'tok','Maria Souza','529.982.247-25') is not null;
select public.assinar_contrato(:'tok','Maria Souza','529.982.247-25');
select 'anon ve tabela', count(*) from public.matriculas;
set role authenticated;
select public.cancelar_matricula(:'mat','mudanca','vai morar em outra cidade', 0);
select 'cancelada', status, motivo_cancelamento from public.matriculas;
select 'situacao', situacao from public.v_alunos;
select 'contrato some apos cancelar', count(*) from public.ver_contrato(:'tok');
