-- Testes da nota fiscal (migrações 0001 a 0019)
\set ON_ERROR_STOP 0
\pset footer off
insert into auth.users (id, email, raw_user_meta_data) values
 ('11111111-1111-1111-1111-111111111111','dono@a.com','{"nome":"Dono A"}'),
 ('22222222-2222-2222-2222-222222222222','rec@a.com','{"nome":"Recepção A"}'),
 ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa','ana@aluna.com','{"nome":"Ana"}'),
 ('99999999-9999-9999-9999-999999999999','dono@b.com','{"nome":"Dono B"}');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.criar_academia('Academia A') as acad \gset
select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false) \g /dev/null
select public.criar_academia('Academia B') as acadb \gset
reset role; insert into public.membros (academia_id, usuario_id, papel) values
 (:'acad','22222222-2222-2222-2222-222222222222','recepcao');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total)
 values (:'acad','Mensal','{musculacao}',1,120.00) returning id as plano \gset
-- Ana tem endereço completo; Bruno não tem
insert into public.alunos (academia_id, nome, cpf, email, logradouro, numero, bairro, cidade, uf, consentimento_lgpd_em)
 values (:'acad','Ana Silva','52998224725','ana@aluna.com','Rua Grécia','30','Vila Europa','Tupã','SP', now())
 returning id as ana \gset
insert into public.alunos (academia_id, nome, consentimento_lgpd_em)
 values (:'acad','Bruno Costa', now()) returning id as bruno \gset
select public.matricular(:'ana', :'plano', current_date - 5, 10) \g /dev/null
select public.matricular(:'bruno', :'plano', current_date - 5, 10) \g /dev/null

\echo '== 1. ligar a nota exige os dados certos'
\echo '-- sem CNPJ na academia (espera erro):'
select public.salvar_fiscal(:'acad', true, 'Academia A LTDA', '12345', 'simples', '3555000', '060400', 'Mensalidade', 2.5, false, 0, 0, '1', 'focus', 'homologacao', 'chave-de-teste-123');
reset role; update public.academias set cnpj = '11222333000181' where id = :'acad';
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
\echo '-- código IBGE com menos de 7 dígitos (espera erro):'
select public.salvar_fiscal(:'acad', true, 'Academia A LTDA', '12345', 'simples', '355500', '060400', 'Mensalidade', 2.5, false, 0, 0, '1', 'focus', 'homologacao', 'chave-de-teste-123');
\echo '-- código de serviço errado (espera erro):'
select public.salvar_fiscal(:'acad', true, 'Academia A LTDA', '12345', 'simples', '3555000', '6.04', 'Mensalidade', 2.5);
\echo '-- sem escolher emissor (espera erro):'
select public.salvar_fiscal(:'acad', true, 'Academia A LTDA', '12345', 'simples', '3555000', '060400', 'Mensalidade', 2.5, false, 0, 0, '1', 'nenhum');
\echo '-- emissor sem credencial (espera erro):'
select public.salvar_fiscal(:'acad', true, 'Academia A LTDA', '12345', 'simples', '3555000', '060400', 'Mensalidade', 2.5, false, 0, 0, '1', 'focus', 'homologacao', null);
\echo '-- ISS retido com alíquota abaixo de 1,8% (espera erro):'
select public.salvar_fiscal(:'acad', true, 'Academia A LTDA', '12345', 'simples', '3555000', '060400', 'Mensalidade', 1.0, true, 0, 0, '1', 'focus', 'homologacao', 'chave-de-teste-123');
\echo '-- agora vai:'
select 'ligado', ativo, codigo_servico, aliquota_iss, serie, proximo_numero
 from public.salvar_fiscal(:'acad', true, 'Academia A LTDA', '12.345', 'simples', '3555000', '060400',
   'Mensalidade de prática de atividade física', 2.5, false, 6.0, 2.5, '1', 'focus', 'homologacao', 'chave-de-teste-123');
\echo '-- a credencial não aparece no painel:'
select 'o painel só vê que existe', tem_credencial, emissor, ambiente from public.ver_fiscal(:'acad');
select 'nem com select direto', count(*) from public.config_fiscal;
\echo '-- a recepção não configura (espera erro):'
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select public.ver_fiscal(:'acad');

\echo '== 2. a nota sai da cobrança recebida'
select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select id as cob from public.cobrancas where aluno_id = :'ana' and status = 'aberta' order by vencimento limit 1 \gset
\echo '-- cobrança em aberto (espera erro):'
select public.gerar_nota(:'cob');
select public.receber_cobranca(:'cob', 'pix', 120.00) \g /dev/null
select 'nota gerada', numero, serie, valor_servico, aliquota_iss, valor_iss, iss_retido, valor_liquido, status
 from public.gerar_nota(:'cob');
select 'o número andou', proximo_numero from public.ver_fiscal(:'acad');
\echo '-- a mesma cobrança duas vezes (espera erro):'
select public.gerar_nota(:'cob');

