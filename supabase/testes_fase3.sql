-- Testes da Fase 3 (rodar num banco com o esquema auth simulado e as migrações 0001, 0002 e 0003)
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
reset role;
insert into public.membros (academia_id, usuario_id, papel) values (:'acad','22222222-2222-2222-2222-222222222222','recepcao'),
  (:'acad','44444444-4444-4444-4444-444444444444','professor');

set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total, taxa_matricula, dias_max_trancamento, multa_cancelamento_pct)
values (:'acad','Combo trimestral','{musculacao,aquatica}',3,600,50,30,10) returning id as plano \gset
insert into public.alunos (academia_id, nome, cpf, consentimento_lgpd_em) values (:'acad','Ana','52998224725', now()) returning id as aluno \gset

\echo '== 1. matrícula gera 3 parcelas de 200 + taxa de 50'
select public.matricular(:'aluno', :'plano', date '2026-12-08', 10, 0, null, null) as mat \gset
select tipo, parcela, vencimento, valor, areas from public.cobrancas order by tipo, parcela;

\echo '== 2. parcelas com centavos: 100 em 3x (à vista também)'
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total) values (:'acad','Cem','{coletivas}',3,100) returning id as plano2 \gset
insert into public.alunos (academia_id, nome, consentimento_lgpd_em) values (:'acad','Bia', now()) returning id as aluno2 \gset
select public.matricular(:'aluno2', :'plano2', date '2026-12-20', 5) as mat2 \gset
select 'parcelas Bia', string_agg(valor::text || ' em ' || vencimento, ' | ' order by parcela), sum(valor) from public.cobrancas where matricula_id = :'mat2';
select public.matricular(:'aluno2', :'plano2', date '2027-06-01', 5, 0, null, 7);  -- 7 parcelas num plano de 3: erro

\echo '== 3. recepção recebe a taxa em dinheiro; lançamento dividido entre as duas áreas'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select id as taxa from public.cobrancas where tipo='matricula' \gset
select 'recebido', public.receber_cobranca(:'taxa', 'dinheiro');
select 'lancamentos taxa', centro_custo, valor, categoria from public.lancamentos where cobranca_id = :'taxa' order by centro_custo;
select public.receber_cobranca(:'taxa', 'dinheiro');   -- de novo: erro
select public.estornar_cobranca(:'taxa');              -- recepção não estorna: erro

\echo '== 4. atraso: multa 2% + juros 1% ao mês pro rata'
select 'encargos 10 dias', public.valor_com_encargos(200, date '2026-11-01', date '2026-11-11', 2, 1);
select 'sem atraso', public.valor_com_encargos(200, date '2026-11-01', date '2026-11-01', 2, 1);

\echo '== 5. professor não vê cobranças; academia B não vê nada'
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
select 'prof ve cobrancas/lancamentos', (select count(*) from public.cobrancas), (select count(*) from public.lancamentos);
select public.receber_cobranca(:'taxa', 'pix');
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select 'B ve', (select count(*) from public.cobrancas), (select count(*) from public.lancamentos), (select count(*) from public.v_cobrancas);
select public.relatorio_financeiro(:'acad', date '2026-12-01', date '2026-12-31');

\echo '== 6. trancar 10 dias empurra parcelas futuras; reativar devolve'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
reset role; update public.matriculas set data_inicio = current_date - 5, data_fim = current_date + 85 where id = :'mat';
update public.cobrancas set vencimento = current_date + 20 where matricula_id = :'mat' and parcela = 2;
update public.cobrancas set vencimento = current_date + 50 where matricula_id = :'mat' and parcela = 3;
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.trancar_matricula(:'mat', current_date, current_date + 9, 'viagem');
select 'apos trancar (+10)', parcela, vencimento - current_date as dias from public.cobrancas where matricula_id = :'mat' and tipo='mensalidade' order by parcela;
select public.reativar_matricula(:'mat');
select 'apos reativar no mesmo dia (devolve 9)', parcela, vencimento - current_date as dias from public.cobrancas where matricula_id = :'mat' and tipo='mensalidade' order by parcela;

