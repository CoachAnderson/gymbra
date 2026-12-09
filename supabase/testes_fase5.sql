-- Testes da Fase 5 (banco com auth simulado e migrações 0001 a 0005)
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
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total) values (:'acad','Mensal livre','{musculacao}',1,120) returning id as plano \gset
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total, vezes_por_semana) values (:'acad','Mensal 2x','{musculacao}',1,90,2) returning id as plano2x \gset
insert into public.alunos (academia_id, nome, telefone, consentimento_lgpd_em) values
 (:'acad','Ana Paula','(14) 99999-1111', now()) returning id as ana \gset
insert into public.alunos (academia_id, nome, consentimento_lgpd_em) values (:'acad','Bruno Dias', now()) returning id as bruno \gset
insert into public.alunos (academia_id, nome, consentimento_lgpd_em) values (:'acad','Carla Souza', now()) returning id as carla \gset
select public.matricular(:'ana', :'plano', current_date - 5, 10) as matana \gset
select public.matricular(:'carla', :'plano2x', current_date - 5, 10) as matcarla \gset

\echo '== 1. credencial de QR e cartão'
select public.gerar_credencial(:'ana') as qrana \gset
select 'qr tem 24 caracteres', length(:'qrana');
select public.gerar_credencial(:'ana', 'cartao', '000123');
select 'credenciais da Ana', tipo, ativa from public.credenciais where aluno_id = :'ana' order by tipo;
select public.gerar_credencial(:'bruno', 'cartao', '000123');      -- cartão de outro aluno: erro
select public.gerar_credencial(:'ana') as qrana2 \gset
select 'ao renovar, o antigo é desativado', count(*) filter (where ativa) as ativas, count(*) as total
  from public.credenciais where aluno_id = :'ana' and tipo = 'qrcode';

\echo '== 2. aluno em dia entra (a catraca é cadastrada pelo dono)'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
insert into public.dispositivos (academia_id, nome, fabricante) values (:'acad','Recepção tentando','control_id');
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.dispositivos (academia_id, nome, fabricante, endereco) values (:'acad','Catraca da entrada','control_id','192.168.0.50');
reset role; select id as disp from public.dispositivos limit 1 \gset
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'por QR', liberado, motivo, mensagem, aluno_nome from public.acesso_por_credencial(:'acad', :'qrana2', 'qrcode', :'disp');
select 'QR velho não vale', liberado, motivo from public.acesso_por_credencial(:'acad', :'qrana', 'qrcode', :'disp');
select 'QR de outra academia', liberado, motivo from public.acesso_por_credencial(:'acadb', :'qrana2', 'qrcode');

\echo '== 3. sem matrícula, trancado e vencido'
select 'sem matricula', liberado, motivo, mensagem from public.avaliar_acesso(:'bruno');
select public.trancar_matricula(:'matana', current_date, current_date + 10, 'viagem');
select 'trancado', liberado, motivo, mensagem from public.avaliar_acesso(:'ana');
select public.reativar_matricula(:'matana');
reset role; update public.matriculas set data_fim = current_date - 1 where id = :'matana';
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'vencido', liberado, motivo, mensagem from public.avaliar_acesso(:'ana');
reset role; update public.matriculas set data_fim = current_date + 25 where id = :'matana';
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'volta a entrar', liberado, motivo from public.avaliar_acesso(:'ana');

\echo '== 4. inadimplência conforme a regra da academia (5 dias de tolerância)'
reset role; update public.cobrancas set vencimento = current_date - 3 where aluno_id = :'ana' and status = 'aberta';
set role authenticated;
select 'atraso de 3 dias ainda entra', liberado, motivo from public.avaliar_acesso(:'ana');
reset role; update public.cobrancas set vencimento = current_date - 9 where aluno_id = :'ana' and status = 'aberta';
set role authenticated;
select 'atraso de 9 dias barra', liberado, motivo, mensagem from public.avaliar_acesso(:'ana');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
update public.academias set bloqueio_dias_atraso = 0 where id = :'acad';
select 'academia que não bloqueia por atraso', liberado, motivo from public.avaliar_acesso(:'ana');
update public.academias set bloqueio_dias_atraso = 5 where id = :'acad';
reset role; update public.cobrancas set vencimento = current_date + 5 where aluno_id = :'ana' and status = 'aberta';
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null

\echo '== 5. saída nunca é barrada; a passagem barrada fica registrada'
reset role; update public.alunos set acesso_bloqueado = true, motivo_bloqueio = 'Documentação pendente' where id = :'bruno';
insert into public.credenciais (academia_id, aluno_id, tipo, valor) values (:'acad', :'bruno', 'qrcode', 'tokenbruno');
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'bloqueado na entrada', liberado, motivo, mensagem from public.acesso_por_credencial(:'acad', 'tokenbruno', 'qrcode', :'disp');
select 'saida liberada', liberado, motivo, mensagem from public.acesso_por_credencial(:'acad', 'tokenbruno', 'qrcode', :'disp', 'saida');
select 'credencial inexistente', liberado, motivo from public.acesso_por_credencial(:'acad', 'naoexiste', 'qrcode', :'disp');
select 'passagens', aluno_nome, liberado, motivo, sentido, origem from public.v_acessos order by momento;

