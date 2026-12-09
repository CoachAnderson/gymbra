-- =============================================================================
-- Gymbra — Fase 11: inteligência e equipe
-- Os indicadores de ouro do livro calculados sozinhos e explicados, o assistente
-- que responde perguntas sobre os números, a gestão da equipe (escala,
-- onboarding, avaliação, carreira) e o painel de licenças da Medeiros Labs.
-- Rode depois de 0001 a 0011.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Custos fixos declarados pela academia (para o ponto de equilíbrio)
-- ---------------------------------------------------------------------------
alter table public.academias
  add column if not exists custo_fixo_mensal numeric(12,2) not null default 0
    check (custo_fixo_mensal >= 0);

-- ---------------------------------------------------------------------------
-- Indicadores de ouro (capítulo 19 do livro)
-- ---------------------------------------------------------------------------
create or replace function public.indicadores(
  p_academia uuid, p_de date default date_trunc('month', current_date)::date,
  p_ate date default current_date
) returns json language plpgsql stable security definer set search_path = public as $$
declare
  v_json json;
  v_ativos integer; v_novos integer; v_cancelados integer;
  v_ativos_inicio integer; v_receita numeric; v_despesa numeric;
  v_marketing numeric; v_ticket numeric; v_meses_medio numeric;
  v_custo_fixo numeric; v_margem numeric;
