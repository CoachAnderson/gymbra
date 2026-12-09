-- =============================================================================
-- Gymbra — preço por faixa de alunos
-- A assinatura deixa de ser um valor só e passa a seguir a faixa em que a
-- academia está, pela média de alunos ativos do período — do jeito que o
-- mercado cobra, e com o preço publicado, que os concorrentes não fazem.
-- Rode depois de 0001 a 0019.
-- =============================================================================

create table if not exists public.faixas_assinatura (
  id            uuid primary key default gen_random_uuid(),
  nome          text not null,
  -- o teto da faixa; nulo é a última faixa, "acima disso"
  ate_alunos    integer check (ate_alunos is null or ate_alunos > 0),
  preco_mensal  numeric(10,2) not null check (preco_mensal >= 0),
  -- no plano anual a academia paga 10 meses e usa 12
  meses_gratis_anual integer not null default 2 check (meses_gratis_anual between 0 and 6),
  sob_consulta  boolean not null default false,
  ordem         integer not null,
  ativa         boolean not null default true,
  unique (ordem)
);

alter table public.configuracoes_plataforma
  add column if not exists desconto_leitor_pct numeric(5,2) not null default 0
    check (desconto_leitor_pct between 0 and 100),
  add column if not exists meses_desconto_leitor integer not null default 12
    check (meses_desconto_leitor between 0 and 60);

-- Os valores que entram no ar. Pensados para ficar abaixo do que o mercado
-- cobra hoje sem virar "barato demais", que é o preço que não se consegue
-- aumentar depois.
insert into public.faixas_assinatura (nome, ate_alunos, preco_mensal, ordem, sob_consulta)
values
  ('Até 100 alunos',   100,  179.00, 1, false),
  ('De 101 a 300',     300,  279.00, 2, false),
  ('De 301 a 600',     600,  429.00, 3, false),
  ('Acima de 600',     null,   0.00, 4, true)
on conflict (ordem) do nothing;

update public.configuracoes_plataforma
   set dias_teste_padrao = case when dias_teste_padrao is null or dias_teste_padrao = 0 then 14 else dias_teste_padrao end,
       dias_teste_livro  = case when dias_teste_livro is null or dias_teste_livro = 0 then 30 else dias_teste_livro end,
       desconto_leitor_pct = case when desconto_leitor_pct = 0 then 30 else desconto_leitor_pct end;

insert into public.configuracoes_plataforma (dias_teste_padrao, dias_teste_livro, desconto_leitor_pct)
select 14, 30, 30
 where not exists (select 1 from public.configuracoes_plataforma);

-- ---------------------------------------------------------------------------
-- Em que faixa a academia está
-- ---------------------------------------------------------------------------

-- Conta os alunos com matrícula ativa hoje.
create or replace function public.alunos_ativos(p_academia uuid)
returns integer language sql stable security definer set search_path = public as $$
  select count(distinct m.aluno_id)::integer
    from public.matriculas m
   where m.academia_id = p_academia and m.status = 'ativa'
     and m.data_fim >= current_date
$$;

-- A cobrança segue a média do período, e não o pico: assim a academia não
-- ganha nada descadastrando aluno no fim do mês, e o radar de evasão
-- continua com a base inteira.
create table if not exists public.medicoes_alunos (
  academia_id uuid not null references public.academias (id) on delete cascade,
  dia         date not null default current_date,
  ativos      integer not null,
  primary key (academia_id, dia)
);

create or replace function public.medir_alunos()
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer := 0;
begin
  insert into public.medicoes_alunos (academia_id, dia, ativos)
  select a.id, current_date, public.alunos_ativos(a.id)
    from public.academias a
  on conflict (academia_id, dia) do update set ativos = excluded.ativos;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.media_alunos(p_academia uuid, p_dias integer default 30)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(
    (select round(avg(m.ativos))::integer from public.medicoes_alunos m
      where m.academia_id = p_academia
        and m.dia > current_date - greatest(coalesce(p_dias, 30), 1)),
    public.alunos_ativos(p_academia))
$$;