\echo '== 3. ISS retido cobra o cadastro completo'
reset role; update public.config_fiscal set iss_retido_padrao = true, aliquota_iss = 2.5 where academia_id = :'acad';
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select id as cobb from public.cobrancas where aluno_id = :'bruno' and status = 'aberta' order by vencimento limit 1 \gset
select public.receber_cobranca(:'cobb', 'dinheiro', 120.00) \g /dev/null
\echo '-- Bruno não tem CPF nem endereço (espera erro):'
select public.gerar_nota(:'cobb');
\echo '-- com a Ana, que tem cadastro completo, o ISS é retido e o líquido cai:'
reset role;
insert into public.cobrancas (academia_id, aluno_id, tipo, descricao, vencimento, valor)
values (:'acad'::uuid, :'ana'::uuid, 'avulsa', 'Avaliação física', current_date, 80.00)
returning id as cob2 \gset
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select public.receber_cobranca(:'cob2', 'pix', 80.00) \g /dev/null
select 'retida', valor_servico, valor_iss, iss_retido, valor_liquido from public.gerar_nota(:'cob2');
reset role; update public.config_fiscal set iss_retido_padrao = false where academia_id = :'acad';
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null

\echo '== 4. o que o emissor devolve'
select id as nota from public.notas_fiscais where academia_id = :'acad' order by numero limit 1 \gset
\echo '-- o navegador não marca nota como autorizada (espera erro):'
select public.marcar_nota_autorizada(:'nota', '2026000123');
reset role;
select 'autorizada pelo servidor', numero_nfse, status
 from public.marcar_nota_autorizada(:'nota', '2026000123', 'NFS35550001122233300018100000000012345', 'https://exemplo/nota.pdf', null, 'PROT-1');
select id as nota2 from public.notas_fiscais where academia_id = :'acad'::uuid order by numero desc limit 1 \gset
select 'recusada', status, erro from public.marcar_nota_rejeitada(:'nota2', 'E0237: endereço do tomador obrigatório');
set role authenticated; select set_config('request.jwt.claim.sub','11111111-1111-1111-1111-111111111111',false) \g /dev/null
select 'reenviar volta para a fila', status from public.reenviar_nota(:'nota2');

\echo '== 5. cancelar'
\echo '-- motivo curto (espera erro):'
select public.cancelar_nota(:'nota', 'erro');
select 'cancelada', status, motivo_cancelamento from public.cancelar_nota(:'nota', 'Cobrança estornada a pedido da aluna');
\echo '-- cancelar duas vezes (espera erro):'
select public.cancelar_nota(:'nota', 'Cobrança estornada a pedido da aluna');
\echo '-- cancelada libera a cobrança para uma nota nova:'
select 'nova nota', numero, status from public.gerar_nota(:'cob');

\echo '== 6. emitir o mês inteiro de uma vez'
select public.gerar_notas_do_mes(:'acad', current_date) as lote \gset
select :'lote'::json ->> 'geradas' as geradas, :'lote'::json ->> 'falharam' as falharam;
select 'motivo da falha', json_array_elements_text((:'lote'::json) -> 'motivos') limit 2;

\echo '== 7. o resumo do mês'
select json_extract_path_text(public.resumo_fiscal(:'acad', current_date), 'autorizadas') as autorizadas,
       json_extract_path_text(public.resumo_fiscal(:'acad', current_date), 'na_fila') as na_fila,
       json_extract_path_text(public.resumo_fiscal(:'acad', current_date), 'canceladas') as canceladas,
       json_extract_path_text(public.resumo_fiscal(:'acad', current_date), 'recebido_sem_nota') as sem_nota;
select numero, aluno, valor_servico, valor_iss, status from public.notas_do_mes(:'acad', current_date) order by numero;

\echo '== 7b. uma nota autorizada de verdade, para o aluno ver'
reset role;
select id as nota3 from public.notas_fiscais
 where academia_id = :'acad'::uuid and aluno_id = :'ana'::uuid and status = 'na_fila'
 order by numero limit 1 \gset
select 'autorizada', numero_nfse from public.marcar_nota_autorizada(
  :'nota3', '2026000456', 'NFS355500011222333000181000000000456', 'https://exemplo/nota456.pdf');
set role authenticated;

\echo '== 8. o aluno vê só as notas dele'
set role authenticated; select set_config('request.jwt.claim.sub','aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',false) \g /dev/null
select public.vincular_meu_cadastro() \g /dev/null
select 'notas da Ana', count(*) from public.minhas_notas(:'acad');
select 'ela não enxerga as outras', count(*) from public.notas_fiscais where aluno_id <> :'ana';
\echo '-- e não configura nada (espera erro):'
select public.salvar_fiscal(:'acad', false, 'X', null, 'simples', '3555000', '060400', 'X', 0);

\echo '== 9. a academia B não alcança'
select set_config('request.jwt.claim.sub','99999999-9999-9999-9999-999999999999',false) \g /dev/null
\echo '-- (espera erro):'
select public.notas_do_mes(:'acad', current_date);
\echo '-- (espera erro):'
select public.cancelar_nota(:'nota2', 'Tentando cancelar nota de outra academia');
select 'não vê nota nenhuma', count(*) from public.notas_fiscais;
\echo '== fim dos testes da nota fiscal'
