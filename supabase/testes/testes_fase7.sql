-- Testes da Fase 7 (banco com auth simulado e migrações 0001 a 0007)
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
insert into public.alunos (academia_id, nome, sexo, data_nascimento, consentimento_lgpd_em)
values (:'acad','Carlos Homem','masculino','1990-05-10', now()) returning id as carlos \gset
insert into public.alunos (academia_id, nome, sexo, data_nascimento, consentimento_lgpd_em)
values (:'acad','Marina Mulher','feminino','1995-03-20', now()) returning id as marina \gset
select public.matricular(:'carlos', :'plano', current_date - 100, 10) \g /dev/null
select public.matricular(:'marina', :'plano', current_date - 10, 10) \g /dev/null

\echo '== 1. anamnese com PAR-Q (só a equipe técnica)'
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
insert into public.anamneses (academia_id, aluno_id, parq2_dor_peito, parq_detalhe, lesoes, condicoes, objetivo)
values (:'acad', :'carlos', true, 'Sente aperto ao subir escada', 'Lesão no ombro direito em 2022', 'Pressão alta controlada', 'Emagrecer e ganhar fôlego')
returning id as anam \gset
select 'PAR-Q positivo exige liberação médica', public.parq_positivo(a.*) from public.anamneses a where a.id = :'anam';
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'recepção NÃO vê anamnese', count(*) from public.anamneses;
insert into public.anamneses (academia_id, aluno_id) values (:'acad', :'marina');

\echo '== 2. avaliação física com cálculo de gordura (Pollock 3 dobras, Siri)'
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
insert into public.avaliacoes (academia_id, aluno_id, data, peso, altura_cm, protocolo, d_peitoral, d_abdominal, d_coxa, p_cintura, pa_sistolica, pa_diastolica, fc_repouso)
values (:'acad', :'carlos', current_date - 90, 92.4, 178, 'pollock3', 18, 26, 20, 102, 130, 85, 78) returning id as av1 \gset
select 'homem 36 anos', peso, gordura_pct, proxima_em = (current_date - 90) + 90 as reavaliacao_90_dias from public.avaliacoes where id = :'av1';
select 'IMC e composição', imc, imc_classificacao, massa_gorda, massa_magra from public.v_avaliacoes where id = :'av1';
insert into public.avaliacoes (academia_id, aluno_id, data, peso, altura_cm, protocolo, d_peitoral, d_abdominal, d_coxa, p_cintura)
values (:'acad', :'carlos', current_date, 86.8, 178, 'pollock3', 14, 20, 16, 95) returning id as av2 \gset
select 'evolução em 90 dias', dif_peso, dif_gordura, dif_cintura, anterior_data = current_date - 90 as compara_com_a_anterior from public.v_avaliacoes where id = :'av2';
insert into public.avaliacoes (academia_id, aluno_id, peso, altura_cm, protocolo, d_triceps, d_suprailiaca, d_coxa)
values (:'acad', :'marina', 62.5, 165, 'pollock3', 16, 14, 22) returning id as av3 \gset
select 'mulher 31 anos', gordura_pct, (select imc from public.v_avaliacoes where id = :'av3') as imc from public.avaliacoes where id = :'av3';
-- sem dobras não calcula, e o resto continua valendo
insert into public.avaliacoes (academia_id, aluno_id, peso, altura_cm) values (:'acad', :'marina', 62.0, 165) returning id as av4 \gset
select 'sem dobras', gordura_pct is null as sem_gordura, (select imc from public.v_avaliacoes where id = :'av4') as imc from public.avaliacoes where id = :'av4';
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'recepção NÃO vê avaliação', count(*) from public.avaliacoes;

\echo '== 3. biblioteca de exercícios'
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
select 'exercícios semeados', public.semear_exercicios(:'acad');
select 'por grupo', grupo, count(*) from public.exercicios group by grupo order by count(*) desc limit 4;
select 'semear de novo não duplica', public.semear_exercicios(:'acad');
select 'total continua', count(*) from public.exercicios;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'recepção lê a biblioteca', count(*) from public.exercicios;
insert into public.exercicios (academia_id, nome, grupo) values (:'acad','Recepção inventando','peito');