\echo '== 7. dono recebe parcela 1 por Pix com valor informado; estorna; recebe de novo'
select id as p1 from public.cobrancas where matricula_id = :'mat' and parcela = 1 \gset
select public.receber_cobranca(:'p1', 'pix', 190, current_date, 'desconto pontualidade');
select 'estornar', public.estornar_cobranca(:'p1');
select 'apos estorno', status, (select count(*) from public.lancamentos where cobranca_id=:'p1' and estornado_em is null) as ativos from public.cobrancas where id=:'p1';
select public.receber_cobranca(:'p1', 'cartao_debito');

\echo '== 8. cancelar matrícula: parcelas futuras canceladas, multa vira cobrança'
reset role; update public.cobrancas set vencimento = current_date - 3 where matricula_id = :'mat' and parcela = 2;
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.cancelar_matricula(:'mat', 'financeiro', null, 45);
select 'apos cancelar', tipo, parcela, status, valor from public.cobrancas where matricula_id = :'mat' order by tipo, parcela;
select 'aluno em atraso', cobrancas_atrasadas, valor_em_atraso from public.v_alunos where id = :'aluno';
select 'v_cobrancas atrasada', situacao, dias_atraso, valor_atualizado from public.v_cobrancas where matricula_id = :'mat' and parcela = 2;

\echo '== 9. cobrança avulsa, mudar vencimento, cancelar'
select public.criar_cobranca_avulsa(:'aluno', 'Camiseta da academia', 59.9, current_date, null) as avulsa \gset
select public.alterar_vencimento(:'avulsa', current_date + 5, 49.9);
select 'avulsa', vencimento - current_date, valor, areas from public.cobrancas where id = :'avulsa';
select public.cancelar_cobranca(:'avulsa', '');          -- sem motivo: erro
select public.cancelar_cobranca(:'avulsa', 'Desistiu da compra');
select 'avulsa cancelada', status from public.cobrancas where id = :'avulsa';

\echo '== 10. lançamentos manuais: recepção lança entrada, não lança saída'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
insert into public.lancamentos (academia_id, tipo, valor, forma, categoria, descricao) values (:'acad','entrada',12,'dinheiro','Cantina','Água');
insert into public.lancamentos (academia_id, tipo, valor, forma, categoria) values (:'acad','saida',30,'dinheiro','Limpeza');
insert into public.lancamentos (academia_id, tipo, valor, forma, categoria, cobranca_id) values (:'acad','entrada',1,'dinheiro','X', :'p1');  -- forjar vínculo: erro
insert into public.contatos_cobranca (academia_id, cobranca_id, canal) select :'acad', id, 'whatsapp' from public.cobrancas where matricula_id = :'mat' and parcela = 2;
select 'ultimo contato preenchido', ultimo_contato is not null from public.v_cobrancas where matricula_id = :'mat' and parcela = 2;

\echo '== 11. contas a pagar: dono cria repetida, paga, nasce a próxima; recepção não vê'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.lancamentos (academia_id, tipo, valor, forma, categoria) values (:'acad','saida',30,'dinheiro','Limpeza');
insert into public.contas_pagar (academia_id, descricao, fornecedor, categoria, centro_custo, vencimento, valor, repetir_mensal)
values (:'acad','Aluguel','Imobiliária','Aluguel',null, date '2026-12-10', 3500, true) returning id as conta \gset
insert into public.contas_pagar (academia_id, descricao, categoria, vencimento, valor, status, pago_em) values (:'acad','Burla','X', current_date, 1, 'paga', current_date);  -- erro
select 'proxima conta', (public.pagar_conta(:'conta', 'transferencia')) is not null;
select 'contas', descricao, vencimento, status from public.contas_pagar order by vencimento;
update public.contas_pagar set valor = 1 where id = :'conta';   -- paga não muda (0 linhas)
select 'valor mantido', valor from public.contas_pagar where id = :'conta';
select public.estornar_conta(:'conta');
select 'estornada', status, (select count(*) from public.lancamentos where conta_id = :'conta' and estornado_em is null) from public.contas_pagar where id = :'conta';
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'recepcao ve contas', count(*) from public.contas_pagar;