begin
  perform public.exigir_gestao(p_academia);

  select count(distinct m.aluno_id) into v_ativos
    from public.matriculas m
   where m.academia_id = p_academia and m.status = 'ativa'
     and current_date between m.data_inicio and m.data_fim;

  -- quem já estava matriculado no começo do período
  select count(distinct m.aluno_id) into v_ativos_inicio
    from public.matriculas m
   where m.academia_id = p_academia and m.data_inicio < p_de
     and (m.cancelada_em is null or m.cancelada_em::date >= p_de)
     and m.data_fim >= p_de;

  select count(*) into v_novos
    from public.matriculas m
   where m.academia_id = p_academia and m.data_inicio between p_de and p_ate
     and not exists (select 1 from public.matriculas m2
                      where m2.aluno_id = m.aluno_id and m2.data_inicio < m.data_inicio);

  select count(*) into v_cancelados
    from public.matriculas m
   where m.academia_id = p_academia and m.status = 'cancelada'
     and m.cancelada_em::date between p_de and p_ate;

  select coalesce(sum(l.valor), 0) into v_receita
    from public.lancamentos l
   where l.academia_id = p_academia and l.tipo = 'entrada' and l.data between p_de and p_ate;

  select coalesce(sum(l.valor), 0) into v_despesa
    from public.lancamentos l
   where l.academia_id = p_academia and l.tipo = 'saida' and l.data between p_de and p_ate;

  select coalesce(sum(l.valor), 0) into v_marketing
    from public.lancamentos l
   where l.academia_id = p_academia and l.tipo = 'saida' and l.data between p_de and p_ate
     and l.categoria ilike any (array['%marketing%', '%divulga%', '%publicidade%', '%anúncio%', '%anuncio%']);

  -- ticket médio: o que cada aluno ativo paga por mês
  select coalesce(round(avg(m.valor_total / nullif(m.duracao_meses, 0)), 2), 0) into v_ticket
    from public.matriculas m
   where m.academia_id = p_academia and m.status = 'ativa';

  -- quanto tempo o aluno fica, em meses (dos que já saíram)
  select coalesce(round(avg(
           greatest(extract(epoch from (m.cancelada_em - m.data_inicio::timestamptz)) / 2592000, 1)
         )::numeric, 1), 0) into v_meses_medio
    from public.matriculas m
   where m.academia_id = p_academia and m.status = 'cancelada' and m.cancelada_em is not null;

  select a.custo_fixo_mensal into v_custo_fixo from public.academias a where a.id = p_academia;
  -- margem de contribuição: assumimos que a mensalidade cobre custo variável pequeno
  v_margem := coalesce(v_ticket, 0);

  select json_build_object(
    'de', p_de, 'ate', p_ate,
    'alunos_ativos', v_ativos,
    'alunos_novos', v_novos,
    'cancelamentos', v_cancelados,
    'evasao_pct', case when coalesce(v_ativos_inicio, 0) = 0 then null
                       else round(v_cancelados::numeric * 100 / v_ativos_inicio, 1) end,
    'retencao_pct', case when coalesce(v_ativos_inicio, 0) = 0 then null
                         else round(100 - (v_cancelados::numeric * 100 / v_ativos_inicio), 1) end,
    'ticket_medio', v_ticket,
    'receita', v_receita,
    'despesa', v_despesa,
    'resultado', v_receita - v_despesa,
    'mrr', round(v_ticket * v_ativos, 2),
    'investimento_marketing', v_marketing,
    'cac', case when v_novos = 0 then null else round(v_marketing / v_novos, 2) end,
    'permanencia_meses', v_meses_medio,
    'ltv', case when v_meses_medio = 0 then null else round(v_ticket * v_meses_medio, 2) end,
    'ltv_cac', case when v_novos = 0 or v_marketing = 0 or v_meses_medio = 0 then null
                    else round((v_ticket * v_meses_medio) / (v_marketing / v_novos), 1) end,
    'inadimplentes', (select count(distinct c.aluno_id) from public.cobrancas c
                       where c.academia_id = p_academia and c.status = 'aberta' and c.vencimento < current_date
                         and exists (select 1 from public.matriculas m where m.aluno_id = c.aluno_id
                                      and m.status = 'ativa' and current_date between m.data_inicio and m.data_fim)),
    'valor_em_atraso', (select coalesce(sum(c.valor), 0) from public.cobrancas c
                       where c.academia_id = p_academia and c.status = 'aberta' and c.vencimento < current_date),
    'inadimplencia_pct', case when v_ativos = 0 then 0 else round(
        (select count(distinct c.aluno_id) from public.cobrancas c
          where c.academia_id = p_academia and c.status = 'aberta' and c.vencimento < current_date
            and exists (select 1 from public.matriculas m where m.aluno_id = c.aluno_id
                         and m.status = 'ativa' and current_date between m.data_inicio and m.data_fim))::numeric
        * 100 / v_ativos, 1) end,
    'custo_fixo', coalesce(v_custo_fixo, 0),
    'ponto_equilibrio_alunos', case when coalesce(v_margem, 0) = 0 then null
                                    else ceil(coalesce(v_custo_fixo, 0) / v_margem) end,
    'frequencia_media_semanal', (
      select coalesce(round(count(distinct (ac.aluno_id, ac.criado_em::date))::numeric
             / nullif(v_ativos, 0) / 4, 1), 0)
        from public.acessos ac
       where ac.academia_id = p_academia and ac.liberado
         and ac.criado_em >= now() - interval '4 weeks'),
    'ocupacao_aulas_pct', (
      select coalesce(round(avg(case when o.feitos * a.capacidade = 0 then null
                                     else o.presentes::numeric * 100 / (o.feitos * a.capacidade) end), 1), 0)
        from public.aulas a
        join lateral (
          select (select count(*) from public.ocorrencias oc
                   where oc.aula_id = a.id and oc.data between p_de and p_ate and oc.status = 'realizada') as feitos,
                 (select count(*) from public.reservas r
                   where r.aula_id = a.id and r.data between p_de and p_ate and r.status = 'presente') as presentes
        ) o on true
       where a.academia_id = p_academia and a.ativa),
    'alunos_em_risco', (
      select count(*) from public.radar_evasao(p_academia, 500) r where r.nivel in ('alto', 'medio'))
  ) into v_json;
  return v_json;
end $$;

-- Os mesmos números mês a mês, para ver a curva
create or replace function public.indicadores_mensais(p_academia uuid, p_meses integer default 12)
returns table (
  mes date, alunos_ativos integer, novos integer, cancelamentos integer,
  receita numeric, despesa numeric, resultado numeric, evasao_pct numeric
) language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_gestao(p_academia);
  return query
  with meses as (
    select date_trunc('month', current_date - make_interval(months => g))::date as mes
      from generate_series(0, greatest(p_meses, 1) - 1) g
  )
  select m.mes,
    (select count(distinct mt.aluno_id)::integer from public.matriculas mt
      where mt.academia_id = p_academia
        and mt.data_inicio <= (m.mes + interval '1 month - 1 day')::date
        and mt.data_fim >= m.mes
        and (mt.cancelada_em is null or mt.cancelada_em::date >= m.mes)),
    (select count(*)::integer from public.matriculas mt
      where mt.academia_id = p_academia
        and date_trunc('month', mt.data_inicio)::date = m.mes
        and not exists (select 1 from public.matriculas m2
                         where m2.aluno_id = mt.aluno_id and m2.data_inicio < mt.data_inicio)),
    (select count(*)::integer from public.matriculas mt
      where mt.academia_id = p_academia and mt.status = 'cancelada'
        and date_trunc('month', mt.cancelada_em)::date = m.mes),
    (select coalesce(sum(l.valor), 0) from public.lancamentos l
      where l.academia_id = p_academia and l.tipo = 'entrada'
        and date_trunc('month', l.data)::date = m.mes),
    (select coalesce(sum(l.valor), 0) from public.lancamentos l
      where l.academia_id = p_academia and l.tipo = 'saida'
        and date_trunc('month', l.data)::date = m.mes),
    (select coalesce(sum(case when l.tipo = 'entrada' then l.valor else -l.valor end), 0)
       from public.lancamentos l
      where l.academia_id = p_academia and date_trunc('month', l.data)::date = m.mes),
    null::numeric
   from meses m
   order by m.mes;
