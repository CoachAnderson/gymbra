-- =============================================================================
-- Gymbra — parceiros de check-in (Wellhub / TotalPass)
-- A pessoa faz o check-in no aplicativo do parceiro, a academia valida e a
-- catraca libera. Fica tudo registrado para conferir o repasse no fim do mês.
-- Rode depois de 0001 a 0016.
-- =============================================================================

do $$ begin
  alter type public.origem_acesso add value if not exists 'parceiro';
exception when others then null; end $$;
do $$ begin
  alter type public.motivo_acesso add value if not exists 'parceiro';
exception when others then null; end $$;
do $$ begin
  alter type public.motivo_acesso add value if not exists 'parceiro_sem_checkin';
exception when others then null; end $$;

-- Os valores novos do enum só são usados dentro de funções plpgsql, nunca em
-- comando direto desta migração: assim ela roda inteira numa transação só.

-- ---------------------------------------------------------------------------
-- Quais parceiros a academia aceita
-- ---------------------------------------------------------------------------
create table if not exists public.parceiros_acesso (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  unidade_id    uuid references public.unidades (id) on delete set null,
  tipo          text not null check (tipo in ('wellhub', 'totalpass', 'outro')),
  nome          text not null check (length(btrim(nome)) >= 2),
  -- identificação da unidade no sistema do parceiro
  gym_id        text,
  -- chave da API: fica em branco até a academia receber do parceiro
  api_key       text,
  automatico    boolean not null default false,
  valor_repasse numeric(10,2) not null default 0 check (valor_repasse >= 0),
  conta_vaga    boolean not null default true,
  ativo         boolean not null default true,
  observacao    text,
  criado_em     timestamptz not null default now(),
  unique (academia_id, tipo, nome)
);
create index if not exists parceiros_acesso_idx on public.parceiros_acesso (academia_id);

alter table public.acessos
  add column if not exists parceiro_id uuid references public.parceiros_acesso (id) on delete set null;

create table if not exists public.checkins_parceiro (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references public.academias (id) on delete cascade,
  parceiro_id  uuid not null references public.parceiros_acesso (id) on delete cascade,
  codigo       text not null,
  visitante    text,
  aula_id      uuid references public.aulas (id) on delete set null,
  momento      timestamptz not null default now(),
  validado     boolean not null default false,
  acesso_id    uuid references public.acessos (id) on delete set null,
  repasse      numeric(10,2) not null default 0,
  resposta     jsonb,
  validado_por uuid references auth.users (id) on delete set null,
  criado_em    timestamptz not null default now(),
  -- o dia do check-in no fuso da academia, para não contar duas vezes
  dia          date generated always as
                 ((timezone('America/Sao_Paulo', momento))::date) stored
);
alter table public.checkins_parceiro
  add column if not exists dia date generated always as
    ((timezone('America/Sao_Paulo', momento))::date) stored;
-- o mesmo código não entra duas vezes no mesmo dia
create unique index if not exists checkins_parceiro_unico
  on public.checkins_parceiro (parceiro_id, codigo, dia);
create index if not exists checkins_parceiro_idx
  on public.checkins_parceiro (academia_id, momento desc);

-- a liberação da catraca passa a valer também para visitante de parceiro
alter table public.liberacoes_app alter column aluno_id drop not null;
alter table public.liberacoes_app
  add column if not exists checkin_parceiro_id uuid
    references public.checkins_parceiro (id) on delete cascade;
do $$ begin
  alter table public.liberacoes_app
    add constraint liberacao_tem_dono
    check (aluno_id is not null or checkin_parceiro_id is not null);
exception when duplicate_object then null; end $$;