\echo '== 4. modelo de treino e aplicação no aluno'
select set_config('request.jwt.claim.sub','44444444-4444-4444-4444-444444444444',false) \g /dev/null
insert into public.modelos_treino (academia_id, nome, objetivo, nivel, dias)
values (:'acad','Iniciante AB','Adaptação e emagrecimento','iniciante','{A,B}') returning id as modelo \gset
insert into public.ficha_itens (academia_id, modelo_id, dia, ordem, nome, series, repeticoes, descanso_seg)
select :'acad', :'modelo', x.dia, x.ordem, x.nome, x.series, x.reps, 60 from (values
  ('A',1,'Esteira',1,'10 min'), ('A',2,'Leg press',3,'15'), ('A',3,'Supino reto',3,'12'), ('A',4,'Puxada frente',3,'12'),
  ('B',1,'Bicicleta ergométrica',1,'10 min'), ('B',2,'Agachamento livre',3,'12'), ('B',3,'Desenvolvimento',3,'12'), ('B',4,'Prancha',3,'30 s')
) as x(dia, ordem, nome, series, reps);
select public.aplicar_modelo(:'carlos', :'modelo', 90) as ficha \gset
select 'ficha criada', nome, nivel, dias, validade = current_date + 90 as vale_90_dias, exercicios from public.v_fichas where id = :'ficha';
select 'exercícios por dia', dia, count(*) from public.ficha_itens where ficha_id = :'ficha' group by dia order by dia;
select public.aplicar_modelo(:'carlos', :'modelo', 5);        -- validade curta demais: erro
select public.aplicar_modelo(:'carlos', :'modelo', 60) as ficha2 \gset
select 'a anterior foi desativada', count(*) filter (where ativa) as ativas, count(*) as total from public.fichas where aluno_id = :'carlos';

\echo '== 5. montar a ficha na tela e registrar carga'
select public.salvar_itens_ficha(:'ficha2', jsonb_build_array(
  jsonb_build_object('dia','A','ordem',1,'nome','Supino reto','series',4,'repeticoes','10','carga','40 kg','descanso',90),
  jsonb_build_object('dia','A','ordem',2,'nome','Remada curvada','series',4,'repeticoes','10','descanso',90),
  jsonb_build_object('dia','C','ordem',1,'nome','Esteira','series',1,'repeticoes','20 min'),
  jsonb_build_object('dia','A','ordem',3,'nome','','series',3)
)) as itens_salvos \gset
select 'itens salvos (o vazio é ignorado)', :'itens_salvos';
select 'dias atualizados', dias from public.fichas where id = :'ficha2';
select id as item from public.ficha_itens where ficha_id = :'ficha2' and nome = 'Remada curvada' \gset
select public.registrar_carga(:'item', 45, 4, '10', 'Subiu bem') is not null as registrou;
select 'carga foi para a ficha', carga from public.ficha_itens where id = :'item';
select 'histórico de carga', carga, series, observacao from public.execucoes where item_id = :'item';

\echo '== 6. renovar ficha mantém os exercícios'
select public.renovar_ficha(:'ficha2', 90) as ficha3 \gset
select 'nova ficha', validade = current_date + 90 as vale_mais_90, exercicios from public.v_fichas where id = :'ficha3';
select 'só uma ativa', count(*) filter (where ativa) from public.fichas where aluno_id = :'carlos';

\echo '== 7. pendências técnicas'
select 'resumo', jsonb_pretty(public.resumo_tecnico(:'acad'));
select 'quem precisa de atenção', nome, sem_avaliacao, avaliacao_vencida, sem_ficha, sem_anamnese from public.v_pendencias_tecnicas order by nome;
select set_config('request.jwt.claim.sub','22222222-2222-2222-2222-222222222222',false) \g /dev/null
select 'recepção vê as datas, sem dado de saúde', count(*) from public.v_pendencias_tecnicas;

\echo '== 8. outra academia não vê nada'
select set_config('request.jwt.claim.sub','33333333-3333-3333-3333-333333333333',false) \g /dev/null
select 'B ve', (select count(*) from public.avaliacoes), (select count(*) from public.anamneses), (select count(*) from public.exercicios), (select count(*) from public.fichas);
select public.aplicar_modelo(:'carlos', :'modelo', 90);     -- aluno de outra academia: erro
select public.criar_ficha(:'carlos');                       -- idem
select public.semear_exercicios(:'acad');                   -- idem
select public.resumo_tecnico(:'acad');
select public.remover_membro(:'acad', '44444444-4444-4444-4444-444444444444');  -- tirar professor de outra academia: erro
reset role; select 'professor continua na equipe A', count(*) from public.membros where academia_id = :'acad';