end $$;

-- ---------------------------------------------------------------------------
-- Equipe: escala, onboarding, avaliação e carreira
-- ---------------------------------------------------------------------------
create table if not exists public.escalas (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  usuario_id  uuid not null references auth.users (id) on delete cascade,
  dia_semana  smallint not null check (dia_semana between 0 and 6),
  inicio      time not null,
  fim         time not null,
  funcao      text,
  desde       date not null default current_date,
  ate         date,
  ativa       boolean not null default true,
  check (fim > inicio)
);
create index if not exists escalas_idx on public.escalas (academia_id, dia_semana) where ativa;

create table if not exists public.niveis_carreira (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  ordem       smallint not null,
  nome        text not null check (length(btrim(nome)) >= 2),
  requisitos  text,
  salario_ref numeric(10,2),
  unique (academia_id, ordem)
);

alter table public.membros
  add column if not exists nivel_id uuid references public.niveis_carreira (id) on delete set null,
  add column if not exists entrou_em date,
  add column if not exists funcao text;

create table if not exists public.modelo_onboarding (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  dia         integer not null check (dia between 0 and 180),
  titulo      text not null check (length(btrim(titulo)) >= 3),
  descricao   text,
  ativo       boolean not null default true,
  unique (academia_id, dia, titulo)
);

create table if not exists public.tarefas_equipe (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  titulo        text not null,
  descricao     text,
  prevista_para date not null,
  feita_em      timestamptz,
  observacao    text
);
create index if not exists tarefas_equipe_idx on public.tarefas_equipe (academia_id, prevista_para) where feita_em is null;

create table if not exists public.avaliacoes_equipe (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  usuario_id    uuid not null references auth.users (id) on delete cascade,
  periodo       text not null,
  tecnica       smallint check (tecnica between 1 and 5),
  atendimento   smallint check (atendimento between 1 and 5),
  pontualidade  smallint check (pontualidade between 1 and 5),
  equipe        smallint check (equipe between 1 and 5),
  iniciativa    smallint check (iniciativa between 1 and 5),
  pontos_fortes text,
  a_melhorar    text,
  combinado     text,
  avaliador_id  uuid default auth.uid() references auth.users (id) on delete set null,
  criada_em     timestamptz not null default now()
);
create index if not exists avaliacoes_equipe_idx on public.avaliacoes_equipe (academia_id, criada_em desc);

create table if not exists public.formacoes (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  usuario_id  uuid not null references auth.users (id) on delete cascade,
  nome        text not null check (length(btrim(nome)) >= 2),
  instituicao text,
  concluida_em date,
  horas       integer check (horas is null or horas > 0),
  observacao  text
);