\echo '== 6. limite de vezes por semana (plano 2x)'
reset role;
insert into public.credenciais (academia_id, aluno_id, tipo, valor) values (:'acad', :'carla', 'qrcode', 'tokencarla');
insert into public.acessos (academia_id, aluno_id, momento, liberado, motivo, origem, sentido)
values (:'acad', :'carla', date_trunc('week', now()) + interval '9 hours', true, 'liberado', 'catraca', 'entrada'),
       (:'acad', :'carla', date_trunc('week', now()) + interval '1 day 9 hours', true, 'liberado', 'catraca', 'entrada');
set role authenticated; select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'terceira vez na semana', liberado, motivo, mensagem from public.avaliar_acesso(:'carla');
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
update public.academias set cobrar_limite_semanal = false where id = :'acad';
select 'academia sem limite', liberado, motivo from public.avaliar_acesso(:'carla');
update public.academias set cobrar_limite_semanal = true where id = :'acad';

\echo '== 7. liberação médica'
update public.academias set exigir_liberacao_medica = true where id = :'acad';
select 'sem liberacao medica', liberado, motivo, mensagem from public.avaliar_acesso(:'ana');
update public.alunos set liberacao_medica_ate = current_date + 60 where id = :'ana';
select 'com liberacao medica', liberado, motivo from public.avaliar_acesso(:'ana');
update public.academias set exigir_liberacao_medica = false where id = :'acad';

\echo '== 8. liberação manual pela recepção'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.liberar_acesso_manual(:'bruno', 'Veio buscar o filho') is not null as liberou;
select public.liberar_acesso_manual(:'bruno', 'x');
select 'registro manual', liberado, motivo, observacao, autorizado_por is not null from public.acessos where motivo = 'liberacao_manual';
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
select public.liberar_acesso_manual(:'bruno', 'Professor tentando liberar');

\echo '== 9. carteirinha pelo link (sem login)'
reset role; set role anon;
select 'carteirinha', aluno_nome, academia_nome, situacao, liberado, mensagem from public.ver_carteirinha(:'qrana2');
select 'token invalido', count(*) from public.ver_carteirinha('nada');
select count(*) as alunos_visiveis from public.alunos;
reset role;

\echo '== 10. ponte: token só aparece uma vez e a lista sai pronta'
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select id as ponte, token as tokenponte from public.criar_ponte(:'acad', 'Recepção') \gset
select 'token no formato certo', :'tokenponte' like 'gpa_%' and length(:'tokenponte') = 52;
select 'o banco guarda só o resumo', token_hash = encode(sha256(:'tokenponte'::bytea), 'hex') as confere, length(token_hash) from public.pontes where id = :'ponte';
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.criar_ponte(:'acad', 'Recepção da recepção');    -- recepção não cria ponte
select 'recepcao nao ve pontes', count(*) from public.pontes;
select public.lista_acesso(:'ponte');                           -- função só do servidor
reset role; set role service_role;
select 'lista para a ponte', nome, liberado, motivo, jsonb_array_length(credenciais) as credenciais from public.lista_acesso(:'ponte') order by nome;

\echo '== 11. a ponte envia as passagens guardadas, sem duplicar'
select 'passagem offline', liberado, motivo from public.registrar_acesso(:'ana', :'disp', 'entrada', 'catraca', now() - interval '2 hours', 'cartao', 'ponte-001', :'acad');
select 'mesma passagem de novo', liberado from public.registrar_acesso(:'ana', :'disp', 'entrada', 'catraca', now() - interval '2 hours', 'cartao', 'ponte-001', :'acad');
select 'gravou uma vez só', count(*) from public.acessos where chave_externa = 'ponte-001';

\echo '== 12. academia B não vê nada'
reset role; set role authenticated; select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select 'B ve', (select count(*) from public.acessos), (select count(*) from public.credenciais), (select count(*) from public.dispositivos), (select count(*) from public.pontes);
select public.avaliar_acesso(:'ana');              -- aluno de outra academia: erro
select public.avaliar_acesso_interna(:'ana');      -- função interna: sem permissão
select public.frequencia_resumo(:'acad', current_date - 7, current_date);

\echo '== 13. frequência'
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
select 'professor ve a frequencia', (public.frequencia_resumo(:'acad', current_date - 7, current_date))->'entradas';
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select jsonb_pretty(public.frequencia_resumo(:'acad', current_date - 7, current_date) - 'por_hora' - 'por_dia');
