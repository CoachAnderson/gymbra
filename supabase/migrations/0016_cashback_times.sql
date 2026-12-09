-- =============================================================================
-- Gymbra — cashback por treino e disputas em time
-- A pessoa ganha dinheiro de volta cada vez que treina, e as empresas, os
-- grupos de trabalho e os amigos disputam entre si dentro do aplicativo.
-- Rode depois de 0001 a 0015.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Correção: frequência conta pelo momento da passagem, não pela hora em que
-- o registro chegou. Faz diferença quando a Ponte sobe passagens atrasadas.
-- ---------------------------------------------------------------------------
create or replace function public.corrigir_contagem_frequencia() returns void language plpgsql as $$
begin
  null; -- marcador: as funções abaixo foram redefinidas usando ac.momento
end $$;
drop function if exists public.corrigir_contagem_frequencia();

-- ---------------------------------------------------------------------------
-- Cashback: quanto a academia devolve por treino
-- ---------------------------------------------------------------------------
alter table public.academias
  add column if not exists cashback_ativo boolean not null default false,
  add column if not exists cashback_por_treino numeric(10,2) not null default 0
    check (cashback_por_treino >= 0),
  add column if not exists cashback_teto_mes numeric(10,2) not null default 0
    check (cashback_teto_mes >= 0),
  add column if not exists cashback_validade_dias integer not null default 180
    check (cashback_validade_dias between 30 and 1095),
  add column if not exists cashback_minimo_resgate numeric(10,2) not null default 0
    check (cashback_minimo_resgate >= 0);

do $$ begin
  create type public.origem_credito as enum
    ('treino', 'desafio', 'indicacao', 'ajuste', 'uso', 'estorno', 'vencido');
exception when duplicate_object then null; end $$;

create table if not exists public.creditos (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  aluno_id    uuid not null references public.alunos (id) on delete cascade,
  valor       numeric(10,2) not null check (valor <> 0),   -- positivo ganha, negativo usa
  origem      public.origem_credito not null,
  descricao   text,
  acesso_id   uuid references public.acessos (id) on delete set null,
  cobranca_id uuid references public.cobrancas (id) on delete set null,
  desafio_id  uuid references public.desafios (id) on delete set null,
  expira_em   date,
  criado_em   timestamptz not null default now(),
  criado_por  uuid references auth.users (id) on delete set null,
  unique (acesso_id)
);
create index if not exists creditos_aluno_idx on public.creditos (aluno_id, criado_em desc);

