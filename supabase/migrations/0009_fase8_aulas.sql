-- =============================================================================
-- Gymbra — Fase 8: Aulas e áreas especiais
-- Grade de aulas, reserva com fila de espera, presença e ocupação; piscina
-- (turmas, níveis e qualidade da água), grupos especiais (aferição antes da
-- aula), espaço kids (check-in com responsável autorizado) e personais.
-- Cada área só aparece para a academia que marcou que tem.
-- Rode depois de 0001 a 0008.
-- =============================================================================

do $$ begin
  create type public.modo_aula as enum ('reserva', 'turma_fixa');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.status_reserva as enum ('reservada', 'fila', 'presente', 'falta', 'cancelada');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.status_ocorrencia as enum ('prevista', 'realizada', 'cancelada');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Áreas que a academia tem: ligam e desligam os módulos
-- ---------------------------------------------------------------------------
alter table public.academias
  add column if not exists areas public.area_academia[] not null
    default array['musculacao', 'coletivas']::public.area_academia[];

create or replace function public.tem_area(p_academia uuid, p_area public.area_academia)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select p_area = any (a.areas) from public.academias a where a.id = p_academia), false)
$$;

create or replace function public.exigir_area(p_academia uuid, p_area public.area_academia)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.tem_area(p_academia, p_area) then
    raise exception 'Esta academia não tem %. Ligue a área no cadastro da academia.', public.nome_area(p_area)
      using errcode = '42501';
  end if;
end $$;

create or replace function public.definir_areas(p_academia uuid, p_areas public.area_academia[])
returns public.area_academia[] language plpgsql security definer set search_path = public as $$
begin
  perform public.exigir_gestao(p_academia);
  if p_areas is null or array_length(p_areas, 1) is null then
    raise exception 'Escolha pelo menos uma área.' using errcode = '22023';
  end if;
  update public.academias set areas = p_areas where id = p_academia;
  return p_areas;
end $$;

-- Quem trabalha a aula: recepção reserva, professor dá aula e marca presença
create or replace function public.pode_aula(p_academia uuid)
returns boolean language sql stable security definer set search_path = public as $$
  -- coalesce: quem não é da academia recebe falso, nunca nulo
  select coalesce(public.papel_em(p_academia) in ('dono', 'coordenador', 'recepcao', 'professor'), false)
$$;