create or replace function public.semear_carreira(p_academia uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  perform public.exigir_gestao(p_academia);
  insert into public.niveis_carreira (academia_id, ordem, nome, requisitos) values
    (p_academia, 1, 'Estagiário',  'Em formação. Acompanha um professor, não monta ficha sozinho.'),
    (p_academia, 2, 'Professor',   'CREF ativo, monta ficha, dá aula e faz avaliação.'),
    (p_academia, 3, 'Professor sênior', 'Dois anos de casa, avaliação boa, forma os novatos.'),
    (p_academia, 4, 'Coordenador', 'Cuida da grade, da equipe e dos indicadores da área.')
  on conflict (academia_id, ordem) do nothing;
  insert into public.modelo_onboarding (academia_id, dia, titulo, descricao) values
    (p_academia, 0,  'Primeiro dia',        'Apresente a equipe, mostre a casa e explique as regras de segurança.'),
    (p_academia, 1,  'Sistema e rotina',    'Ensine o Gymbra: ficha, chamada, catraca e atendimento.'),
    (p_academia, 7,  'Primeira semana',     'Converse sobre o que achou difícil e tire dúvidas.'),
    (p_academia, 15, 'Acompanhamento',      'Assista a um atendimento dele e dê retorno na hora.'),
    (p_academia, 30, 'Fecha o mês',         'Avaliação do primeiro mês e combinados para os próximos.')
  on conflict (academia_id, dia, titulo) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.abrir_onboarding(p_usuario uuid, p_academia uuid, p_inicio date default current_date)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  perform public.exigir_gestao(p_academia);
  if not exists (select 1 from public.membros m
                  where m.academia_id = p_academia and m.usuario_id = p_usuario) then
    raise exception 'Essa pessoa não é da equipe desta academia.' using errcode = 'P0002';
  end if;
  insert into public.tarefas_equipe (academia_id, usuario_id, titulo, descricao, prevista_para)
  select p_academia, p_usuario, o.titulo, o.descricao, p_inicio + o.dia
    from public.modelo_onboarding o
   where o.academia_id = p_academia and o.ativo
     and not exists (select 1 from public.tarefas_equipe t
                      where t.usuario_id = p_usuario and t.titulo = o.titulo);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.concluir_tarefa_equipe(p_tarefa uuid, p_observacao text default null)
returns public.tarefas_equipe language plpgsql security definer set search_path = public as $$
declare v_t public.tarefas_equipe;
begin
  select * into v_t from public.tarefas_equipe where id = p_tarefa;
  if v_t.id is null then
    raise exception 'Tarefa não encontrada.' using errcode = 'P0002';
  end if;
  if not (public.pode_gerir(v_t.academia_id) or v_t.usuario_id = auth.uid()) then
    raise exception 'Essa tarefa não é sua.' using errcode = '42501';
  end if;
  update public.tarefas_equipe
     set feita_em = now(), observacao = nullif(btrim(coalesce(p_observacao, '')), '')
   where id = p_tarefa returning * into v_t;
  return v_t;
end $$;

create or replace view public.v_equipe with (security_invoker = true) as
select m.academia_id, m.usuario_id, m.papel, m.ativo, m.entrou_em, m.funcao,
       pf.nome, pf.email, pf.telefone,
       n.nome as nivel, n.ordem as nivel_ordem,
       (select round(avg((a.tecnica + a.atendimento + a.pontualidade + a.equipe + a.iniciativa)::numeric / 5), 1)
          from public.avaliacoes_equipe a
         where a.usuario_id = m.usuario_id and a.academia_id = m.academia_id) as nota_media,
       (select max(a.criada_em)::date from public.avaliacoes_equipe a
         where a.usuario_id = m.usuario_id and a.academia_id = m.academia_id) as ultima_avaliacao,
       (select count(*) from public.tarefas_equipe t
         where t.usuario_id = m.usuario_id and t.academia_id = m.academia_id and t.feita_em is null) as tarefas_abertas,
       (select count(*) from public.formacoes f
         where f.usuario_id = m.usuario_id and f.academia_id = m.academia_id) as formacoes
  from public.membros m
  left join public.perfis pf on pf.id = m.usuario_id
  left join public.niveis_carreira n on n.id = m.nivel_id;

-- Quanto cada professor segura: alunos, aulas e ocupação
create or replace function public.desempenho_equipe(p_academia uuid, p_de date, p_ate date)
returns table (
  usuario_id uuid, nome text, papel public.papel_membro, aulas_dadas integer,
  presencas integer, ocupacao_pct numeric, fichas_montadas integer,
  avaliacoes_feitas integer, alunos_atendidos integer, nota_media numeric
) language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_gestao(p_academia);
  return query
  select m.usuario_id, pf.nome, m.papel,
    (select count(*)::integer from public.ocorrencias o join public.aulas a on a.id = o.aula_id
      where o.academia_id = p_academia and o.status = 'realizada' and o.data between p_de and p_ate
        and coalesce(o.professor_id, a.professor_id) = m.usuario_id),
    (select count(*)::integer from public.reservas r join public.aulas a on a.id = r.aula_id
      where r.academia_id = p_academia and r.status = 'presente' and r.data between p_de and p_ate
        and a.professor_id = m.usuario_id),
    (select coalesce(round(avg(case when x.feitos * x.cap = 0 then null
                                    else x.pres::numeric * 100 / (x.feitos * x.cap) end), 1), 0)
       from (select a.capacidade as cap,
               (select count(*) from public.ocorrencias o where o.aula_id = a.id
                 and o.data between p_de and p_ate and o.status = 'realizada') as feitos,
               (select count(*) from public.reservas r where r.aula_id = a.id
                 and r.data between p_de and p_ate and r.status = 'presente') as pres
               from public.aulas a
              where a.academia_id = p_academia and a.ativa and a.professor_id = m.usuario_id) x),
    (select count(*)::integer from public.fichas f
      where f.academia_id = p_academia and f.professor_id = m.usuario_id
        and f.criada_em::date between p_de and p_ate),
    (select count(*)::integer from public.avaliacoes av
      where av.academia_id = p_academia and av.avaliador_id = m.usuario_id
        and av.data between p_de and p_ate),
    (select count(distinct f.aluno_id)::integer from public.fichas f
      where f.academia_id = p_academia and f.professor_id = m.usuario_id),
    (select round(avg((a.tecnica + a.atendimento + a.pontualidade + a.equipe + a.iniciativa)::numeric / 5), 1)
       from public.avaliacoes_equipe a
      where a.usuario_id = m.usuario_id and a.academia_id = p_academia)
    from public.membros m
    left join public.perfis pf on pf.id = m.usuario_id
   where m.academia_id = p_academia and m.ativo
   order by pf.nome;
end $$;

-- ---------------------------------------------------------------------------
-- Assistente: pergunta em português, resposta com os números da casa
-- ---------------------------------------------------------------------------
create or replace function public.bate(p_texto text, p_palavras text[])
returns boolean language sql immutable as $$
  select exists (select 1 from unnest(p_palavras) w where p_texto like '%' || w || '%')
$$;

create or replace function public.perguntar(p_academia uuid, p_pergunta text)
returns json language plpgsql stable security definer set search_path = public as $$
declare
  t text; v_resposta text; v_lista json; v_titulo text;
begin
  if not public.pode_atender(p_academia) then
    raise exception 'Você não tem permissão para esta ação.' using errcode = '42501';
  end if;
  -- tira acento e maiúscula para a comparação ficar simples
  t := lower(translate(coalesce(p_pergunta, ''),
        'áàâãäéèêëíìîïóòôõöúùûüçÁÀÂÃÄÉÈÊËÍÌÎÏÓÒÔÕÖÚÙÛÜÇ',
        'aaaaaeeeeiiiiooooouuuucAAAAAEEEEIIIIOOOOOUUUUC'));

  if public.bate(t, array['risco', 'cancelar', 'evasao', 'evadir', 'sumiu', 'sumido', 'perder aluno']) then
    v_titulo := 'Alunos em risco de sair';
    select json_agg(json_build_object('aluno', r.nome, 'risco', r.risco, 'motivo', array_to_string(r.motivos, '; '),
                                      'acao', r.acao, 'aluno_id', r.aluno_id))
      into v_lista from (select * from public.radar_evasao(p_academia, 10)) r;
    select 'Hoje ' || count(*) || ' aluno(s) estão em risco alto ou médio. Comece pelos de cima.'
      into v_resposta from public.radar_evasao(p_academia, 500) x where x.nivel in ('alto', 'medio');

  elsif public.bate(t, array['devendo', 'atraso', 'atrasad', 'inadimpl', 'nao pagou', 'em aberto']) then
    v_titulo := 'Quem está devendo';
    select json_agg(x) into v_lista from (
      select al.nome as aluno, c.descricao, c.vencimento, c.valor, al.id as aluno_id
        from public.cobrancas c join public.alunos al on al.id = c.aluno_id
       where c.academia_id = p_academia and c.status = 'aberta' and c.vencimento < current_date
       order by c.vencimento limit 15) x;
    select 'São ' || count(*) || ' cobrança(s) em atraso, somando R$ ' ||
           replace(to_char(coalesce(sum(c.valor), 0), 'FM999999990.00'), '.', ',') || '.'
      into v_resposta from public.cobrancas c
     where c.academia_id = p_academia and c.status = 'aberta' and c.vencimento < current_date;

  elsif public.bate(t, array['quanto entrou', 'receita', 'faturamento', 'caixa', 'quanto recebi', 'entrou no mes']) then
    v_titulo := 'Dinheiro do mês';
    select 'Neste mês entraram R$ ' || replace(to_char(coalesce(sum(case when l.tipo = 'entrada' then l.valor end), 0), 'FM999999990.00'), '.', ',') ||
           ' e saíram R$ ' || replace(to_char(coalesce(sum(case when l.tipo = 'saida' then l.valor end), 0), 'FM999999990.00'), '.', ',') ||
           '. Sobrou R$ ' || replace(to_char(coalesce(sum(case when l.tipo = 'entrada' then l.valor else -l.valor end), 0), 'FM999999990.00'), '.', ',') || '.'
      into v_resposta from public.lancamentos l
     where l.academia_id = p_academia and l.data >= date_trunc('month', current_date);

  elsif public.bate(t, array['novos alunos', 'alunos novos', 'aluno novo', 'quantos entraram', 'matriculas do mes', 'matriculas no mes', 'vendas do mes']) then
    v_titulo := 'Alunos novos no mês';
    select 'Entraram ' || count(*) || ' aluno(s) novo(s) neste mês.'
      into v_resposta from public.matriculas m
     where m.academia_id = p_academia and m.data_inicio >= date_trunc('month', current_date)
       and not exists (select 1 from public.matriculas m2
                        where m2.aluno_id = m.aluno_id and m2.data_inicio < m.data_inicio);

  elsif public.bate(t, array['quantos alunos', 'alunos ativos', 'quantos matriculados', 'total de alunos']) then
    v_titulo := 'Alunos ativos';
    select 'A academia tem ' || count(distinct m.aluno_id) || ' aluno(s) com matrícula ativa.'
      into v_resposta from public.matriculas m
     where m.academia_id = p_academia and m.status = 'ativa'
       and current_date between m.data_inicio and m.data_fim;

  elsif public.bate(t, array['aula vazia', 'aulas vazias', 'ocupacao', 'aula cheia', 'melhores aulas', 'piores aulas']) then
    v_titulo := 'Ocupação das aulas';
    select json_agg(json_build_object('aula', r.aula, 'ocupacao', r.ocupacao, 'decisao', r.decisao))
      into v_lista from (select * from public.relatorio_aulas(p_academia, current_date - 30, current_date)) r;
    v_resposta := 'Veja como cada aula encheu nos últimos 30 dias e o que fazer com cada uma.';

  elsif public.bate(t, array['aniversari']) then
    v_titulo := 'Aniversariantes de hoje';
    select json_agg(json_build_object('aluno', a.aluno, 'detalhe', a.detalhe, 'aluno_id', a.aluno_id))
      into v_lista from public.avisos_de_hoje(p_academia) a where a.tipo = 'aniversario';
    v_resposta := coalesce((select count(*)::text || ' aluno(s) fazem aniversário hoje.'
                             from public.avisos_de_hoje(p_academia) a where a.tipo = 'aniversario'),
                           'Ninguém faz aniversário hoje.');

  elsif public.bate(t, array['ticket', 'quanto cada aluno paga', 'mensalidade media']) then
    v_titulo := 'Ticket médio';
    select 'O ticket médio é R$ ' ||
           replace(to_char(coalesce(avg(m.valor_total / nullif(m.duracao_meses, 0)), 0), 'FM999999990.00'), '.', ',') ||
           ' por aluno por mês.'
      into v_resposta from public.matriculas m
     where m.academia_id = p_academia and m.status = 'ativa';

  elsif public.bate(t, array['nps', 'satisfacao', 'reclama', 'o que acham']) then
    v_titulo := 'O que os alunos acham';
    select 'O NPS está em ' || coalesce(json_extract_path_text(public.resumo_nps(p_academia), 'nps'), 'sem respostas') ||
           ', com ' || coalesce(json_extract_path_text(public.resumo_nps(p_academia), 'detratores'), '0') ||
           ' detrator(es), sendo ' || coalesce(json_extract_path_text(public.resumo_nps(p_academia), 'detratores_sem_retorno'), '0') ||
           ' ainda sem retorno.'
      into v_resposta;

  elsif public.bate(t, array['hoje', 'agenda', 'aulas de hoje', 'o que tem hoje']) then
    v_titulo := 'Aulas de hoje';
    select json_agg(json_build_object('aula', g.nome, 'hora', g.hora, 'ocupadas', g.ocupadas,
                                      'capacidade', g.capacidade, 'professor', g.professor))
      into v_lista from public.aulas_de_hoje(p_academia) g;
    select 'Hoje tem ' || count(*) || ' aula(s) na grade.' into v_resposta
      from public.aulas_de_hoje(p_academia);

  elsif public.bate(t, array['vencendo', 'renova', 'plano termina', 'vai acabar']) then
    v_titulo := 'Planos terminando';
    select json_agg(json_build_object('aluno', a.aluno, 'detalhe', a.detalhe, 'aluno_id', a.aluno_id))
      into v_lista from public.avisos_de_hoje(p_academia) a where a.tipo = 'renovacao';
    v_resposta := 'Estes planos terminam nos próximos 15 dias. Fale de renovação antes de acabar.';

  elsif public.bate(t, array['loja', 'produto', 'suplemento', 'vendeu', 'estoque']) then
    v_titulo := 'Loja';
    select 'A loja faturou R$ ' ||
           replace(to_char(coalesce(json_extract_path_text(public.relatorio_loja(p_academia,
             date_trunc('month', current_date)::date, current_date), 'faturamento')::numeric, 0), 'FM999999990.00'), '.', ',') ||
           ' neste mês.' into v_resposta;

  elsif public.bate(t, array['nao vem', 'faltou', 'frequencia', 'quem treinou', 'quantos vieram']) then
    v_titulo := 'Frequência';
    select 'Nos últimos 7 dias, ' || count(distinct ac.aluno_id) || ' aluno(s) diferentes passaram na catraca.'
      into v_resposta from public.acessos ac
     where ac.academia_id = p_academia and ac.liberado and ac.criado_em >= now() - interval '7 days';

  else
    v_titulo := 'Não entendi';
    v_resposta := 'Ainda não sei responder isso. Tente uma das perguntas sugeridas abaixo.';
  end if;

  return json_build_object(
    'titulo', v_titulo,
    'resposta', coalesce(v_resposta, 'Sem dados para responder agora.'),
    'lista', coalesce(v_lista, '[]'::json),
    'sugestoes', json_build_array(
      'Quem está em risco de cancelar?',
      'Quem está devendo?',
      'Quanto entrou este mês?',
      'Quantos alunos ativos eu tenho?',
      'Quais aulas estão vazias?',
      'Quantos alunos novos entraram este mês?',
      'Qual é o meu ticket médio?',
      'O que os alunos acham da academia?',
      'Quais planos estão vencendo?',
      'Quantos vieram treinar nesta semana?'
    )
  );
end $$;

-- ---------------------------------------------------------------------------
-- Painel da Medeiros Labs: as academias que usam o Gymbra
-- ---------------------------------------------------------------------------
create table if not exists public.admins_plataforma (
  usuario_id uuid primary key references auth.users (id) on delete cascade,
  nome       text,
  criado_em  timestamptz not null default now()
);

create or replace function public.eh_admin_plataforma()
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(exists (select 1 from public.admins_plataforma a where a.usuario_id = auth.uid()), false)
$$;

create or replace function public.painel_plataforma()
returns json language plpgsql stable security definer set search_path = public as $$
declare v_json json; v_preco numeric;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Este painel é da Medeiros Labs.' using errcode = '42501';
  end if;
  select coalesce(public.preco_assinatura(), 0) into v_preco;
  select json_build_object(
    'academias', count(*),
    'em_teste', count(*) filter (where a.status = 'teste' and a.teste_ate >= now()),
    'teste_vencido', count(*) filter (where a.status = 'teste' and a.teste_ate < now()),
    'pagantes', count(*) filter (where a.status = 'ativa'),
    'canceladas', count(*) filter (where a.status = 'cancelada'),
    'vieram_do_livro', count(*) filter (where a.codigo_livro is not null),
    'mrr', round(count(*) filter (where a.status = 'ativa') * v_preco, 2),
    'preco', v_preco,
    'alunos_no_total', (select count(*) from public.alunos),
    'novas_no_mes', count(*) filter (where a.criado_em >= date_trunc('month', current_date))
  ) into v_json from public.academias a;
  return v_json;
end $$;

create or replace function public.academias_da_plataforma(p_limite integer default 200)
returns table (
  id uuid, nome text, cidade text, uf text, status text, criado_em date,
  teste_ate date, pago_ate date, codigo_livro text, alunos integer, dono text, ultimo_acesso date
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Este painel é da Medeiros Labs.' using errcode = '42501';
  end if;
  return query
  select a.id, a.nome, a.cidade, a.uf::text, a.status::text, a.criado_em::date,
    a.teste_ate::date, a.pago_ate::date, a.codigo_livro,
    (select count(*)::integer from public.alunos al where al.academia_id = a.id),
    (select pf.nome from public.membros m join public.perfis pf on pf.id = m.usuario_id
      where m.academia_id = a.id and m.papel = 'dono' order by m.criado_em limit 1),
    (select max(ac.criado_em)::date from public.acessos ac where ac.academia_id = a.id)
   from public.academias a
   order by a.criado_em desc
   limit greatest(p_limite, 1);
end $$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.escalas           enable row level security;
alter table public.niveis_carreira   enable row level security;
alter table public.modelo_onboarding enable row level security;
alter table public.tarefas_equipe    enable row level security;
alter table public.avaliacoes_equipe enable row level security;
alter table public.formacoes         enable row level security;
alter table public.admins_plataforma enable row level security;

drop policy if exists escalas_leitura on public.escalas;
create policy escalas_leitura on public.escalas for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists escalas_escrita on public.escalas;
create policy escalas_escrita on public.escalas for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

drop policy if exists carreira_leitura on public.niveis_carreira;
create policy carreira_leitura on public.niveis_carreira for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists carreira_escrita on public.niveis_carreira;
create policy carreira_escrita on public.niveis_carreira for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

drop policy if exists onboarding_leitura on public.modelo_onboarding;
create policy onboarding_leitura on public.modelo_onboarding for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists onboarding_escrita on public.modelo_onboarding;
create policy onboarding_escrita on public.modelo_onboarding for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

-- cada um vê as próprias tarefas; a gestão vê as de todo mundo
drop policy if exists tarefas_equipe_leitura on public.tarefas_equipe;
create policy tarefas_equipe_leitura on public.tarefas_equipe for select to authenticated
  using (public.pode_gerir(academia_id) or usuario_id = auth.uid());

-- avaliação de desempenho é assunto entre a pessoa e a gestão
drop policy if exists avaliacoes_equipe_leitura on public.avaliacoes_equipe;
create policy avaliacoes_equipe_leitura on public.avaliacoes_equipe for select to authenticated
  using (public.pode_gerir(academia_id) or usuario_id = auth.uid());
drop policy if exists avaliacoes_equipe_escrita on public.avaliacoes_equipe;
create policy avaliacoes_equipe_escrita on public.avaliacoes_equipe for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

drop policy if exists formacoes_leitura on public.formacoes;
create policy formacoes_leitura on public.formacoes for select to authenticated
  using (public.eh_membro(academia_id));
drop policy if exists formacoes_escrita on public.formacoes;
create policy formacoes_escrita on public.formacoes for all to authenticated
  using ((public.pode_gerir(academia_id) or usuario_id = auth.uid()) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id) or usuario_id = auth.uid());

drop policy if exists admins_leitura on public.admins_plataforma;
create policy admins_leitura on public.admins_plataforma for select to authenticated
  using (usuario_id = auth.uid());

grant select, insert, update, delete on
  public.escalas, public.niveis_carreira, public.modelo_onboarding,
  public.avaliacoes_equipe, public.formacoes to authenticated;
grant select on public.tarefas_equipe, public.admins_plataforma, public.v_equipe to authenticated;
grant all on
  public.escalas, public.niveis_carreira, public.modelo_onboarding, public.tarefas_equipe,
  public.avaliacoes_equipe, public.formacoes, public.admins_plataforma to service_role;

grant execute on function
  public.indicadores(uuid, date, date),
  public.indicadores_mensais(uuid, integer),
  public.semear_carreira(uuid),
  public.abrir_onboarding(uuid, uuid, date),
  public.concluir_tarefa_equipe(uuid, text),
  public.desempenho_equipe(uuid, date, date),
  public.perguntar(uuid, text),
  public.eh_admin_plataforma(),
  public.painel_plataforma(),
  public.academias_da_plataforma(integer)
to authenticated;
revoke execute on function public.bate(text, text[]) from public, anon;