create or replace function public.saldo_credito(p_aluno uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select coalesce(sum(c.valor), 0)
    from public.creditos c
   where c.aluno_id = p_aluno
     and (c.valor < 0 or c.expira_em is null or c.expira_em >= current_date)
$$;

-- Cada treino do dia vira crédito, respeitando o teto do mês
create or replace function public.ao_treinar_creditar()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_a public.academias; v_ja numeric; v_valor numeric;
begin
  if not new.liberado or new.aluno_id is null or new.sentido <> 'entrada' then
    return new;
  end if;
  select * into v_a from public.academias where id = new.academia_id;
  if not v_a.cashback_ativo or v_a.cashback_por_treino <= 0 then
    return new;
  end if;
  -- um crédito por dia, mesmo que a pessoa entre e saia várias vezes
  if exists (
    select 1 from public.creditos c
     where c.aluno_id = new.aluno_id and c.origem = 'treino'
       and c.criado_em::date = new.momento::date
  ) then
    return new;
  end if;
  -- o teto é por mês
  select coalesce(sum(c.valor), 0) into v_ja
    from public.creditos c
   where c.aluno_id = new.aluno_id and c.origem = 'treino'
     and c.criado_em >= date_trunc('month', new.momento);
  v_valor := v_a.cashback_por_treino;
  if v_a.cashback_teto_mes > 0 then
    v_valor := least(v_valor, greatest(v_a.cashback_teto_mes - v_ja, 0));
  end if;
  if v_valor <= 0 then
    return new;
  end if;
  insert into public.creditos (academia_id, aluno_id, valor, origem, descricao, acesso_id, expira_em)
  values (new.academia_id, new.aluno_id, v_valor, 'treino',
          'Treino de ' || to_char(new.momento, 'DD/MM'), new.id,
          (new.momento + make_interval(days => v_a.cashback_validade_dias))::date)
  on conflict (acesso_id) do nothing;
  return new;
end $$;

drop trigger if exists acesso_gera_cashback on public.acessos;
create trigger acesso_gera_cashback after insert on public.acessos
for each row execute function public.ao_treinar_creditar();

-- Usar o crédito para abater uma cobrança
create or replace function public.usar_credito(p_cobranca uuid, p_valor numeric default null)
returns public.cobrancas language plpgsql security definer set search_path = public as $$
declare v_c public.cobrancas; v_a public.academias; v_saldo numeric; v_usar numeric;
begin
  select * into v_c from public.cobrancas where id = p_cobranca;
  if v_c.id is null then
    raise exception 'Cobrança não encontrada.' using errcode = 'P0002';
  end if;
  if not (public.pode_atender(v_c.academia_id) or public.sou_eu(v_c.aluno_id)) then
    raise exception 'Você não tem acesso a esta cobrança.' using errcode = '42501';
  end if;
  if v_c.status <> 'aberta' then
    raise exception 'Só dá para usar crédito em cobrança em aberto.' using errcode = '22023';
  end if;
  select * into v_a from public.academias where id = v_c.academia_id;
  v_saldo := public.saldo_credito(v_c.aluno_id);
  if v_saldo < v_a.cashback_minimo_resgate then
    raise exception 'O mínimo para usar o crédito é R$ %.',
      replace(to_char(v_a.cashback_minimo_resgate, 'FM999999990.00'), '.', ',') using errcode = '22023';
  end if;
  v_usar := least(coalesce(p_valor, v_saldo), v_saldo, v_c.valor);
  if v_usar <= 0 then
    raise exception 'Você não tem crédito para usar.' using errcode = '22023';
  end if;
  insert into public.creditos (academia_id, aluno_id, valor, origem, descricao, cobranca_id)
  values (v_c.academia_id, v_c.aluno_id, -v_usar, 'uso',
          'Desconto em ' || v_c.descricao, p_cobranca);
  update public.cobrancas
     set valor = valor - v_usar,
         descricao = descricao || ' (cashback de R$ ' ||
                     replace(to_char(v_usar, 'FM999999990.00'), '.', ',') || ')'
   where id = p_cobranca returning * into v_c;
  -- quitou tudo com crédito
  if v_c.valor <= 0 then
    update public.cobrancas set status = 'paga', pago_em = now(), valor_pago = 0, valor = 0
     where id = p_cobranca returning * into v_c;
  end if;
  return v_c;
end $$;

create or replace function public.ajustar_credito(p_aluno uuid, p_valor numeric, p_motivo text)
returns public.creditos language plpgsql security definer set search_path = public as $$
declare v_al public.alunos; v_c public.creditos;
begin
  select * into v_al from public.alunos where id = p_aluno;
  if v_al.id is null then
    raise exception 'Aluno não encontrado.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_al.academia_id);
  if p_valor = 0 then
    raise exception 'Informe um valor.' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Diga o motivo do ajuste.' using errcode = '22023';
  end if;
  insert into public.creditos (academia_id, aluno_id, valor, origem, descricao, criado_por,
                               expira_em)
  values (v_al.academia_id, p_aluno, p_valor, 'ajuste', btrim(p_motivo), auth.uid(),
          case when p_valor > 0
               then (current_date + (select cashback_validade_dias from public.academias where id = v_al.academia_id))
               else null end)
  returning * into v_c;
  return v_c;
end $$;

-- O que o aluno vê no aplicativo
create or replace function public.meu_cashback(p_academia uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_aluno uuid; v_a public.academias; v_json json;
begin
  v_aluno := public.meu_aluno(p_academia);
  if v_aluno is null then
    raise exception 'Você não é aluno desta academia.' using errcode = '42501';
  end if;
  select * into v_a from public.academias where id = p_academia;
  select json_build_object(
    'ativo', v_a.cashback_ativo,
    'por_treino', v_a.cashback_por_treino,
    'teto_mes', v_a.cashback_teto_mes,
    'minimo_resgate', v_a.cashback_minimo_resgate,
    'saldo', public.saldo_credito(v_aluno),
    'ganho_no_mes', coalesce((select sum(c.valor) from public.creditos c
                               where c.aluno_id = v_aluno and c.valor > 0
                                 and c.criado_em >= date_trunc('month', current_date)), 0),
    'treinos_no_mes', (select count(*) from public.creditos c
                        where c.aluno_id = v_aluno and c.origem = 'treino'
                          and c.criado_em >= date_trunc('month', current_date)),
    'vence_em_breve', coalesce((select sum(c.valor) from public.creditos c
                        where c.aluno_id = v_aluno and c.valor > 0
                          and c.expira_em between current_date and current_date + 30), 0),
    'extrato', coalesce((select json_agg(x) from (
        select c.valor, c.origem, c.descricao, c.criado_em, c.expira_em
          from public.creditos c
         where c.aluno_id = v_aluno
         order by c.criado_em desc limit 30) x), '[]'::json)
  ) into v_json;
  return v_json;
end $$;

create or replace function public.relatorio_cashback(p_academia uuid, p_de date, p_ate date)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_json json;
begin
  perform public.exigir_gestao(p_academia);
  select json_build_object(
    'distribuido', coalesce(sum(c.valor) filter (where c.valor > 0), 0),
    'usado', coalesce(-sum(c.valor) filter (where c.valor < 0), 0),
    'treinos_premiados', count(*) filter (where c.origem = 'treino'),
    'alunos_premiados', count(distinct c.aluno_id) filter (where c.valor > 0),
    'saldo_em_aberto', (select coalesce(sum(x.valor), 0) from public.creditos x
                         where x.academia_id = p_academia
                           and (x.valor < 0 or x.expira_em is null or x.expira_em >= current_date))
  ) into v_json
    from public.creditos c
   where c.academia_id = p_academia and c.criado_em::date between p_de and p_ate;
  return v_json;
end $$;

-- ---------------------------------------------------------------------------
-- Disputas em time: empresas, turmas de trabalho e grupos de amigos
-- ---------------------------------------------------------------------------
alter table public.desafios
  add column if not exists modo text not null default 'individual'
    check (modo in ('individual', 'times')),
  add column if not exists max_por_time integer check (max_por_time between 2 and 100),
  add column if not exists premio_credito numeric(10,2) not null default 0
    check (premio_credito >= 0);

create table if not exists public.times (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references public.academias (id) on delete cascade,
  desafio_id   uuid not null references public.desafios (id) on delete cascade,
  nome         text not null check (length(btrim(nome)) >= 2),
  parceria_id  uuid references public.parcerias (id) on delete set null,
  capitao_id   uuid references public.alunos (id) on delete set null,
  codigo       text not null unique,
  aberto       boolean not null default true,
  criado_em    timestamptz not null default now(),
  unique (desafio_id, nome)
);
create index if not exists times_idx on public.times (desafio_id);

create table if not exists public.membros_time (
  id         uuid primary key default gen_random_uuid(),
  time_id    uuid not null references public.times (id) on delete cascade,
  aluno_id   uuid not null references public.alunos (id) on delete cascade,
  entrou_em  timestamptz not null default now(),
  unique (time_id, aluno_id)
);
create index if not exists membros_time_idx on public.membros_time (aluno_id);

-- Um aluno só joga por um time em cada desafio
create or replace function public.um_time_por_desafio()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_desafio uuid;
begin
  select t.desafio_id into v_desafio from public.times t where t.id = new.time_id;
  if exists (
    select 1 from public.membros_time m
      join public.times t on t.id = m.time_id
     where m.aluno_id = new.aluno_id and t.desafio_id = v_desafio and m.id <> new.id
  ) then
    raise exception 'Você já está em um time neste desafio.' using errcode = '23505';
  end if;
  return new;
end $$;

drop trigger if exists membro_time_unico on public.membros_time;
create trigger membro_time_unico before insert on public.membros_time
for each row execute function public.um_time_por_desafio();

create or replace function public.criar_time(
  p_desafio uuid, p_nome text, p_parceria uuid default null
) returns public.times language plpgsql security definer set search_path = public as $$
declare v_d public.desafios; v_aluno uuid; v_t public.times; v_codigo text;
begin
  select * into v_d from public.desafios where id = p_desafio;
  if v_d.id is null or not v_d.ativo then
    raise exception 'Desafio não encontrado.' using errcode = 'P0002';
  end if;
  if v_d.modo <> 'times' then
    raise exception 'Este desafio é individual.' using errcode = '22023';
  end if;
  if current_date > v_d.fim then
    raise exception 'Este desafio já terminou.' using errcode = '22023';
  end if;
  v_aluno := public.meu_aluno(v_d.academia_id);
  -- a equipe também monta time (para empresas conveniadas)
  if v_aluno is null and not public.pode_atender(v_d.academia_id) then
    raise exception 'Você não é aluno desta academia.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_nome, ''))) < 2 then
    raise exception 'Dê um nome ao time.' using errcode = '22023';
  end if;
  -- código curto, fácil de mandar no grupo do WhatsApp
  v_codigo := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  insert into public.times (academia_id, desafio_id, nome, parceria_id, capitao_id, codigo)
  values (v_d.academia_id, p_desafio, btrim(p_nome), p_parceria, v_aluno, v_codigo)
  returning * into v_t;
  if v_aluno is not null then
    insert into public.membros_time (time_id, aluno_id) values (v_t.id, v_aluno);
    insert into public.inscricoes_desafio (academia_id, desafio_id, aluno_id)
    values (v_d.academia_id, p_desafio, v_aluno)
    on conflict (desafio_id, aluno_id) do nothing;
  end if;
  return v_t;
end $$;

create or replace function public.entrar_no_time(p_codigo text)
returns public.times language plpgsql security definer set search_path = public as $$
declare v_t public.times; v_d public.desafios; v_aluno uuid; v_quantos integer;
begin
  select * into v_t from public.times where codigo = upper(btrim(p_codigo));
  if v_t.id is null then
    raise exception 'Código de time não encontrado. Confira com quem te chamou.' using errcode = 'P0002';
  end if;
  select * into v_d from public.desafios where id = v_t.desafio_id;
  v_aluno := public.meu_aluno(v_t.academia_id);
  if v_aluno is null then
    raise exception 'Este time é de outra academia.' using errcode = '42501';
  end if;
  if not v_t.aberto then
    raise exception 'Este time está fechado para novos participantes.' using errcode = '22023';
  end if;
  if current_date > v_d.fim then
    raise exception 'Este desafio já terminou.' using errcode = '22023';
  end if;
  select count(*) into v_quantos from public.membros_time where time_id = v_t.id;
  if v_d.max_por_time is not null and v_quantos >= v_d.max_por_time then
    raise exception 'O time já está completo (% pessoas).', v_d.max_por_time using errcode = '22023';
  end if;
  insert into public.membros_time (time_id, aluno_id) values (v_t.id, v_aluno)
  on conflict (time_id, aluno_id) do nothing;
  insert into public.inscricoes_desafio (academia_id, desafio_id, aluno_id)
  values (v_t.academia_id, v_t.desafio_id, v_aluno)
  on conflict (desafio_id, aluno_id) do nothing;
  return v_t;
end $$;

create or replace function public.sair_do_time(p_time uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_t public.times; v_aluno uuid;
begin
  select * into v_t from public.times where id = p_time;
  if v_t.id is null then
    raise exception 'Time não encontrado.' using errcode = 'P0002';
  end if;
  v_aluno := public.meu_aluno(v_t.academia_id);
  delete from public.membros_time where time_id = p_time and aluno_id = v_aluno;
  -- time vazio sai da disputa
  delete from public.times t
   where t.id = p_time
     and not exists (select 1 from public.membros_time m where m.time_id = t.id);
end $$;

-- Quanto cada pessoa fez no desafio (serve para o time e para o individual)
create or replace function public.feito_no_desafio(p_desafio uuid, p_aluno uuid)
returns integer language plpgsql stable security definer set search_path = public as $$
declare v_d public.desafios; v_n integer;
begin
  select * into v_d from public.desafios where id = p_desafio;
  if v_d.id is null then
    return 0;
  end if;
  if v_d.tipo = 'frequencia' then
    select count(distinct ac.momento::date)::integer into v_n from public.acessos ac
     where ac.aluno_id = p_aluno and ac.liberado
       and ac.momento::date between v_d.inicio and v_d.fim;
  elsif v_d.tipo = 'aulas' then
    select count(*)::integer into v_n from public.reservas r
     where r.aluno_id = p_aluno and r.status = 'presente'
       and r.data between v_d.inicio and v_d.fim;
  else
    select count(*)::integer into v_n from public.execucoes e
     where e.aluno_id = p_aluno and e.data between v_d.inicio and v_d.fim;
  end if;
  return coalesce(v_n, 0);
end $$;

-- A tabela da disputa entre times
create or replace function public.ranking_times(p_desafio uuid)
returns table (
  posicao bigint, time_id uuid, time_nome text, empresa text, pessoas integer,
  total integer, media numeric, meta integer, concluido boolean, meu_time boolean
) language plpgsql stable security definer set search_path = public as $$
declare v_d public.desafios; v_aluno uuid;
begin
  select * into v_d from public.desafios where id = p_desafio;
  if v_d.id is null then
    raise exception 'Desafio não encontrado.' using errcode = 'P0002';
  end if;
  if not (public.eh_membro(v_d.academia_id) or public.eh_aluno(v_d.academia_id)) then
    raise exception 'Você não tem acesso a este desafio.' using errcode = '42501';
  end if;
  v_aluno := public.meu_aluno(v_d.academia_id);
  return query
  with soma as (
    select t.id, t.nome, p.nome as empresa,
           count(m.aluno_id)::integer as pessoas,
           coalesce(sum(public.feito_no_desafio(p_desafio, m.aluno_id)), 0)::integer as total
      from public.times t
      left join public.parcerias p on p.id = t.parceria_id
      left join public.membros_time m on m.time_id = t.id
     where t.desafio_id = p_desafio
     group by t.id, t.nome, p.nome
  )
  select rank() over (order by s.total desc), s.id, s.nome, s.empresa, s.pessoas, s.total,
         case when s.pessoas = 0 then 0 else round(s.total::numeric / s.pessoas, 1) end,
         v_d.meta,
         case when s.pessoas = 0 then false
              else s.total >= v_d.meta * s.pessoas end,
         exists (select 1 from public.membros_time m
                  where m.time_id = s.id and m.aluno_id = v_aluno)
    from soma s
   order by s.total desc, s.nome;
end $$;

-- Quem está no meu time e quanto cada um fez
create or replace function public.meu_time(p_desafio uuid)
returns table (
  time_id uuid, time_nome text, codigo text, empresa text, sou_capitao boolean,
  aluno_id uuid, aluno text, feito integer, meta integer, sou_eu boolean
) language plpgsql stable security definer set search_path = public as $$
declare v_d public.desafios; v_aluno uuid; v_time uuid;
begin
  select * into v_d from public.desafios where id = p_desafio;
  if v_d.id is null then
    raise exception 'Desafio não encontrado.' using errcode = 'P0002';
  end if;
  v_aluno := public.meu_aluno(v_d.academia_id);
  if v_aluno is null then
    raise exception 'Você não é aluno desta academia.' using errcode = '42501';
  end if;
  select t.id into v_time from public.times t
    join public.membros_time m on m.time_id = t.id
   where t.desafio_id = p_desafio and m.aluno_id = v_aluno;
  if v_time is null then
    return;
  end if;
  return query
    select t.id, t.nome, t.codigo, p.nome, t.capitao_id = v_aluno,
           al.id, al.nome, public.feito_no_desafio(p_desafio, al.id), v_d.meta, al.id = v_aluno
      from public.times t
      left join public.parcerias p on p.id = t.parceria_id
      join public.membros_time m on m.time_id = t.id
      join public.alunos al on al.id = m.aluno_id
     where t.id = v_time
     order by public.feito_no_desafio(p_desafio, al.id) desc, al.nome;
end $$;

-- Premiar em crédito quem bateu a meta
create or replace function public.premiar_desafio(p_desafio uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_d public.desafios; v_r record; v_n integer := 0; v_validade integer;
begin
  select * into v_d from public.desafios where id = p_desafio;
  if v_d.id is null then
    raise exception 'Desafio não encontrado.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_d.academia_id);
  if v_d.premio_credito <= 0 then
    raise exception 'Este desafio não tem prêmio em crédito.' using errcode = '22023';
  end if;
  select cashback_validade_dias into v_validade from public.academias where id = v_d.academia_id;
  for v_r in
    select i.aluno_id from public.inscricoes_desafio i
     where i.desafio_id = p_desafio
       and public.feito_no_desafio(p_desafio, i.aluno_id) >= v_d.meta
       and not exists (select 1 from public.creditos c
                        where c.desafio_id = p_desafio and c.aluno_id = i.aluno_id)
  loop
    insert into public.creditos (academia_id, aluno_id, valor, origem, descricao, desafio_id, expira_em)
    values (v_d.academia_id, v_r.aluno_id, v_d.premio_credito, 'desafio',
            'Prêmio do desafio ' || v_d.nome, p_desafio,
            (current_date + coalesce(v_validade, 180)));
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- Frequência passa a contar pelo momento da passagem
-- ---------------------------------------------------------------------------
create or replace function public.ranking_desafio(p_desafio uuid)
returns table (posicao bigint, aluno_id uuid, aluno text, feito integer, meta integer, concluido boolean, sou_eu boolean)
language plpgsql stable security definer set search_path = public as $$
declare v_d public.desafios;
begin
  select * into v_d from public.desafios where id = p_desafio;
  if v_d.id is null then
    raise exception 'Desafio não encontrado.' using errcode = 'P0002';
  end if;
  if not (public.eh_membro(v_d.academia_id) or public.eh_aluno(v_d.academia_id)) then
    raise exception 'Você não tem acesso a este desafio.' using errcode = '42501';
  end if;
  return query
  with contagem as (
    select i.aluno_id, public.feito_no_desafio(p_desafio, i.aluno_id) as feito
      from public.inscricoes_desafio i
     where i.desafio_id = p_desafio
  )
  select rank() over (order by c.feito desc), c.aluno_id, al.nome, c.feito, v_d.meta,
         c.feito >= v_d.meta, public.sou_eu(c.aluno_id)
    from contagem c join public.alunos al on al.id = c.aluno_id
   order by c.feito desc, al.nome;
end $$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.creditos     enable row level security;
alter table public.times        enable row level security;
alter table public.membros_time enable row level security;

drop policy if exists creditos_leitura on public.creditos;
create policy creditos_leitura on public.creditos for select to authenticated
  using (public.pode_atender(academia_id) or public.sou_eu(aluno_id));

drop policy if exists times_leitura on public.times;
create policy times_leitura on public.times for select to authenticated
  using (public.eh_membro(academia_id) or public.eh_aluno(academia_id));
drop policy if exists times_escrita on public.times;
create policy times_escrita on public.times for update to authenticated
  using (public.pode_atender(academia_id) or public.sou_eu(capitao_id))
  with check (public.pode_atender(academia_id) or public.sou_eu(capitao_id));

drop policy if exists membros_time_leitura on public.membros_time;
create policy membros_time_leitura on public.membros_time for select to authenticated
  using (exists (select 1 from public.times t
                  where t.id = time_id
                    and (public.eh_membro(t.academia_id) or public.eh_aluno(t.academia_id))));

grant select on public.creditos, public.times, public.membros_time to authenticated;
grant update (nome, aberto) on public.times to authenticated;
grant all on public.creditos, public.times, public.membros_time to service_role;

-- feito_no_desafio diria a frequência de qualquer aluno a quem perguntasse:
-- fica só para as funções de ranking, que já conferem quem está pedindo
revoke execute on function public.feito_no_desafio(uuid, uuid) from public, anon, authenticated;

grant execute on function
  public.saldo_credito(uuid),
  public.usar_credito(uuid, numeric),
  public.ajustar_credito(uuid, numeric, text),
  public.meu_cashback(uuid),
  public.relatorio_cashback(uuid, date, date),
  public.criar_time(uuid, text, uuid),
  public.entrar_no_time(text),
  public.sair_do_time(uuid),
  public.ranking_times(uuid),
  public.meu_time(uuid),
  public.premiar_desafio(uuid)
to authenticated;