create or replace function public.exigir_aula(p_academia uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pode_aula(p_academia) then
    raise exception 'Você não tem permissão para mexer nas aulas.' using errcode = '42501';
  end if;
  if not public.academia_ativa(p_academia) then
    raise exception 'O período de teste terminou. A conta está em modo somente leitura.' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Salas (onde a aula acontece)
-- ---------------------------------------------------------------------------
create table if not exists public.salas (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  nome        text not null check (length(btrim(nome)) >= 2),
  area        public.area_academia not null default 'coletivas',
  capacidade  integer not null default 20 check (capacidade between 1 and 500),
  ativa       boolean not null default true,
  criado_em   timestamptz not null default now(),
  unique (academia_id, nome)
);
create index if not exists salas_academia_idx on public.salas (academia_id) where ativa;

-- ---------------------------------------------------------------------------
-- Aulas da grade (turma que se repete toda semana)
-- ---------------------------------------------------------------------------
create table if not exists public.aulas (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  nome          text not null check (length(btrim(nome)) >= 2),
  area          public.area_academia not null default 'coletivas',
  sala_id       uuid references public.salas (id) on delete set null,
  professor_id  uuid references auth.users (id) on delete set null,
  dia_semana    smallint not null check (dia_semana between 0 and 6), -- 0 = domingo
  hora          time not null,
  duracao_min   integer not null default 60 check (duracao_min between 10 and 300),
  capacidade    integer not null check (capacidade between 1 and 500),
  modo          public.modo_aula not null default 'reserva',
  nivel         text,
  descricao     text,
  -- regras de segurança: grupos especiais pedem liberação médica e aferição
  exige_liberacao boolean not null default false,
  exige_afericao  boolean not null default false,
  -- quando a reserva abre e fecha (horas antes da aula)
  abre_horas    integer not null default 168 check (abre_horas between 1 and 720),
  fecha_min     integer not null default 0 check (fecha_min between 0 and 1440),
  inicio        date not null default current_date,
  fim           date,
  ativa         boolean not null default true,
  criado_em     timestamptz not null default now(),
  check (fim is null or fim >= inicio)
);
create index if not exists aulas_grade_idx on public.aulas (academia_id, dia_semana, hora) where ativa;

-- Um dia específico da aula: pode ser cancelado ou ter professor substituto
create table if not exists public.ocorrencias (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  aula_id       uuid not null references public.aulas (id) on delete cascade,
  data          date not null,
  status        public.status_ocorrencia not null default 'prevista',
  professor_id  uuid references auth.users (id) on delete set null,
  motivo        text,
  criado_em     timestamptz not null default now(),
  unique (aula_id, data)
);

-- ---------------------------------------------------------------------------
-- Reservas, fila de espera e presença
-- ---------------------------------------------------------------------------
create table if not exists public.reservas (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  aula_id       uuid not null references public.aulas (id) on delete cascade,
  aluno_id      uuid not null references public.alunos (id) on delete cascade,
  data          date not null,
  status        public.status_reserva not null default 'reservada',
  posicao_fila  integer,
  reservado_em  timestamptz not null default now(),
  marcado_em    timestamptz,
  marcado_por   uuid references auth.users (id) on delete set null,
  observacao    text,
  unique (aula_id, aluno_id, data)
);
create index if not exists reservas_dia_idx on public.reservas (academia_id, data);
create index if not exists reservas_aluno_idx on public.reservas (aluno_id, data desc);

-- Matrícula fixa na turma (natação, grupos especiais: o aluno tem a vaga toda semana)
create table if not exists public.matriculas_turma (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  aula_id       uuid not null references public.aulas (id) on delete cascade,
  aluno_id      uuid not null references public.alunos (id) on delete cascade,
  nivel         text,
  desde         date not null default current_date,
  ate           date,
  ativa         boolean not null default true,
  observacao    text,
  unique (aula_id, aluno_id)
);
create index if not exists matriculas_turma_idx on public.matriculas_turma (academia_id, aula_id) where ativa;

-- ---------------------------------------------------------------------------
-- Piscina: qualidade da água
-- ---------------------------------------------------------------------------
create table if not exists public.registros_agua (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  sala_id       uuid references public.salas (id) on delete set null,
  medido_em     timestamptz not null default now(),
  ph            numeric(3,1) check (ph is null or ph between 0 and 14),
  cloro         numeric(4,2) check (cloro is null or cloro between 0 and 20),
  alcalinidade  integer check (alcalinidade is null or alcalinidade between 0 and 500),
  temperatura   numeric(4,1) check (temperatura is null or temperatura between 0 and 50),
  transparencia text check (transparencia is null or transparencia in ('boa', 'regular', 'ruim')),
  dentro_do_padrao boolean,
  acao          text,
  medido_por    uuid default auth.uid() references auth.users (id) on delete set null
);
create index if not exists registros_agua_idx on public.registros_agua (academia_id, medido_em desc);

-- ---------------------------------------------------------------------------
-- Grupos especiais: aferição antes da aula
-- ---------------------------------------------------------------------------
create table if not exists public.afericoes (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  aluno_id      uuid not null references public.alunos (id) on delete cascade,
  aula_id       uuid references public.aulas (id) on delete set null,
  data          date not null default current_date,
  pa_sistolica  integer check (pa_sistolica is null or pa_sistolica between 50 and 300),
  pa_diastolica integer check (pa_diastolica is null or pa_diastolica between 30 and 200),
  fc            integer check (fc is null or fc between 30 and 220),
  glicemia      integer check (glicemia is null or glicemia between 20 and 700),
  liberado      boolean not null default true,
  observacao    text,
  aferido_por   uuid default auth.uid() references auth.users (id) on delete set null,
  criado_em     timestamptz not null default now()
);
create index if not exists afericoes_idx on public.afericoes (academia_id, data desc);

-- ---------------------------------------------------------------------------
-- Espaço kids
-- ---------------------------------------------------------------------------
create table if not exists public.criancas (
  id              uuid primary key default gen_random_uuid(),
  academia_id     uuid not null references public.academias (id) on delete cascade,
  responsavel_id  uuid not null references public.alunos (id) on delete cascade,
  nome            text not null check (length(btrim(nome)) >= 2),
  data_nascimento date,
  alergias        text,
  cuidados        text,
  ativa           boolean not null default true,
  criado_em       timestamptz not null default now()
);
create index if not exists criancas_idx on public.criancas (academia_id) where ativa;

-- Quem mais pode retirar a criança
create table if not exists public.autorizados (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  crianca_id  uuid not null references public.criancas (id) on delete cascade,
  nome        text not null check (length(btrim(nome)) >= 2),
  parentesco  text,
  documento   text,
  telefone    text
);
create index if not exists autorizados_idx on public.autorizados (crianca_id);

create table if not exists public.estadas_kids (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  crianca_id    uuid not null references public.criancas (id) on delete cascade,
  entrada       timestamptz not null default now(),
  saida         timestamptz,
  deixada_por   text,
  retirada_por  text,
  autorizado_id uuid references public.autorizados (id) on delete set null,
  recebido_por  uuid default auth.uid() references auth.users (id) on delete set null,
  entregue_por  uuid references auth.users (id) on delete set null,
  observacao    text,
  check (saida is null or saida >= entrada)
);
create index if not exists estadas_kids_abertas_idx on public.estadas_kids (academia_id) where saida is null;

-- ---------------------------------------------------------------------------
-- Personais que usam a academia
-- ---------------------------------------------------------------------------
create table if not exists public.personais (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  nome          text not null check (length(btrim(nome)) >= 2),
  cref          text,
  telefone      text,
  email         text,
  usuario_id    uuid references auth.users (id) on delete set null,
  mensalidade   numeric(10,2) not null default 0 check (mensalidade >= 0),
  dia_vencimento smallint check (dia_vencimento is null or dia_vencimento between 1 and 28),
  desde         date not null default current_date,
  ativo         boolean not null default true,
  observacao    text,
  criado_em     timestamptz not null default now()
);
create index if not exists personais_idx on public.personais (academia_id) where ativo;

-- Aluno atendido por personal dentro da academia
create table if not exists public.atendimentos_personal (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  personal_id   uuid not null references public.personais (id) on delete cascade,
  aluno_id      uuid references public.alunos (id) on delete set null,
  aluno_nome    text,
  data          date not null default current_date,
  hora          time,
  observacao    text,
  criado_em     timestamptz not null default now(),
  check (aluno_id is not null or length(btrim(coalesce(aluno_nome, ''))) >= 2)
);
create index if not exists atendimentos_personal_idx on public.atendimentos_personal (academia_id, data desc);

-- ---------------------------------------------------------------------------
-- Grade e vagas
-- ---------------------------------------------------------------------------
-- Quantas vagas ocupadas numa aula em um dia (reservadas + quem já veio)
create or replace function public.ocupadas(p_aula uuid, p_data date)
returns integer language sql stable security definer set search_path = public as $$
  select count(*)::integer from public.reservas r
   where r.aula_id = p_aula and r.data = p_data and r.status in ('reservada', 'presente')
$$;

-- A grade do período, aula por aula e dia por dia
create or replace function public.grade(p_academia uuid, p_de date, p_ate date)
returns table (
  aula_id uuid, data date, nome text, area public.area_academia, sala text,
  professor_id uuid, professor text, hora time, duracao_min integer, modo public.modo_aula,
  capacidade integer, ocupadas integer, fila integer, vagas integer,
  status public.status_ocorrencia, motivo text, nivel text, exige_liberacao boolean, exige_afericao boolean
) language sql stable security definer set search_path = public as $$
  with dias as (select d::date as data from generate_series(p_de, p_ate, interval '1 day') d)
  select a.id, dias.data, a.nome, a.area, s.nome,
         coalesce(o.professor_id, a.professor_id),
         pf.nome,
         a.hora, a.duracao_min, a.modo, a.capacidade,
         public.ocupadas(a.id, dias.data),
         (select count(*)::integer from public.reservas r
           where r.aula_id = a.id and r.data = dias.data and r.status = 'fila'),
         greatest(a.capacidade - public.ocupadas(a.id, dias.data), 0),
         coalesce(o.status, 'prevista'::public.status_ocorrencia),
         o.motivo, a.nivel, a.exige_liberacao, a.exige_afericao
    from public.aulas a
    cross join dias
    left join public.salas s on s.id = a.sala_id
    left join public.ocorrencias o on o.aula_id = a.id and o.data = dias.data
    left join public.perfis pf on pf.id = coalesce(o.professor_id, a.professor_id)
   where a.academia_id = p_academia
     and public.eh_membro(p_academia)
     and a.ativa
     and extract(dow from dias.data)::smallint = a.dia_semana
     and dias.data >= a.inicio
     and (a.fim is null or dias.data <= a.fim)
   order by dias.data, a.hora, a.nome
$$;

-- ---------------------------------------------------------------------------
-- Reservar, cancelar, fila de espera
-- ---------------------------------------------------------------------------
create or replace function public.reservar(p_aula uuid, p_aluno uuid, p_data date)
returns public.reservas language plpgsql security definer set search_path = public as $$
declare
  v_aula public.aulas;
  v_al   public.alunos;
  v_ocor public.status_ocorrencia;
  v_quando timestamptz;
  v_r    public.reservas;
  v_fila integer;
begin
  select * into v_aula from public.aulas where id = p_aula;
  if v_aula.id is null then
    raise exception 'Aula não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_aula(v_aula.academia_id);
  perform public.exigir_area(v_aula.academia_id, v_aula.area);

  select * into v_al from public.alunos where id = p_aluno and academia_id = v_aula.academia_id;
  if v_al.id is null then
    raise exception 'Aluno não encontrado nesta academia.' using errcode = 'P0002';
  end if;
  if not v_aula.ativa then
    raise exception 'Esta aula está desativada.' using errcode = '22023';
  end if;
  if extract(dow from p_data)::smallint <> v_aula.dia_semana then
    raise exception 'A aula % não acontece nesse dia da semana.', v_aula.nome using errcode = '22023';
  end if;
  if p_data < v_aula.inicio or (v_aula.fim is not null and p_data > v_aula.fim) then
    raise exception 'A aula % não está na grade nessa data.', v_aula.nome using errcode = '22023';
  end if;

  select status into v_ocor from public.ocorrencias where aula_id = p_aula and data = p_data;
  if v_ocor = 'cancelada' then
    raise exception 'Esta aula foi cancelada nesse dia.' using errcode = '22023';
  end if;

  -- janela de reserva
  v_quando := (p_data + v_aula.hora) at time zone 'America/Sao_Paulo';
  if now() < v_quando - make_interval(hours => v_aula.abre_horas) then
    raise exception 'A reserva para essa aula ainda não abriu.' using errcode = '22023';
  end if;
  if now() > v_quando - make_interval(mins => v_aula.fecha_min) then
    raise exception 'A reserva para essa aula já fechou.' using errcode = '22023';
  end if;

  -- o aluno precisa de matrícula ativa que cubra a área da aula
  if not exists (
    select 1 from public.matriculas m
     where m.aluno_id = p_aluno and m.status = 'ativa'
       and current_date between m.data_inicio and m.data_fim
       and (v_aula.area = any (m.areas) or v_aula.area = 'outros')
  ) then
    raise exception 'O plano do aluno não inclui %.', public.nome_area(v_aula.area) using errcode = '42501';
  end if;

  if v_aula.exige_liberacao
     and (v_al.liberacao_medica_ate is null or v_al.liberacao_medica_ate < p_data) then
    raise exception 'Esta aula exige liberação médica em dia.' using errcode = '42501';
  end if;

  -- já tem reserva nesse dia?
  select * into v_r from public.reservas where aula_id = p_aula and aluno_id = p_aluno and data = p_data;
  if v_r.id is not null and v_r.status <> 'cancelada' then
    raise exception 'O aluno já tem lugar nessa aula.' using errcode = '23505';
  end if;

  if public.ocupadas(p_aula, p_data) >= v_aula.capacidade then
    select coalesce(max(posicao_fila), 0) + 1 into v_fila
      from public.reservas where aula_id = p_aula and data = p_data and status = 'fila';
  else
    v_fila := null;
  end if;

  if v_r.id is not null then
    update public.reservas
       set status = case when v_fila is null then 'reservada' else 'fila' end::public.status_reserva,
           posicao_fila = v_fila, reservado_em = now(), marcado_em = null, marcado_por = null
     where id = v_r.id returning * into v_r;
  else
    insert into public.reservas (academia_id, aula_id, aluno_id, data, status, posicao_fila)
    values (v_aula.academia_id, p_aula, p_aluno, p_data,
            case when v_fila is null then 'reservada' else 'fila' end::public.status_reserva, v_fila)
    returning * into v_r;
  end if;
  return v_r;
end $$;

create or replace function public.cancelar_reserva(p_reserva uuid)
returns public.reservas language plpgsql security definer set search_path = public as $$
declare
  v_r public.reservas;
  v_proximo public.reservas;
  v_era public.status_reserva;
begin
  select * into v_r from public.reservas where id = p_reserva;
  if v_r.id is null then
    raise exception 'Reserva não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_aula(v_r.academia_id);
  if v_r.status in ('presente', 'falta') then
    raise exception 'Essa aula já foi dada; a presença não se desfaz por aqui.' using errcode = '22023';
  end if;
  if v_r.status = 'cancelada' then
    return v_r;
  end if;

  v_era := v_r.status;
  update public.reservas set status = 'cancelada', posicao_fila = null
   where id = p_reserva returning * into v_r;

  -- quem estava na fila sobe para a vaga que abriu
  if v_era = 'reservada' then
    select * into v_proximo from public.reservas
     where aula_id = v_r.aula_id and data = v_r.data and status = 'fila'
     order by posicao_fila, reservado_em limit 1;
    if v_proximo.id is not null then
      update public.reservas set status = 'reservada', posicao_fila = null where id = v_proximo.id;
      update public.reservas set posicao_fila = posicao_fila - 1
       where aula_id = v_r.aula_id and data = v_r.data and status = 'fila';
    end if;
  end if;
  return v_r;
end $$;

-- ---------------------------------------------------------------------------
-- Presença
-- ---------------------------------------------------------------------------
create or replace function public.marcar_presenca(p_reserva uuid, p_presente boolean)
returns public.reservas language plpgsql security definer set search_path = public as $$
declare v_r public.reservas; v_aula public.aulas;
begin
  select * into v_r from public.reservas where id = p_reserva;
  if v_r.id is null then
    raise exception 'Reserva não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_aula(v_r.academia_id);
  select * into v_aula from public.aulas where id = v_r.aula_id;
  if v_r.data > current_date then
    raise exception 'Essa aula ainda não aconteceu.' using errcode = '22023';
  end if;
  if v_r.status = 'cancelada' then
    raise exception 'Essa reserva foi cancelada.' using errcode = '22023';
  end if;
  if p_presente and v_aula.exige_afericao
     and not exists (select 1 from public.afericoes af
                      where af.aluno_id = v_r.aluno_id and af.data = v_r.data and af.liberado) then
    raise exception 'Esta aula exige aferição antes: registre a pressão do aluno hoje.' using errcode = '42501';
  end if;
  update public.reservas
     set status = case when p_presente then 'presente' else 'falta' end::public.status_reserva,
         posicao_fila = null, marcado_em = now(), marcado_por = auth.uid()
   where id = p_reserva returning * into v_r;
  -- a aula do dia fica registrada como realizada
  insert into public.ocorrencias (academia_id, aula_id, data, status)
  values (v_r.academia_id, v_r.aula_id, v_r.data, 'realizada')
  on conflict (aula_id, data) do update
    set status = case when public.ocorrencias.status = 'cancelada' then public.ocorrencias.status else 'realizada' end;
  return v_r;
end $$;

-- Aluno que apareceu sem reservar: entra direto como presente se houver vaga
create or replace function public.presenca_avulsa(p_aula uuid, p_aluno uuid, p_data date default current_date)
returns public.reservas language plpgsql security definer set search_path = public as $$
declare v_aula public.aulas; v_r public.reservas; v_al public.alunos;
begin
  select * into v_aula from public.aulas where id = p_aula;
  if v_aula.id is null then
    raise exception 'Aula não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_aula(v_aula.academia_id);
  perform public.exigir_area(v_aula.academia_id, v_aula.area);
  select * into v_al from public.alunos where id = p_aluno and academia_id = v_aula.academia_id;
  if v_al.id is null then
    raise exception 'Aluno não encontrado nesta academia.' using errcode = 'P0002';
  end if;
  if p_data > current_date then
    raise exception 'Essa aula ainda não aconteceu.' using errcode = '22023';
  end if;
  -- as mesmas travas da reserva: a presença não pode furar a regra de segurança
  if v_aula.exige_liberacao
     and (v_al.liberacao_medica_ate is null or v_al.liberacao_medica_ate < p_data) then
    raise exception 'Esta aula exige liberação médica em dia.' using errcode = '42501';
  end if;
  if v_aula.exige_afericao
     and not exists (select 1 from public.afericoes af
                      where af.aluno_id = p_aluno and af.data = p_data and af.liberado) then
    raise exception 'Esta aula exige aferição antes: registre a pressão do aluno.' using errcode = '42501';
  end if;
  if public.ocupadas(p_aula, p_data) >= v_aula.capacidade then
    raise exception 'A aula está lotada (% lugares).', v_aula.capacidade using errcode = '22023';
  end if;
  insert into public.reservas (academia_id, aula_id, aluno_id, data, status, marcado_em, marcado_por)
  values (v_aula.academia_id, p_aula, p_aluno, p_data, 'presente', now(), auth.uid())
  on conflict (aula_id, aluno_id, data) do update
    set status = 'presente', posicao_fila = null, marcado_em = now(), marcado_por = auth.uid()
  returning * into v_r;
  insert into public.ocorrencias (academia_id, aula_id, data, status)
  values (v_aula.academia_id, p_aula, p_data, 'realizada')
  on conflict (aula_id, data) do update
    set status = case when public.ocorrencias.status = 'cancelada' then public.ocorrencias.status else 'realizada' end;
  return v_r;
end $$;

-- ---------------------------------------------------------------------------
-- Cancelar o dia, trocar o professor
-- ---------------------------------------------------------------------------
create or replace function public.cancelar_aula_do_dia(p_aula uuid, p_data date, p_motivo text)
returns public.ocorrencias language plpgsql security definer set search_path = public as $$
declare v_aula public.aulas; v_o public.ocorrencias;
begin
  select * into v_aula from public.aulas where id = p_aula;
  if v_aula.id is null then
    raise exception 'Aula não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_aula(v_aula.academia_id);
  if length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Diga o motivo do cancelamento — o aluno vai ver.' using errcode = '22023';
  end if;
  insert into public.ocorrencias (academia_id, aula_id, data, status, motivo)
  values (v_aula.academia_id, p_aula, p_data, 'cancelada', btrim(p_motivo))
  on conflict (aula_id, data) do update
    set status = 'cancelada', motivo = btrim(p_motivo)
  returning * into v_o;
  update public.reservas set status = 'cancelada', posicao_fila = null
   where aula_id = p_aula and data = p_data and status in ('reservada', 'fila');
  return v_o;
end $$;

create or replace function public.substituir_professor(p_aula uuid, p_data date, p_professor uuid)
returns public.ocorrencias language plpgsql security definer set search_path = public as $$
declare v_aula public.aulas; v_o public.ocorrencias;
begin
  select * into v_aula from public.aulas where id = p_aula;
  if v_aula.id is null then
    raise exception 'Aula não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_aula.academia_id);
  if p_professor is not null and not exists (
       select 1 from public.membros m
        where m.academia_id = v_aula.academia_id and m.usuario_id = p_professor
          and m.ativo and m.papel in ('dono', 'coordenador', 'professor')) then
    raise exception 'O substituto precisa ser professor desta academia.' using errcode = '42501';
  end if;
  insert into public.ocorrencias (academia_id, aula_id, data, status, professor_id)
  values (v_aula.academia_id, p_aula, p_data, 'prevista', p_professor)
  on conflict (aula_id, data) do update set professor_id = p_professor
  returning * into v_o;
  return v_o;
end $$;

-- ---------------------------------------------------------------------------
-- Turma fixa (natação, grupos especiais)
-- ---------------------------------------------------------------------------
create or replace function public.matricular_turma(p_aula uuid, p_aluno uuid, p_nivel text default null)
returns public.matriculas_turma language plpgsql security definer set search_path = public as $$
declare v_aula public.aulas; v_m public.matriculas_turma; v_cheia integer;
begin
  select * into v_aula from public.aulas where id = p_aula;
  if v_aula.id is null then
    raise exception 'Aula não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_aula(v_aula.academia_id);
  perform public.exigir_area(v_aula.academia_id, v_aula.area);
  if v_aula.modo <> 'turma_fixa' then
    raise exception 'A aula % trabalha com reserva, não com turma fixa.', v_aula.nome using errcode = '22023';
  end if;
  if not exists (select 1 from public.alunos where id = p_aluno and academia_id = v_aula.academia_id) then
    raise exception 'Aluno não encontrado nesta academia.' using errcode = 'P0002';
  end if;
  select count(*) into v_cheia from public.matriculas_turma
   where aula_id = p_aula and ativa;
  if v_cheia >= v_aula.capacidade then
    raise exception 'A turma está completa (% lugares).', v_aula.capacidade using errcode = '22023';
  end if;
  insert into public.matriculas_turma (academia_id, aula_id, aluno_id, nivel)
  values (v_aula.academia_id, p_aula, p_aluno, nullif(btrim(coalesce(p_nivel, '')), ''))
  on conflict (aula_id, aluno_id) do update
    set ativa = true, ate = null, nivel = coalesce(excluded.nivel, public.matriculas_turma.nivel)
  returning * into v_m;
  return v_m;
end $$;

create or replace function public.remover_da_turma(p_matricula uuid)
returns public.matriculas_turma language plpgsql security definer set search_path = public as $$
declare v_m public.matriculas_turma;
begin
  select * into v_m from public.matriculas_turma where id = p_matricula;
  if v_m.id is null then
    raise exception 'Matrícula de turma não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_aula(v_m.academia_id);
  update public.matriculas_turma set ativa = false, ate = current_date
   where id = p_matricula returning * into v_m;
  return v_m;
end $$;

-- ---------------------------------------------------------------------------
-- Piscina: qualidade da água
-- ---------------------------------------------------------------------------
create or replace function public.registrar_agua(
  p_academia uuid, p_sala uuid, p_ph numeric, p_cloro numeric,
  p_alcalinidade integer default null, p_temperatura numeric default null,
  p_transparencia text default null, p_acao text default null
) returns public.registros_agua language plpgsql security definer set search_path = public as $$
declare v_r public.registros_agua; v_ok boolean;
begin
  perform public.exigir_aula(p_academia);
  perform public.exigir_area(p_academia, 'aquatica');
  -- padrão aceito no Brasil para piscina: pH 7,2 a 7,8 e cloro livre 1 a 3 mg/L
  v_ok := coalesce(p_ph between 7.2 and 7.8, false) and coalesce(p_cloro between 1 and 3, false)
          and coalesce(p_transparencia is null or p_transparencia = 'boa', true);
  insert into public.registros_agua
    (academia_id, sala_id, ph, cloro, alcalinidade, temperatura, transparencia, dentro_do_padrao, acao)
  values (p_academia, p_sala, p_ph, p_cloro, p_alcalinidade, p_temperatura,
          nullif(btrim(coalesce(p_transparencia, '')), ''), v_ok, nullif(btrim(coalesce(p_acao, '')), ''))
  returning * into v_r;
  return v_r;
end $$;

-- ---------------------------------------------------------------------------
-- Grupos especiais: aferição antes da aula
-- ---------------------------------------------------------------------------
create or replace function public.aferir(
  p_aluno uuid, p_aula uuid default null, p_sistolica integer default null,
  p_diastolica integer default null, p_fc integer default null,
  p_glicemia integer default null, p_observacao text default null
) returns public.afericoes language plpgsql security definer set search_path = public as $$
declare v_al public.alunos; v_a public.afericoes; v_lib boolean;
begin
  select * into v_al from public.alunos where id = p_aluno;
  if v_al.id is null then
    raise exception 'Aluno não encontrado.' using errcode = 'P0002';
  end if;
  perform public.exigir_tecnico(v_al.academia_id);
  -- pressão muito alta ou muito baixa: não libera a aula
  v_lib := not (coalesce(p_sistolica, 0) >= 160 or coalesce(p_diastolica, 0) >= 100
                or (p_sistolica is not null and p_sistolica <= 90)
                or coalesce(p_fc, 0) >= 120);
  insert into public.afericoes
    (academia_id, aluno_id, aula_id, pa_sistolica, pa_diastolica, fc, glicemia, liberado, observacao)
  values (v_al.academia_id, p_aluno, p_aula, p_sistolica, p_diastolica, p_fc, p_glicemia, v_lib,
          nullif(btrim(coalesce(p_observacao, '')), ''))
  returning * into v_a;
  return v_a;
end $$;

-- ---------------------------------------------------------------------------
-- Espaço kids: entrada e saída com responsável autorizado
-- ---------------------------------------------------------------------------
create or replace function public.checkin_kids(p_crianca uuid, p_deixada_por text default null)
returns public.estadas_kids language plpgsql security definer set search_path = public as $$
declare v_c public.criancas; v_e public.estadas_kids;
begin
  select * into v_c from public.criancas where id = p_crianca;
  if v_c.id is null then
    raise exception 'Criança não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_atendimento(v_c.academia_id);
  perform public.exigir_area(v_c.academia_id, 'espaco_kids');
  if not v_c.ativa then
    raise exception 'Esse cadastro de criança está inativo.' using errcode = '22023';
  end if;
  if exists (select 1 from public.estadas_kids where crianca_id = p_crianca and saida is null) then
    raise exception 'Essa criança já está no espaço kids.' using errcode = '23505';
  end if;
  insert into public.estadas_kids (academia_id, crianca_id, deixada_por)
  values (v_c.academia_id, p_crianca, nullif(btrim(coalesce(p_deixada_por, '')), ''))
  returning * into v_e;
  return v_e;
end $$;

create or replace function public.checkout_kids(
  p_estada uuid, p_retirada_por text default null, p_autorizado uuid default null
) returns public.estadas_kids language plpgsql security definer set search_path = public as $$
declare v_e public.estadas_kids; v_nome text;
begin
  select * into v_e from public.estadas_kids where id = p_estada;
  if v_e.id is null then
    raise exception 'Entrada não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_atendimento(v_e.academia_id);
  if v_e.saida is not null then
    raise exception 'Essa criança já saiu.' using errcode = '22023';
  end if;
  if p_autorizado is not null then
    select nome into v_nome from public.autorizados
     where id = p_autorizado and crianca_id = v_e.crianca_id;
    if v_nome is null then
      raise exception 'Essa pessoa não está autorizada a retirar esta criança.' using errcode = '42501';
    end if;
  else
    v_nome := nullif(btrim(coalesce(p_retirada_por, '')), '');
    if v_nome is null then
      raise exception 'Diga quem está levando a criança.' using errcode = '22023';
    end if;
  end if;
  update public.estadas_kids
     set saida = now(), retirada_por = v_nome, autorizado_id = p_autorizado, entregue_por = auth.uid()
   where id = p_estada returning * into v_e;
  return v_e;
end $$;

-- ---------------------------------------------------------------------------
-- Personais: mensalidade do espaço
-- ---------------------------------------------------------------------------
create or replace function public.receber_personal(
  p_personal uuid, p_valor numeric, p_forma public.forma_pagamento,
  p_competencia text default null
) returns public.lancamentos language plpgsql security definer set search_path = public as $$
declare v_p public.personais; v_l public.lancamentos;
begin
  select * into v_p from public.personais where id = p_personal;
  if v_p.id is null then
    raise exception 'Personal não encontrado.' using errcode = 'P0002';
  end if;
  perform public.exigir_atendimento(v_p.academia_id);
  perform public.exigir_area(v_p.academia_id, 'personal');
  if p_valor is null or p_valor <= 0 then
    raise exception 'Informe o valor recebido.' using errcode = '22023';
  end if;
  insert into public.lancamentos (academia_id, tipo, valor, forma, centro_custo, categoria, descricao)
  values (v_p.academia_id, 'entrada', p_valor, p_forma, 'personal', 'Personal',
          v_p.nome || coalesce(' · ' || nullif(btrim(coalesce(p_competencia, '')), ''), ''))
  returning * into v_l;
  return v_l;
end $$;

-- ---------------------------------------------------------------------------
-- Visões
-- ---------------------------------------------------------------------------
create or replace view public.v_reservas as
select r.*, a.nome as aula, a.hora, a.area, a.capacidade, al.nome as aluno, al.telefone,
       s.nome as sala, pf.nome as professor
  from public.reservas r
  join public.aulas a on a.id = r.aula_id
  join public.alunos al on al.id = r.aluno_id
  left join public.salas s on s.id = a.sala_id
  left join public.perfis pf on pf.id = a.professor_id;

create or replace view public.v_turmas as
select mt.*, a.nome as aula, a.hora, a.dia_semana, a.area, a.capacidade,
       al.nome as aluno, al.telefone, al.data_nascimento
  from public.matriculas_turma mt
  join public.aulas a on a.id = mt.aula_id
  join public.alunos al on al.id = mt.aluno_id;

create or replace view public.v_kids as
select e.*, c.nome as crianca, c.alergias, c.cuidados, c.data_nascimento,
       al.nome as responsavel, al.telefone as responsavel_telefone
  from public.estadas_kids e
  join public.criancas c on c.id = e.crianca_id
  join public.alunos al on al.id = c.responsavel_id;

-- ---------------------------------------------------------------------------
-- Ocupação: quanto cada aula enche e o que fazer
-- ---------------------------------------------------------------------------
create or replace function public.relatorio_aulas(p_academia uuid, p_de date, p_ate date)
returns table (
  aula_id uuid, aula text, area public.area_academia, dia_semana smallint, hora time,
  professor text, capacidade integer, encontros integer, cancelados integer,
  presencas integer, faltas integer, fila integer, ocupacao numeric, decisao text
) language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_gestao(p_academia);
  return query
  with base as (
    select a.id, a.nome, a.area, a.dia_semana, a.hora, a.capacidade,
           pf.nome as professor,
           (select count(*) from public.ocorrencias o
             where o.aula_id = a.id and o.data between p_de and p_ate and o.status = 'realizada')::integer as feitos,
           (select count(*) from public.ocorrencias o
             where o.aula_id = a.id and o.data between p_de and p_ate and o.status = 'cancelada')::integer as cancel,
           (select count(*) from public.reservas r
             where r.aula_id = a.id and r.data between p_de and p_ate and r.status = 'presente')::integer as pres,
           (select count(*) from public.reservas r
             where r.aula_id = a.id and r.data between p_de and p_ate and r.status = 'falta')::integer as falt,
           (select count(*) from public.reservas r
             where r.aula_id = a.id and r.data between p_de and p_ate and r.status = 'fila')::integer as espera
      from public.aulas a
      left join public.perfis pf on pf.id = a.professor_id
     where a.academia_id = p_academia and a.ativa
  )
  select b.id, b.nome, b.area, b.dia_semana, b.hora, b.professor, b.capacidade,
         b.feitos, b.cancel, b.pres, b.falt, b.espera,
         case when b.feitos = 0 then 0
              else round(b.pres::numeric * 100 / (b.feitos * b.capacidade), 1) end,
         case
           when b.feitos = 0 then 'Sem aula dada no período — confira a grade'
           when b.espera > 0 then 'Lotada com fila — abra outro horário'
           when round(b.pres::numeric * 100 / (b.feitos * b.capacidade), 1) >= 80 then 'Cheia — mantenha e pense em duplicar'
           when round(b.pres::numeric * 100 / (b.feitos * b.capacidade), 1) >= 50 then 'Boa — mantenha'
           when round(b.pres::numeric * 100 / (b.feitos * b.capacidade), 1) >= 25 then 'Fraca — divulgue ou mude o horário'
           else 'Vazia — mude o horário, troque o professor ou tire da grade'
         end
    from base b
   order by case when b.feitos = 0 then 0 else b.pres::numeric / (b.feitos * b.capacidade) end desc, b.nome;
end $$;

-- Painel do dia para a recepção e o professor
create or replace function public.aulas_de_hoje(p_academia uuid, p_data date default current_date)
returns table (
  aula_id uuid, nome text, hora time, sala text, professor text,
  capacidade integer, ocupadas integer, fila integer, status public.status_ocorrencia
) language sql stable security definer set search_path = public as $$
  select g.aula_id, g.nome, g.hora, g.sala, g.professor, g.capacidade, g.ocupadas, g.fila, g.status
    from public.grade(p_academia, p_data, p_data) g
   order by g.hora
$$;

-- ---------------------------------------------------------------------------
-- Segurança: cada academia só enxerga a sua
-- ---------------------------------------------------------------------------
alter table public.salas                 enable row level security;
alter table public.aulas                 enable row level security;
alter table public.ocorrencias           enable row level security;
alter table public.reservas              enable row level security;
alter table public.matriculas_turma      enable row level security;
alter table public.registros_agua        enable row level security;
alter table public.afericoes             enable row level security;
alter table public.criancas              enable row level security;
alter table public.autorizados           enable row level security;
alter table public.estadas_kids          enable row level security;
alter table public.personais             enable row level security;
alter table public.atendimentos_personal enable row level security;

-- Grade: a equipe inteira lê; só a gestão monta
drop policy if exists salas_leitura on public.salas;
create policy salas_leitura on public.salas for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists salas_escrita on public.salas;
create policy salas_escrita on public.salas for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

drop policy if exists aulas_leitura on public.aulas;
create policy aulas_leitura on public.aulas for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists aulas_escrita on public.aulas;
create policy aulas_escrita on public.aulas for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

drop policy if exists ocorrencias_leitura on public.ocorrencias;
create policy ocorrencias_leitura on public.ocorrencias for select to authenticated using (public.eh_membro(academia_id));

-- Reservas e presença: recepção e equipe técnica trabalham
drop policy if exists reservas_leitura on public.reservas;
create policy reservas_leitura on public.reservas for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists turmas_leitura on public.matriculas_turma;
create policy turmas_leitura on public.matriculas_turma for select to authenticated using (public.eh_membro(academia_id));

-- Piscina: a equipe lê o histórico da água
drop policy if exists agua_leitura on public.registros_agua;
create policy agua_leitura on public.registros_agua for select to authenticated using (public.eh_membro(academia_id));

-- Aferição é dado de saúde: fica com a equipe técnica
drop policy if exists afericoes_leitura on public.afericoes;
create policy afericoes_leitura on public.afericoes for select to authenticated using (public.eh_tecnico(academia_id));

-- Espaço kids: alergias e cuidados ficam com quem atende
drop policy if exists criancas_leitura on public.criancas;
create policy criancas_leitura on public.criancas for select to authenticated using (public.pode_atender(academia_id));
drop policy if exists criancas_escrita on public.criancas;
create policy criancas_escrita on public.criancas for all to authenticated
  using (public.pode_atender(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_atender(academia_id) and public.tem_area(academia_id, 'espaco_kids'));

drop policy if exists autorizados_leitura on public.autorizados;
create policy autorizados_leitura on public.autorizados for select to authenticated using (public.pode_atender(academia_id));
drop policy if exists autorizados_escrita on public.autorizados;
create policy autorizados_escrita on public.autorizados for all to authenticated
  using (public.pode_atender(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_atender(academia_id) and public.tem_area(academia_id, 'espaco_kids'));

drop policy if exists kids_leitura on public.estadas_kids;
create policy kids_leitura on public.estadas_kids for select to authenticated using (public.pode_atender(academia_id));

-- Personais
drop policy if exists personais_leitura on public.personais;
create policy personais_leitura on public.personais for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists personais_escrita on public.personais;
create policy personais_escrita on public.personais for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id) and public.tem_area(academia_id, 'personal'));

drop policy if exists atendimentos_personal_leitura on public.atendimentos_personal;
create policy atendimentos_personal_leitura on public.atendimentos_personal for select to authenticated
  using (public.eh_membro(academia_id));
drop policy if exists atendimentos_personal_escrita on public.atendimentos_personal;
create policy atendimentos_personal_escrita on public.atendimentos_personal for all to authenticated
  using (public.pode_atender(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_atender(academia_id) and public.tem_area(academia_id, 'personal'));

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
grant select, insert, update, delete on
  public.salas, public.aulas, public.criancas, public.autorizados, public.personais,
  public.atendimentos_personal to authenticated;
grant select on
  public.ocorrencias, public.reservas, public.matriculas_turma, public.registros_agua,
  public.afericoes, public.estadas_kids to authenticated;
grant select on public.v_reservas, public.v_turmas, public.v_kids to authenticated;
grant all on
  public.salas, public.aulas, public.ocorrencias, public.reservas, public.matriculas_turma,
  public.registros_agua, public.afericoes, public.criancas, public.autorizados,
  public.estadas_kids, public.personais, public.atendimentos_personal to service_role;
grant execute on function
  public.tem_area(uuid, public.area_academia),
  public.pode_aula(uuid),
  public.definir_areas(uuid, public.area_academia[]),
  public.ocupadas(uuid, date),
  public.grade(uuid, date, date),
  public.aulas_de_hoje(uuid, date),
  public.reservar(uuid, uuid, date),
  public.cancelar_reserva(uuid),
  public.marcar_presenca(uuid, boolean),
  public.presenca_avulsa(uuid, uuid, date),
  public.cancelar_aula_do_dia(uuid, date, text),
  public.substituir_professor(uuid, date, uuid),
  public.matricular_turma(uuid, uuid, text),
  public.remover_da_turma(uuid),
  public.registrar_agua(uuid, uuid, numeric, numeric, integer, numeric, text, text),
  public.aferir(uuid, uuid, integer, integer, integer, integer, text),
  public.checkin_kids(uuid, text),
  public.checkout_kids(uuid, text, uuid),
  public.receber_personal(uuid, numeric, public.forma_pagamento, text),
  public.relatorio_aulas(uuid, date, date)
to authenticated;

revoke execute on function public.exigir_area(uuid, public.area_academia) from authenticated;
revoke execute on function public.exigir_aula(uuid) from public, anon;
