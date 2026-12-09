-- Testes da Fase 4 (banco com auth simulado e migrações 0001 a 0004)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','rec@a.com','{"nome":"Recepção A"}'),
 ('33333333-3333-3333-3333-333333333333','dono@b.com','{"nome":"Dono B"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select public.criar_academia('Academia B') as acadb \gset
reset role; insert into public.membros (academia_id, usuario_id, papel) values (:'acad','22222222-2222-2222-2222-222222222222','recepcao');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.alunos (academia_id, nome, cpf, telefone, consentimento_lgpd_em) values (:'acad','Ana Paula','52998224725','(14) 99999-1111', now()) returning id as aluno \gset

\echo '== 1. dono cadastra produtos; recepção não cadastra'
insert into public.produtos (academia_id, nome, categoria, codigo_barras, preco_venda, estoque_minimo, centro_custo)
values (:'acad','Whey 900g','Suplementos','7891234567895', 159.90, 3, null) returning id as whey \gset
insert into public.produtos (academia_id, nome, categoria, preco_venda, centro_custo) values (:'acad','Água 500ml','Bebidas', 4.00, null) returning id as agua \gset
insert into public.produtos (academia_id, nome, categoria, preco_venda, controla_estoque, centro_custo) values (:'acad','Aula avulsa de natação','Serviços', 35.00, false, 'aquatica') returning id as aulaav \gset
-- tenta nascer com estoque (deve ser barrado pela política)
insert into public.produtos (academia_id, nome, categoria, preco_venda, estoque) values (:'acad','Burla','X', 10, 50);
-- código de barras repetido
insert into public.produtos (academia_id, nome, categoria, codigo_barras, preco_venda) values (:'acad','Outro','X','7891234567895', 10);
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
insert into public.produtos (academia_id, nome, categoria, preco_venda) values (:'acad','Recepção cria','X', 5);
-- recepção tenta mexer no estoque direto
update public.produtos set estoque = 999 where id = :'whey';
select 'estoque protegido', estoque from public.produtos where id = :'whey';

\echo '== 2. entrada de compra com custo médio ponderado'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'entrada 10 a 90', public.entrada_estoque(:'whey', 10, 90, 'caixa', 'pix', 'Distribuidora Fit');
select 'entrada 10 a 110', public.entrada_estoque(:'whey', 10, 110, 'conta', null, 'Distribuidora Fit', current_date + 15);
select 'custo medio 100', estoque, custo_medio from public.produtos where id = :'whey';
select 'saida no caixa', tipo, valor, categoria, descricao from public.lancamentos where categoria = 'Compra de produtos';
select 'conta a pagar', descricao, valor, vencimento - current_date as dias from public.contas_pagar;
select public.entrada_estoque(:'agua', 24, 1.50);
select public.entrada_estoque(:'whey', -5, 90);   -- quantidade inválida

\echo '== 3. venda à vista em dinheiro, com desconto, dividida por centro de custo'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.registrar_venda(
  jsonb_build_array(jsonb_build_object('produto', :'whey', 'quantidade', 1),
                    jsonb_build_object('produto', :'agua', 'quantidade', 2),
                    jsonb_build_object('produto', :'aulaav', 'quantidade', 1)),
  'dinheiro', null, 2.90, null, 'Visitante João') as venda1 \gset
select 'venda', numero, subtotal, desconto, total, custo_total, forma, status from public.vendas where id = :'venda1';
select 'itens', nome, quantidade, preco_unitario, custo_unitario, total from public.itens_venda where venda_id = :'venda1' order by nome;
select 'caixa da venda', centro_custo, valor, categoria, descricao from public.lancamentos where venda_id = :'venda1' order by valor desc;
select 'soma bate com o total', sum(valor) from public.lancamentos where venda_id = :'venda1';
select 'estoque baixou', nome, estoque from public.produtos where id in (:'whey', :'agua', :'aulaav') order by nome;
select 'lucro', comprador, lucro, pagamento, itens from public.v_vendas where id = :'venda1';

\echo '== 4. estoque insuficiente'
select public.registrar_venda(jsonb_build_array(jsonb_build_object('produto', :'agua', 'quantidade', 50)), 'pix');
select 'nada foi criado pela venda sem estoque', count(*) from public.vendas;

\echo '== 5. venda lançada na conta do aluno vira cobrança'
select public.registrar_venda(
  jsonb_build_array(jsonb_build_object('produto', :'whey', 'quantidade', 1, 'preco', 149.90)),
  null, :'aluno', 0, current_date + 10) as venda2 \gset
select 'venda a prazo', total, forma is null as sem_forma, pagamento from public.v_vendas where id = :'venda2';
select 'cobranca criada', tipo, descricao, valor, vencimento - current_date as dias, areas, venda_id is not null from public.cobrancas where venda_id = :'venda2';
select 'sem lancamento ainda', count(*) from public.lancamentos where venda_id = :'venda2';
-- venda a prazo sem aluno
select public.registrar_venda(jsonb_build_array(jsonb_build_object('produto', :'agua', 'quantidade', 1)), null, null);

\echo '== 6. recebimento da cobrança da loja entra no caixa como Loja'
select id as cobloja from public.cobrancas where venda_id = :'venda2' \gset
select 'recebido', public.receber_cobranca(:'cobloja', 'pix');
select 'categoria Loja', categoria, valor, centro_custo from public.lancamentos where cobranca_id = :'cobloja';
select 'venda paga', pagamento from public.v_vendas where id = :'venda2';

\echo '== 7. cancelar venda: estorna o caixa e devolve o estoque'
select public.cancelar_venda(:'venda1', 'ab');            -- motivo curto
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.cancelar_venda(:'venda1', 'Cliente desistiu');
select 'venda cancelada', status, motivo_cancelamento from public.vendas where id = :'venda1';
select 'lancamentos estornados', count(*) filter (where estornado_em is not null) as estornados, count(*) as total from public.lancamentos where venda_id = :'venda1';
select 'estoque devolvido', nome, estoque from public.produtos where id in (:'whey', :'agua') order by nome;
select public.cancelar_venda(:'venda2', 'tentativa');     -- cobrança já paga: erro

\echo '== 8. ajuste de estoque (contagem) e produto sem controle'
select 'ajuste para 8', public.ajustar_estoque(:'whey', 8, 'Contagem do mês: faltaram 2 potes');
select 'movimentos', tipo, quantidade, saldo_depois, motivo from public.movimentos_estoque where produto_id = :'whey' order by criado_em;
select public.ajustar_estoque(:'whey', 5, 'x');           -- motivo curto
select public.ajustar_estoque(:'aulaav', 5, 'Contagem');  -- não controla estoque
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.ajustar_estoque(:'whey', 100, 'Recepção tentando');

\echo '== 9. academia B não vê nada da loja de A'
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select 'B ve', (select count(*) from public.produtos), (select count(*) from public.vendas), (select count(*) from public.itens_venda), (select count(*) from public.movimentos_estoque);
select public.registrar_venda(jsonb_build_array(jsonb_build_object('produto', :'whey', 'quantidade', 1)), 'dinheiro');
select public.relatorio_loja(:'acad', current_date - 30, current_date);

\echo '== 10. lançamento manual não pode se passar por venda'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
insert into public.lancamentos (academia_id, tipo, valor, forma, categoria, venda_id) values (:'acad','entrada',10,'dinheiro','Loja', :'venda2');

\echo '== 11. relatório da loja e estoque baixo'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select jsonb_pretty(public.relatorio_loja(:'acad', current_date - 30, current_date));
select 'caixa do dia com a loja', categoria, sum(valor) from public.lancamentos where estornado_em is null group by categoria order by categoria;