\echo '== 12. caixa do dia e fechamento'
select 'resumo', forma, entradas, saidas from public.resumo_caixa(:'acad', current_date) order by forma;
select public.fechar_caixa(:'acad', current_date, 100, 160, null, 'conferido') is not null as fechou;
select 'fechamento', troco_inicial, dinheiro_esperado, dinheiro_contado, diferenca from public.fechamentos_caixa;
select public.fechar_caixa(:'acad', current_date, 100, 160);  -- de novo: erro

\echo '== 13. relatório do mês (dono) e recepção bloqueada'
select public.relatorio_financeiro(:'acad', date_trunc('month', current_date)::date, current_date);
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select jsonb_pretty(public.relatorio_financeiro(:'acad', current_date - 40, current_date + 40) - 'categorias');

\echo '== 14. Mercado Pago: token inacessível; baixa pelo servidor é idempotente'
reset role;
insert into public.integracoes_mp (academia_id, token_cifrado, mp_apelido) values (:'acad', 'cifrado', 'ACADEMIA_A');
set role authenticated;
select * from public.integracoes_mp;          -- erro de permissão
select 'status mp', * from public.status_mercado_pago(:'acad');
select public.baixar_cobranca_interna(:'p1', 1, current_date, 'pix');  -- usuário comum: erro
reset role; set role service_role;
select id as p3 from public.cobrancas where matricula_id = :'mat2' and parcela = 1 \gset
select 'webhook 1a vez', public.baixar_cobranca_interna(:'p3', 33.34, current_date, 'mercado_pago', 'MP123');
select 'webhook repetido', public.baixar_cobranca_interna(:'p3', 33.34, current_date, 'mercado_pago', 'MP123');
select 'lancamentos MP', count(*) from public.lancamentos where cobranca_id = :'p3';
reset role; set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.estornar_cobranca(:'p3');   -- pago pelo MP: erro orientando devolução no MP

\echo '== 15. débito automático quita a parcela mais antiga'
reset role; update public.matriculas set mp_preapproval_id = 'PRE1', debito_automatico = 'ativo' where id = :'mat2';
set role service_role;
select 'debito', (public.baixar_debito_automatico('PRE1', 'AUTH1', 33.33, current_date) is not null);
select 'debito repetido', public.baixar_debito_automatico('PRE1', 'AUTH1', 33.33, current_date);
select 'parcelas Bia', parcela, status, forma from public.cobrancas where matricula_id = :'mat2' order by parcela;

\echo '== 16. assinatura do Gymbra'
select public.aplicar_assinatura_gymbra(:'acad', 'SUBS1', 'authorized', now() + interval '1 month');
reset role;
select 'assinatura', status, mp_assinatura_status, pago_ate > now() from public.academias where id = :'acad';
select 'ativa', public.academia_ativa(:'acad');
update public.academias set pago_ate = now() - interval '10 days' where id = :'acad';
select 'vencida ha 10 dias -> somente leitura', public.academia_ativa(:'acad');
update public.academias set pago_ate = now() - interval '3 days' where id = :'acad';
select 'vencida ha 3 dias -> tolerancia', public.academia_ativa(:'acad');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
update public.academias set pago_ate = now() + interval '5 years', multa_atraso_pct = 2, chave_pix = 'pix@a.com' where id = :'acad';
reset role; select 'pago_ate protegido', pago_ate < now(), chave_pix from public.academias where id = :'acad';
set role authenticated;
select 'preco (nao definido)', public.preco_assinatura();
update public.academias set multa_atraso_pct = 5 where id = :'acad';   -- acima de 2%: erro (CDC)