create or replace function public.faixa_da_academia(p_academia uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_media integer; v_f public.faixas_assinatura; v_c public.configuracoes_plataforma; v_desc numeric;
begin
  if not (public.pode_gerir(p_academia) or public.eh_admin_plataforma()) then
    raise exception 'Você não tem acesso a esta academia.' using errcode = '42501';
  end if;
  v_media := public.media_alunos(p_academia, 30);
  select * into v_c from public.configuracoes_plataforma limit 1;
  select * into v_f from public.faixas_assinatura f
   where f.ativa and (f.ate_alunos is null or v_media <= f.ate_alunos)
   order by f.ordem limit 1;
  if v_f.id is null then
    select * into v_f from public.faixas_assinatura where ativa order by ordem desc limit 1;
  end if;

  -- o desconto de leitor vale enquanto durar o prazo, contado da entrada
  v_desc := 0;
  if exists (
    select 1 from public.academias a
     where a.id = p_academia and a.codigo_livro is not null
       and a.criado_em > now() - make_interval(months => coalesce(v_c.meses_desconto_leitor, 12))
  ) then
    v_desc := coalesce(v_c.desconto_leitor_pct, 0);
  end if;

  return json_build_object(
    'media_alunos', v_media,
    'ativos_hoje', public.alunos_ativos(p_academia),
    'faixa', v_f.nome,
    'sob_consulta', v_f.sob_consulta,
    'preco_mensal', v_f.preco_mensal,
    'desconto_pct', v_desc,
    'preco_com_desconto', round(v_f.preco_mensal * (1 - v_desc / 100), 2),
    'meses_gratis_anual', v_f.meses_gratis_anual,
    'preco_anual', round(v_f.preco_mensal * (12 - v_f.meses_gratis_anual) * (1 - v_desc / 100), 2)
  );
end $$;

-- A tabela de preços, aberta: qualquer um vê, inclusive quem ainda não entrou
create or replace function public.tabela_de_precos()
returns table (nome text, ate_alunos integer, preco_mensal numeric,
               preco_anual numeric, meses_gratis_anual integer, sob_consulta boolean)
language sql stable security definer set search_path = public as $$
  select f.nome, f.ate_alunos, f.preco_mensal,
         round(f.preco_mensal * (12 - f.meses_gratis_anual), 2),
         f.meses_gratis_anual, f.sob_consulta
    from public.faixas_assinatura f
   where f.ativa order by f.ordem
$$;

create or replace function public.condicoes_do_teste()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object(
    'dias_sem_codigo', c.dias_teste_padrao,
    'dias_com_codigo', c.dias_teste_livro,
    'desconto_leitor_pct', c.desconto_leitor_pct,
    'meses_desconto_leitor', c.meses_desconto_leitor
  ) from public.configuracoes_plataforma c limit 1
$$;

-- ---------------------------------------------------------------------------
-- A plataforma mexe nos preços
-- ---------------------------------------------------------------------------
create or replace function public.salvar_faixa(
  p_id uuid, p_nome text, p_ate integer, p_preco numeric,
  p_meses_gratis integer, p_sob_consulta boolean, p_ordem integer
) returns public.faixas_assinatura language plpgsql security definer set search_path = public as $$
declare v_f public.faixas_assinatura;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Só a Medeiros Labs mexe na tabela de preços.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_nome, ''))) < 3 then
    raise exception 'Dê um nome à faixa.' using errcode = '22023';
  end if;
  if not p_sob_consulta and coalesce(p_preco, 0) <= 0 then
    raise exception 'Informe o preço da faixa.' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.faixas_assinatura (nome, ate_alunos, preco_mensal, meses_gratis_anual, sob_consulta, ordem)
    values (btrim(p_nome), p_ate, coalesce(p_preco, 0), coalesce(p_meses_gratis, 2),
            coalesce(p_sob_consulta, false), p_ordem)
    returning * into v_f;
  else
    update public.faixas_assinatura
       set nome = btrim(p_nome), ate_alunos = p_ate, preco_mensal = coalesce(p_preco, 0),
           meses_gratis_anual = coalesce(p_meses_gratis, 2),
           sob_consulta = coalesce(p_sob_consulta, false), ordem = p_ordem
     where id = p_id returning * into v_f;
    if v_f.id is null then
      raise exception 'Faixa não encontrada.' using errcode = 'P0002';
    end if;
  end if;
  return v_f;
end $$;

create or replace function public.salvar_condicoes_do_teste(
  p_dias_sem integer, p_dias_com integer, p_desconto numeric, p_meses_desconto integer
) returns public.configuracoes_plataforma language plpgsql security definer set search_path = public as $$
declare v_c public.configuracoes_plataforma;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Só a Medeiros Labs mexe nestas condições.' using errcode = '42501';
  end if;
  if p_dias_sem < 0 or p_dias_sem > 365 or p_dias_com < 0 or p_dias_com > 365 then
    raise exception 'Os dias de teste precisam ficar entre 0 e 365.' using errcode = '22023';
  end if;
  if p_desconto < 0 or p_desconto > 100 then
    raise exception 'O desconto vai de 0 a 100%%.' using errcode = '22023';
  end if;
  update public.configuracoes_plataforma
     set dias_teste_padrao = p_dias_sem, dias_teste_livro = p_dias_com,
         desconto_leitor_pct = p_desconto,
         meses_desconto_leitor = greatest(coalesce(p_meses_desconto, 12), 0),
         atualizado_em = now()
  returning * into v_c;
  return v_c;
end $$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.faixas_assinatura enable row level security;
alter table public.medicoes_alunos   enable row level security;

drop policy if exists faixas_leitura on public.faixas_assinatura;
create policy faixas_leitura on public.faixas_assinatura for select to authenticated, anon
  using (ativa);

grant select on public.faixas_assinatura to authenticated, anon;
grant all on public.faixas_assinatura, public.medicoes_alunos to service_role;

-- O Postgres concede execução a "public" por padrão, então revogar de anon ou
-- de authenticated sozinho não fecha a porta: tem de tirar de public também.
revoke execute on function public.medir_alunos() from public, anon, authenticated;
revoke execute on function public.alunos_ativos(uuid) from public, anon, authenticated;
revoke execute on function public.media_alunos(uuid, integer) from public, anon, authenticated;
revoke execute on function public.faixa_da_academia(uuid) from public, anon;
revoke execute on function public.salvar_faixa(uuid, text, integer, numeric, integer, boolean, integer)
  from public, anon;
revoke execute on function public.salvar_condicoes_do_teste(integer, integer, numeric, integer)
  from public, anon;

grant execute on function
  public.tabela_de_precos(), public.condicoes_do_teste()
to authenticated, anon;

grant execute on function
  public.faixa_da_academia(uuid),
  public.salvar_faixa(uuid, text, integer, numeric, integer, boolean, integer),
  public.salvar_condicoes_do_teste(integer, integer, numeric, integer)
to authenticated;

-- ---------------------------------------------------------------------------
-- A medição diária, pelo agendador do próprio banco quando ele estiver ligado
-- ---------------------------------------------------------------------------
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('gymbra-medir-alunos');
  end if;
exception when others then null; end $$;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('gymbra-medir-alunos', '10 4 * * *', 'select public.medir_alunos()');
  end if;
exception when others then null; end $$;