create or replace function public.salvar_parceiro(
  p_academia uuid, p_tipo text, p_nome text, p_gym_id text default null,
  p_api_key text default null, p_automatico boolean default false,
  p_valor numeric default 0, p_conta_vaga boolean default true,
  p_id uuid default null
) returns public.parceiros_acesso language plpgsql security definer set search_path = public as $$
declare v_p public.parceiros_acesso;
begin
  perform public.exigir_gestao(p_academia);
  if p_tipo not in ('wellhub', 'totalpass', 'outro') then
    raise exception 'Parceiro não reconhecido.' using errcode = '22023';
  end if;
  if p_automatico and length(btrim(coalesce(p_api_key, ''))) < 8 then
    raise exception 'Para validar sozinho é preciso a chave de API do parceiro. Peça ao parceiro e cole aqui.'
      using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.parceiros_acesso
      (academia_id, tipo, nome, gym_id, api_key, automatico, valor_repasse, conta_vaga)
    values (p_academia, p_tipo, btrim(p_nome), nullif(btrim(coalesce(p_gym_id, '')), ''),
            nullif(btrim(coalesce(p_api_key, '')), ''), p_automatico, p_valor, p_conta_vaga)
    returning * into v_p;
  else
    update public.parceiros_acesso
       set tipo = p_tipo, nome = btrim(p_nome),
           gym_id = nullif(btrim(coalesce(p_gym_id, '')), ''),
           api_key = coalesce(nullif(btrim(coalesce(p_api_key, '')), ''), api_key),
           automatico = p_automatico, valor_repasse = p_valor, conta_vaga = p_conta_vaga
     where id = p_id and academia_id = p_academia
    returning * into v_p;
    if v_p.id is null then
      raise exception 'Parceiro não encontrado.' using errcode = 'P0002';
    end if;
  end if;
  return v_p;
end $$;

-- A chave nunca sai do banco para o navegador
create or replace function public.parceiros_da_academia(p_academia uuid)
returns table (
  id uuid, tipo text, nome text, gym_id text, tem_chave boolean, automatico boolean,
  valor_repasse numeric, conta_vaga boolean, ativo boolean, checkins_mes bigint
) language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_gestao(p_academia);
  return query
    select p.id, p.tipo, p.nome, p.gym_id, p.api_key is not null, p.automatico,
           p.valor_repasse, p.conta_vaga, p.ativo,
           (select count(*) from public.checkins_parceiro c
             where c.parceiro_id = p.id and c.momento >= date_trunc('month', current_date))
      from public.parceiros_acesso p
     where p.academia_id = p_academia
     order by p.ativo desc, p.nome;
end $$;

create or replace function public.desligar_parceiro(p_parceiro uuid, p_ativo boolean)
returns public.parceiros_acesso language plpgsql security definer set search_path = public as $$
declare v_p public.parceiros_acesso;
begin
  select * into v_p from public.parceiros_acesso where id = p_parceiro;
  if v_p.id is null then
    raise exception 'Parceiro não encontrado.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_p.academia_id);
  update public.parceiros_acesso set ativo = p_ativo where id = p_parceiro returning * into v_p;
  return v_p;
end $$;

-- ---------------------------------------------------------------------------
-- Validar o check-in e liberar a catraca
-- ---------------------------------------------------------------------------
create or replace function public.validar_checkin_parceiro(
  p_parceiro uuid, p_codigo text, p_visitante text default null,
  p_aula uuid default null, p_resposta jsonb default null
) returns json language plpgsql security definer set search_path = public as $$
declare
  v_p public.parceiros_acesso; v_c public.checkins_parceiro; v_acesso uuid;
  v_codigo text; v_disp uuid; v_ponte uuid; v_vagas integer; v_ocupadas integer;
