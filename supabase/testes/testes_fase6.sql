-- Testes da Fase 6 (banco com auth simulado e migrações 0001 a 0006)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','rec@a.com','{"nome":"Recepção A"}'),
 ('33333333-3333-3333-3333-333333333333','dono@b.com','{"nome":"Dono B"}'),
 ('44444444-4444-4444-4444-444444444444','prof@a.com','{"nome":"Prof A"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select public.criar_academia('Academia B') as acadb \gset
reset role; insert into public.membros (academia_id, usuario_id, papel) values
 (:'acad','22222222-2222-2222-2222-222222222222','recepcao'), (:'acad','44444444-4444-4444-4444-444444444444','professor');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total) values (:'acad','Mensal','{musculacao}',1,129.90) returning id as plano \gset
insert into public.alunos (academia_id, nome, telefone, consentimento_lgpd_em) values (:'acad','Ana Veterana','(14) 99999-0001', now()) returning id as ana \gset

\echo '== 1. roteiro do coach de vendas'
select 'itens semeados', public.semear_roteiro(:'acad');
select public.semear_roteiro(:'acad');            -- de novo: erro
select 'perguntas e objeções', tipo, count(*) from public.roteiro_vendas group by tipo order by tipo;
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
select 'professor lê o roteiro', count(*) from public.roteiro_vendas;
insert into public.roteiro_vendas (academia_id, tipo, titulo, texto) values (:'acad','pergunta','Professor inventando','x');

\echo '== 2. parceria e oportunidade'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.parcerias (academia_id, nome, tipo, desconto_pct) values (:'acad','Prefeitura de Tupã','empresa',15) returning id as parc \gset
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
insert into public.parcerias (academia_id, nome) values (:'acad','Recepção tentando');   -- erro
insert into public.oportunidades (academia_id, nome, telefone, origem, objetivo, areas, plano_id, valor_estimado, parceria_id, indicado_por, responsavel_id, proximo_contato)
values (:'acad','Bruno Visitante','(14) 98888-0002','Indicação de amigo','Perder 10 kg até o casamento','{musculacao}', :'plano', 129.90, :'parc', :'ana', '22222222-2222-2222-2222-222222222222', current_date)
returning id as op \gset
select 'no funil', etapa, situacao, parceria_nome, indicador_nome, responsavel_nome from public.v_oportunidades where id = :'op';
-- não pode nascer ganha
insert into public.oportunidades (academia_id, nome, etapa) values (:'acad','Burla','ganha');

\echo '== 3. interações movem o funil e marcam o próximo contato'
select public.registrar_interacao(:'op', 'whatsapp', 'Respondeu, quer conhecer amanhã', 'visita_agendada', current_date + 1) is not null as registrou;
select 'etapa e retorno', etapa, proximo_contato - current_date as dias, contatos, situacao from public.v_oportunidades where id = :'op';
select public.registrar_interacao(:'op', 'presencial', 'Veio conhecer, gostou da piscina', 'visita_feita');
select public.registrar_interacao(:'op', 'whatsapp', 'tentando fechar por aqui', 'ganha');   -- erro: usar o botão certo

\echo '== 4. aula experimental'
select public.agendar_experimental(:'op', now() + interval '1 day', 'musculacao', '44444444-4444-4444-4444-444444444444') as exp \gset
select 'etapa virou experimental', etapa from public.oportunidades where id = :'op';
select 'experimental', nome, area, professor_id is not null as tem_professor, compareceu from public.experimentais where id = :'exp';
select public.agendar_experimental(:'op', now() - interval '5 days');          -- no passado: erro
select public.agendar_experimental(:'op', now() + interval '2 days', 'musculacao', '33333333-3333-3333-3333-333333333333');  -- de outra academia: erro
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
update public.experimentais set compareceu = true, observacao = 'Adorou a aula' where id = :'exp';
select 'professor confirma a presença', compareceu, observacao from public.experimentais where id = :'exp';

\echo '== 5. fechar a venda: vira aluno com origem, parceria e indicação'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.registrar_interacao(:'op', 'presencial', 'Fez proposta do mensal', 'proposta', current_date);
select public.ganhar_oportunidade(:'op') as novoaluno \gset
select 'aluno criado', nome, telefone, como_conheceu, objetivo, parceria_id is not null as tem_parceria, indicado_por is not null as tem_indicador
  from public.alunos where id = :'novoaluno';
select 'oportunidade fechada', etapa, aluno_id = :'novoaluno' as ligada, fechada_em is not null, proximo_contato from public.oportunidades where id = :'op';
select 'experimental ligada ao aluno', aluno_id = :'novoaluno' from public.experimentais where id = :'exp';
select public.registrar_interacao(:'op', 'whatsapp', 'depois de fechada');     -- erro
select public.ganhar_oportunidade(:'op');                                      -- erro
update public.oportunidades set etapa = 'proposta' where id = :'op';           -- fechada não se edita (0 linhas)
select 'continua ganha', etapa from public.oportunidades where id = :'op';

\echo '== 6. perder com motivo, e reabrir só pela gestão'
insert into public.oportunidades (academia_id, nome, telefone, origem, proximo_contato)
values (:'acad','Carla Curiosa','(14) 97777-0003','Instagram', current_date - 3) returning id as op2 \gset
select 'atrasada', situacao from public.v_oportunidades where id = :'op2';
select public.perder_oportunidade(:'op2', 'preco', 'Achou caro, foi para a academia do lado');
select 'perdida', etapa, motivo_perda, detalhe_perda from public.oportunidades where id = :'op2';
select public.reabrir_oportunidade(:'op2');            -- recepção: erro
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.reabrir_oportunidade(:'op2', 'negociacao');
select 'reaberta', etapa, motivo_perda, proximo_contato = current_date as retorno_hoje from public.oportunidades where id = :'op2';
select public.perder_oportunidade(:'op2', 'sem_resposta');

\echo '== 7. outra academia não vê o funil'
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select 'B ve', (select count(*) from public.oportunidades), (select count(*) from public.interacoes), (select count(*) from public.parcerias), (select count(*) from public.roteiro_vendas);
select public.ganhar_oportunidade(:'op2');
select public.relatorio_vendas(:'acad', current_date - 30, current_date);

\echo '== 8. professor não mexe no funil'
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
select 'professor ve oportunidades', count(*) from public.oportunidades;
select 'professor ve experimentais', count(*) from public.experimentais;
insert into public.oportunidades (academia_id, nome) values (:'acad','Professor vendendo');

\echo '== 9. relatório de vendas'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select jsonb_pretty(public.relatorio_vendas(:'acad', current_date - 30, current_date));