begin
  select * into v_p from public.parceiros_acesso where id = p_parceiro;
  if v_p.id is null then
    raise exception 'Parceiro não encontrado.' using errcode = 'P0002';
  end if;
  perform public.exigir_atendimento(v_p.academia_id);
  if not v_p.ativo then
    raise exception 'Este parceiro está desligado no momento.' using errcode = '22023';
  end if;
  v_codigo := upper(btrim(coalesce(p_codigo, '')));
  if length(v_codigo) < 3 then
    raise exception 'Digite o código que aparece no aplicativo do visitante.' using errcode = '22023';
  end if;

  -- a vaga da aula é a mesma dos alunos da casa: o visitante do parceiro
  -- entra na mesma conta, para a recepção não vender vaga que não existe
  if p_aula is not null and v_p.conta_vaga then
    select a.capacidade into v_vagas from public.aulas a
     where a.id = p_aula and a.academia_id = v_p.academia_id;
    if v_vagas is null then
      raise exception 'Aula não encontrada nesta academia.' using errcode = 'P0002';
    end if;
    if v_vagas > 0 then
      v_ocupadas := public.ocupadas(p_aula, current_date)
                  + (select count(*) from public.checkins_parceiro c
                      where c.aula_id = p_aula and c.dia = current_date and c.validado);
      if v_ocupadas >= v_vagas then
        raise exception 'Esta aula já está com as vagas cheias.' using errcode = '22023';
      end if;
    end if;
  end if;

  insert into public.checkins_parceiro
    (academia_id, parceiro_id, codigo, visitante, aula_id, validado, repasse, resposta, validado_por)
  values (v_p.academia_id, p_parceiro, v_codigo, nullif(btrim(coalesce(p_visitante, '')), ''),
          p_aula, true, v_p.valor_repasse, p_resposta, auth.uid())
  returning * into v_c;

  insert into public.acessos
    (academia_id, unidade_id, liberado, motivo, origem, parceiro_id, valor_lido, observacao)
  values (v_p.academia_id, v_p.unidade_id, true, 'parceiro'::public.motivo_acesso,
          'parceiro'::public.origem_acesso, p_parceiro, v_codigo,
          coalesce(v_c.visitante, 'Visitante ' || v_p.nome))
  returning id into v_acesso;
  update public.checkins_parceiro set acesso_id = v_acesso where id = v_c.id;

  -- manda a catraca girar, igual ao check-in pelo aplicativo
  select d.id, d.ponte_id into v_disp, v_ponte
    from public.dispositivos d
    join public.pontes pt on pt.id = d.ponte_id
   where pt.academia_id = v_p.academia_id and d.ativo
     and coalesce(d.sentido, 'entrada') <> 'saida'
   order by d.criado_em limit 1;
  if v_disp is not null then
    insert into public.liberacoes_app
      (academia_id, checkin_parceiro_id, acesso_id, ponte_id, dispositivo_id)
    values (v_p.academia_id, v_c.id, v_acesso, v_ponte, v_disp);
  end if;

  return json_build_object(
    'ok', true,
    'parceiro', v_p.nome,
    'codigo', v_codigo,
    'visitante', v_c.visitante,
    'catraca', v_disp is not null,
    'repasse', v_p.valor_repasse,
    'checkin_id', v_c.id
  );
exception when unique_violation then
  raise exception 'Este código já foi usado hoje.' using errcode = '23505';
end $$;

create or replace function public.recusar_checkin_parceiro(
  p_parceiro uuid, p_codigo text, p_motivo text
) returns public.checkins_parceiro language plpgsql security definer set search_path = public as $$
declare v_p public.parceiros_acesso; v_c public.checkins_parceiro;
begin
  select * into v_p from public.parceiros_acesso where id = p_parceiro;
  if v_p.id is null then
    raise exception 'Parceiro não encontrado.' using errcode = 'P0002';
  end if;
  perform public.exigir_atendimento(v_p.academia_id);
  insert into public.checkins_parceiro
    (academia_id, parceiro_id, codigo, validado, resposta, validado_por)
  values (v_p.academia_id, p_parceiro, upper(btrim(p_codigo)), false,
          jsonb_build_object('recusado', btrim(coalesce(p_motivo, 'sem motivo'))), auth.uid())
  returning * into v_c;
  insert into public.acessos
    (academia_id, unidade_id, liberado, motivo, origem, parceiro_id, valor_lido, observacao)
  values (v_p.academia_id, v_p.unidade_id, false,
          'parceiro_sem_checkin'::public.motivo_acesso, 'parceiro'::public.origem_acesso,
          p_parceiro, upper(btrim(p_codigo)), btrim(coalesce(p_motivo, '')));
  return v_c;
end $$;

create or replace function public.checkins_de_hoje(p_academia uuid)
returns table (
  id uuid, parceiro text, tipo text, codigo text, visitante text, aula text,
  momento timestamptz, validado boolean, repasse numeric
) language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_atendimento(p_academia);
  return query
    select c.id, p.nome, p.tipo, c.codigo, c.visitante, au.nome, c.momento, c.validado, c.repasse
      from public.checkins_parceiro c
      join public.parceiros_acesso p on p.id = c.parceiro_id
      left join public.aulas au on au.id = c.aula_id
     where c.academia_id = p_academia and c.dia = current_date
     order by c.momento desc;
end $$;

-- ---------------------------------------------------------------------------
-- Conciliação: confere o que o parceiro deve pagar
-- ---------------------------------------------------------------------------
create or replace function public.conciliacao_parceiros(
  p_academia uuid, p_de date, p_ate date
) returns table (
  parceiro text, tipo text, validados bigint, recusados bigint,
  pessoas bigint, valor_unitario numeric, previsto numeric
) language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_gestao(p_academia);
  return query
    select p.nome, p.tipo,
           count(*) filter (where c.validado),
           count(*) filter (where not c.validado),
           count(distinct c.codigo) filter (where c.validado),
           p.valor_repasse,
           coalesce(sum(c.repasse) filter (where c.validado), 0)
      from public.parceiros_acesso p
      left join public.checkins_parceiro c
        on c.parceiro_id = p.id and c.dia between p_de and p_ate
     where p.academia_id = p_academia
     group by p.id, p.nome, p.tipo, p.valor_repasse
     having count(c.id) > 0
     order by 7 desc, p.nome;
end $$;

create or replace function public.extrato_parceiro(
  p_parceiro uuid, p_de date, p_ate date
) returns table (dia date, validados bigint, recusados bigint, previsto numeric)
language plpgsql stable security definer set search_path = public as $$
declare v_p public.parceiros_acesso;
begin
  select * into v_p from public.parceiros_acesso where id = p_parceiro;
  if v_p.id is null then
    raise exception 'Parceiro não encontrado.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_p.academia_id);
  return query
    select c.dia, count(*) filter (where c.validado), count(*) filter (where not c.validado),
           coalesce(sum(c.repasse) filter (where c.validado), 0)
      from public.checkins_parceiro c
     where c.parceiro_id = p_parceiro and c.dia between p_de and p_ate
     group by c.dia order by c.dia desc;
end $$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.parceiros_acesso  enable row level security;
alter table public.checkins_parceiro enable row level security;

-- a chave de API não é legível pelo navegador: ninguém faz select direto
drop policy if exists parceiros_acesso_nada on public.parceiros_acesso;
drop policy if exists checkins_parceiro_leitura on public.checkins_parceiro;
create policy checkins_parceiro_leitura on public.checkins_parceiro for select to authenticated
  using (public.pode_atender(academia_id));

grant select on public.checkins_parceiro to authenticated;
grant all on public.parceiros_acesso, public.checkins_parceiro to service_role;

grant execute on function
  public.salvar_parceiro(uuid, text, text, text, text, boolean, numeric, boolean, uuid),
  public.parceiros_da_academia(uuid),
  public.desligar_parceiro(uuid, boolean),
  public.validar_checkin_parceiro(uuid, text, text, uuid, jsonb),
  public.recusar_checkin_parceiro(uuid, text, text),
  public.checkins_de_hoje(uuid),
  public.conciliacao_parceiros(uuid, date, date),
  public.extrato_parceiro(uuid, date, date)
to authenticated;

-- ---------------------------------------------------------------------------
-- A catraca também gira para o visitante do parceiro
-- ---------------------------------------------------------------------------
drop function if exists public.liberacoes_pendentes(uuid);
create or replace function public.liberacoes_pendentes(p_academia uuid)
returns table (id uuid, aluno_id uuid, aluno text, origem text, vale_ate timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_membro(p_academia) then
    raise exception 'Você não é da equipe desta academia.' using errcode = '42501';
  end if;
  return query
    select l.id, l.aluno_id,
           coalesce(al.nome, cp.visitante, 'Visitante ' || pa.nome, 'Visitante'),
           case when l.aluno_id is not null then 'aluno' else coalesce(pa.tipo, 'parceiro') end,
           l.vale_ate
      from public.liberacoes_app l
      left join public.alunos al on al.id = l.aluno_id
      left join public.checkins_parceiro cp on cp.id = l.checkin_parceiro_id
      left join public.parceiros_acesso pa on pa.id = cp.parceiro_id
     where l.academia_id = p_academia and l.usado_em is null and l.vale_ate > now()
     order by l.criado_em;
end $$;
grant execute on function public.liberacoes_pendentes(uuid) to authenticated;
