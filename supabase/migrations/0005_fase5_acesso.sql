-- =============================================================================
-- Gymbra — Fase 5: Controle de acesso e frequência
-- Ponte de Acesso para as catracas que a academia já tem, credenciais do aluno
-- (QR Code, cartão, biometria, facial), regras de liberação, registro de
-- passagens, liberação manual e frequência.
-- Rode depois de 0001 a 0004.
-- =============================================================================

do $$ begin
  create type public.fabricante_catraca as enum ('control_id', 'henry', 'topdata', 'intelbras', 'hikvision', 'zkteco', 'outro');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.sentido_acesso as enum ('entrada', 'saida');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.origem_acesso as enum ('catraca', 'qrcode', 'recepcao', 'app');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.tipo_credencial as enum ('qrcode', 'cartao', 'biometria', 'facial', 'pin');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.motivo_acesso as enum (
    'liberado', 'liberacao_manual', 'sem_matricula', 'matricula_trancada', 'matricula_vencida',
    'inadimplente', 'limite_semanal', 'liberacao_medica', 'credencial_invalida', 'aluno_inativo');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Regras de cada academia e liberação médica do aluno
-- ---------------------------------------------------------------------------
alter table public.academias
  add column if not exists bloqueio_dias_atraso int not null default 5 check (bloqueio_dias_atraso between 0 and 180),
  add column if not exists bloquear_sem_matricula boolean not null default true,
  add column if not exists cobrar_limite_semanal boolean not null default true,
  add column if not exists exigir_liberacao_medica boolean not null default false;

alter table public.alunos
  add column if not exists liberacao_medica_ate date,
  add column if not exists acesso_bloqueado boolean not null default false,
  add column if not exists motivo_bloqueio text;

-- ---------------------------------------------------------------------------
-- Ponte de Acesso (programa instalado no computador da recepção)
-- ---------------------------------------------------------------------------
create table if not exists public.pontes (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  unidade_id    uuid references public.unidades (id) on delete set null,
  nome          text not null check (length(btrim(nome)) >= 2),
  token_hash    text not null,
  versao        text,
  ultimo_contato timestamptz,
  ultima_sincronizacao timestamptz,
  ativa         boolean not null default true,
  criada_em     timestamptz not null default now(),
  criada_por    uuid default auth.uid() references auth.users (id)
);
create unique index if not exists pontes_token_idx on public.pontes (token_hash);

create table if not exists public.dispositivos (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  ponte_id      uuid references public.pontes (id) on delete set null,
  unidade_id    uuid references public.unidades (id) on delete set null,
  nome          text not null check (length(btrim(nome)) >= 2),
  fabricante    public.fabricante_catraca not null default 'control_id',
  modelo        text,
  endereco      text,                               -- IP na rede local da academia
  sentido       public.sentido_acesso,              -- vazio = entrada e saída
  ativo         boolean not null default true,
  ultimo_contato timestamptz,
  criado_em     timestamptz not null default now()
);
create index if not exists dispositivos_academia_idx on public.dispositivos (academia_id, ativo);

-- ---------------------------------------------------------------------------
-- Credenciais do aluno
-- ---------------------------------------------------------------------------
create table if not exists public.credenciais (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  aluno_id    uuid not null references public.alunos (id) on delete cascade,
  tipo        public.tipo_credencial not null,
  valor       text not null,
  ativa       boolean not null default true,
  criada_em   timestamptz not null default now()
);
create unique index if not exists credenciais_valor_idx on public.credenciais (academia_id, tipo, valor) where ativa;
create index if not exists credenciais_aluno_idx on public.credenciais (aluno_id) where ativa;

-- ---------------------------------------------------------------------------
-- Passagens
-- ---------------------------------------------------------------------------
create table if not exists public.acessos (
  id             uuid primary key default gen_random_uuid(),
  academia_id    uuid not null references public.academias (id) on delete cascade,
  unidade_id     uuid references public.unidades (id) on delete set null,
  aluno_id       uuid references public.alunos (id) on delete set null,
  dispositivo_id uuid references public.dispositivos (id) on delete set null,
  momento        timestamptz not null default now(),
  sentido        public.sentido_acesso not null default 'entrada',
  liberado       boolean not null,
  motivo         public.motivo_acesso not null,
  origem         public.origem_acesso not null default 'catraca',
  credencial     public.tipo_credencial,
  valor_lido     text,                                -- quando não achou o aluno
  observacao     text,
  autorizado_por uuid references auth.users (id),
  chave_externa  text,                                -- id da passagem na ponte, evita duplicar
  criado_em      timestamptz not null default now()
);
create index if not exists acessos_academia_idx on public.acessos (academia_id, momento desc);
create index if not exists acessos_aluno_idx on public.acessos (aluno_id, momento desc);
create unique index if not exists acessos_chave_idx on public.acessos (academia_id, chave_externa) where chave_externa is not null;

create or replace view public.v_acessos with (security_invoker = true) as
select a.*,
  coalesce(al.nome, 'Não identificado') as aluno_nome,
  al.telefone as aluno_telefone,
  d.nome as dispositivo_nome,
  u.nome as unidade_nome
from public.acessos a
left join public.alunos al on al.id = a.aluno_id
left join public.dispositivos d on d.id = a.dispositivo_id
left join public.unidades u on u.id = a.unidade_id;

-- ---------------------------------------------------------------------------
-- Regras de segurança
-- ---------------------------------------------------------------------------
alter table public.pontes       enable row level security;
alter table public.dispositivos enable row level security;
alter table public.credenciais  enable row level security;
alter table public.acessos      enable row level security;

drop policy if exists pontes_leitura on public.pontes;
create policy pontes_leitura on public.pontes for select to authenticated using (public.pode_gerir(academia_id));
drop policy if exists pontes_edicao on public.pontes;
create policy pontes_edicao on public.pontes for update to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

drop policy if exists dispositivos_leitura on public.dispositivos;
create policy dispositivos_leitura on public.dispositivos for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists dispositivos_insercao on public.dispositivos;
create policy dispositivos_insercao on public.dispositivos for insert to authenticated
  with check (public.pode_gerir(academia_id) and public.academia_ativa(academia_id));
drop policy if exists dispositivos_edicao on public.dispositivos;
create policy dispositivos_edicao on public.dispositivos for update to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));
drop policy if exists dispositivos_remocao on public.dispositivos;
create policy dispositivos_remocao on public.dispositivos for delete to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id));

drop policy if exists credenciais_leitura on public.credenciais;
create policy credenciais_leitura on public.credenciais for select to authenticated using (public.pode_atender(academia_id));
drop policy if exists acessos_leitura on public.acessos;
create policy acessos_leitura on public.acessos for select to authenticated using (public.eh_membro(academia_id));
-- gravação de credenciais e passagens: só pelas funções

-- ---------------------------------------------------------------------------
-- Quem pode entrar
-- ---------------------------------------------------------------------------
-- A regra em si. Só o servidor e as funções abaixo chamam esta; a versão pública
-- (avaliar_acesso) confere antes se quem perguntou é da academia do aluno.
create or replace function public.avaliar_acesso_interna(p_aluno uuid)
returns table (liberado boolean, motivo public.motivo_acesso, mensagem text)
language plpgsql stable security definer set search_path = public as $$
declare
  v_al   public.alunos%rowtype;
  v_ac   public.academias%rowtype;
  v_m    public.matriculas%rowtype;
  v_dias int;
  v_valor numeric;
  v_vezes int;
  v_usos int;
begin
  select * into v_al from public.alunos where id = p_aluno;
  if not found then
    return query select false, 'credencial_invalida'::public.motivo_acesso, 'Aluno não encontrado.'; return;
  end if;
  select * into v_ac from public.academias where id = v_al.academia_id;

  if v_al.acesso_bloqueado then
    return query select false, 'aluno_inativo'::public.motivo_acesso,
      coalesce(v_al.motivo_bloqueio, 'Acesso bloqueado pela academia. Procure a recepção.'); return;
  end if;

  select * into v_m from public.matriculas
  where aluno_id = p_aluno and status <> 'cancelada'
  order by (status = 'ativa' and data_fim >= current_date) desc, data_fim desc limit 1;

  if not found then
    if v_ac.bloquear_sem_matricula then
      return query select false, 'sem_matricula'::public.motivo_acesso, 'Sem matrícula ativa. Passe na recepção.'; return;
    end if;
  elsif v_m.status = 'trancada' then
    return query select false, 'matricula_trancada'::public.motivo_acesso, 'Matrícula trancada. Procure a recepção.'; return;
  elsif v_m.data_fim < current_date then
    return query select false, 'matricula_vencida'::public.motivo_acesso,
      'Plano vencido em ' || to_char(v_m.data_fim, 'DD/MM') || '. Renove na recepção.'; return;
  end if;

  if v_ac.exigir_liberacao_medica and (v_al.liberacao_medica_ate is null or v_al.liberacao_medica_ate < current_date) then
    return query select false, 'liberacao_medica'::public.motivo_acesso, 'Liberação médica vencida. Procure a recepção.'; return;
  end if;

  if v_ac.bloqueio_dias_atraso > 0 then
    select count(*), coalesce(sum(valor), 0), max(current_date - vencimento) into v_usos, v_valor, v_dias
    from public.cobrancas
    where aluno_id = p_aluno and status = 'aberta' and vencimento < current_date - v_ac.bloqueio_dias_atraso;
    if coalesce(v_usos, 0) > 0 then
      return query select false, 'inadimplente'::public.motivo_acesso,
        'Pagamento em atraso há ' || v_dias || ' dias. Procure a recepção.'; return;
    end if;
  end if;

  if v_ac.cobrar_limite_semanal and v_m.id is not null then
    select p.vezes_por_semana into v_vezes from public.planos p where p.id = v_m.plano_id;
    if v_vezes is not null then
      select count(distinct (ac.momento at time zone 'America/Sao_Paulo')::date) into v_usos
      from public.acessos ac
      where ac.aluno_id = p_aluno and ac.liberado and ac.sentido = 'entrada'
        and ac.momento >= date_trunc('week', now() at time zone 'America/Sao_Paulo');
      if v_usos >= v_vezes then
        return query select false, 'limite_semanal'::public.motivo_acesso,
          'Plano de ' || v_vezes || 'x por semana já usado nesta semana.'; return;
      end if;
    end if;
  end if;

  return query select true, 'liberado'::public.motivo_acesso,
    'Bem-vindo(a), ' || split_part(v_al.nome, ' ', 1) || '!';
end $$;

create or replace function public.avaliar_acesso(p_aluno uuid)
returns table (liberado boolean, motivo public.motivo_acesso, mensagem text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.alunos a where a.id = p_aluno and public.eh_membro(a.academia_id)) then
    raise exception 'Aluno não encontrado.' using errcode = 'P0002';
  end if;
  return query select * from public.avaliar_acesso_interna(p_aluno);
end $$;

-- Registro de uma passagem. Usada pela recepção e pela Ponte de Acesso.
create or replace function public.registrar_acesso(
  p_aluno uuid,
  p_dispositivo uuid default null,
  p_sentido public.sentido_acesso default 'entrada',
  p_origem public.origem_acesso default 'recepcao',
  p_momento timestamptz default now(),
  p_credencial public.tipo_credencial default null,
  p_chave text default null,
  p_academia uuid default null
) returns table (liberado boolean, motivo public.motivo_acesso, mensagem text)
language plpgsql security definer set search_path = public as $$
declare
  v_acad uuid;
  v_unid uuid;
  v_r    record;
begin
  v_acad := coalesce(p_academia, (select academia_id from public.alunos where id = p_aluno));
  if v_acad is null then raise exception 'Academia não identificada.' using errcode = 'P0002'; end if;
  select unidade_id into v_unid from public.dispositivos where id = p_dispositivo;
  if v_unid is null then select unidade_id into v_unid from public.alunos where id = p_aluno; end if;

  if p_aluno is null then
    insert into public.acessos (academia_id, unidade_id, dispositivo_id, momento, sentido, liberado, motivo, origem, credencial, chave_externa)
    values (v_acad, v_unid, p_dispositivo, p_momento, p_sentido, false, 'credencial_invalida', p_origem, p_credencial, p_chave)
    on conflict do nothing;
    return query select false, 'credencial_invalida'::public.motivo_acesso, 'Credencial não reconhecida.';
    return;
  end if;

  select * into v_r from public.avaliar_acesso_interna(p_aluno);
  -- saída sempre passa: ninguém fica preso dentro da academia
  if p_sentido = 'saida' then
    v_r.liberado := true;
    v_r.motivo := 'liberado';
    v_r.mensagem := 'Até a próxima!';
  end if;

  insert into public.acessos (academia_id, unidade_id, aluno_id, dispositivo_id, momento, sentido, liberado, motivo, origem, credencial, chave_externa)
  values (v_acad, v_unid, p_aluno, p_dispositivo, p_momento, p_sentido, v_r.liberado, v_r.motivo, p_origem, p_credencial, p_chave)
  on conflict do nothing;

  return query select v_r.liberado, v_r.motivo, v_r.mensagem;
end $$;

-- A recepção libera a entrada mesmo com o sistema barrando, com justificativa
create or replace function public.liberar_acesso_manual(p_aluno uuid, p_justificativa text, p_dispositivo uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_al public.alunos%rowtype; v_id uuid;
begin
  select * into v_al from public.alunos where id = p_aluno;
  if not found then raise exception 'Aluno não encontrado.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_al.academia_id);
  if length(btrim(coalesce(p_justificativa, ''))) < 3 then
    raise exception 'Escreva o motivo da liberação.' using errcode = '22023';
  end if;
  insert into public.acessos (academia_id, unidade_id, aluno_id, dispositivo_id, momento, sentido, liberado, motivo, origem, observacao, autorizado_por)
  values (v_al.academia_id, v_al.unidade_id, p_aluno, p_dispositivo, now(), 'entrada', true, 'liberacao_manual', 'recepcao', btrim(p_justificativa), auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- Entrada pelo QR Code do aluno (a recepção lê, ou a ponte envia o valor lido)
create or replace function public.acesso_por_credencial(
  p_academia uuid, p_valor text, p_tipo public.tipo_credencial default 'qrcode',
  p_dispositivo uuid default null, p_sentido public.sentido_acesso default 'entrada',
  p_origem public.origem_acesso default 'qrcode', p_momento timestamptz default now(), p_chave text default null
) returns table (liberado boolean, motivo public.motivo_acesso, mensagem text, aluno_id uuid, aluno_nome text)
language plpgsql security definer set search_path = public as $$
declare v_aluno uuid; v_nome text; v_r record;
begin
  select c.aluno_id into v_aluno from public.credenciais c
  where c.academia_id = p_academia and c.tipo = p_tipo and c.valor = btrim(p_valor) and c.ativa;
  select a.nome into v_nome from public.alunos a where a.id = v_aluno;
  select * into v_r from public.registrar_acesso(v_aluno, p_dispositivo, p_sentido, p_origem, p_momento, p_tipo, p_chave, p_academia);
  return query select v_r.liberado, v_r.motivo, v_r.mensagem, v_aluno, v_nome;
end $$;

-- ---------------------------------------------------------------------------
-- Credenciais
-- ---------------------------------------------------------------------------
create or replace function public.gerar_credencial(p_aluno uuid, p_tipo public.tipo_credencial default 'qrcode', p_valor text default null)
returns text language plpgsql security definer set search_path = public as $$
declare v_al public.alunos%rowtype; v_valor text;
begin
  select * into v_al from public.alunos where id = p_aluno;
  if not found then raise exception 'Aluno não encontrado.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_al.academia_id);
  if p_tipo = 'qrcode' then
    v_valor := encode(gen_random_bytes(12), 'hex');
  else
    v_valor := btrim(coalesce(p_valor, ''));
    if length(v_valor) < 3 then raise exception 'Informe o número do cartão ou da credencial.' using errcode = '22023'; end if;
    if exists (select 1 from public.credenciais where academia_id = v_al.academia_id and tipo = p_tipo and valor = v_valor and ativa and aluno_id <> p_aluno) then
      raise exception 'Esta credencial já está com outro aluno.' using errcode = '22023';
    end if;
  end if;
  update public.credenciais set ativa = false where aluno_id = p_aluno and tipo = p_tipo and ativa;
  insert into public.credenciais (academia_id, aluno_id, tipo, valor) values (v_al.academia_id, p_aluno, p_tipo, v_valor);
  return v_valor;
end $$;

create or replace function public.remover_credencial(p_credencial uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_c public.credenciais%rowtype;
begin
  select * into v_c from public.credenciais where id = p_credencial;
  if not found then raise exception 'Credencial não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_c.academia_id);
  update public.credenciais set ativa = false where id = p_credencial;
end $$;

-- Carteirinha do aluno, aberta pelo link que ele recebe
create or replace function public.ver_carteirinha(p_token text)
returns table (aluno_nome text, academia_nome text, codigo text, situacao text, vence_em date, liberado boolean, mensagem text)
language plpgsql stable security definer set search_path = public as $$
declare v_c public.credenciais%rowtype; v_al public.alunos%rowtype; v_r record; v_m public.matriculas%rowtype;
begin
  select * into v_c from public.credenciais where tipo = 'qrcode' and valor = btrim(p_token) and ativa;
  if not found then return; end if;
  select * into v_al from public.alunos where id = v_c.aluno_id;
  select * into v_r from public.avaliar_acesso_interna(v_al.id);
  select * into v_m from public.matriculas where aluno_id = v_al.id and status <> 'cancelada' order by data_fim desc limit 1;
  return query select v_al.nome, (select nome from public.academias where id = v_al.academia_id), v_c.valor,
    coalesce(v_m.plano_nome, 'Sem matrícula'), v_m.data_fim, v_r.liberado, v_r.mensagem;
end $$;

-- ---------------------------------------------------------------------------
-- Ponte de Acesso: pareamento e sincronização (o token só aparece uma vez)
-- ---------------------------------------------------------------------------
create or replace function public.criar_ponte(p_academia uuid, p_nome text, p_unidade uuid default null)
returns table (id uuid, token text) language plpgsql security definer set search_path = public as $$
declare v_token text; v_id uuid;
begin
  perform public.exigir_gestao(p_academia);
  if length(btrim(coalesce(p_nome, ''))) < 2 then raise exception 'Dê um nome à ponte (ex.: Recepção).' using errcode = '22023'; end if;
  v_token := 'gpa_' || encode(gen_random_bytes(24), 'hex');
  insert into public.pontes (academia_id, unidade_id, nome, token_hash)
  values (p_academia, p_unidade, btrim(p_nome), encode(sha256(v_token::bytea), 'hex'))
  returning pontes.id into v_id;
  return query select v_id, v_token;
end $$;

create or replace function public.remover_ponte(p_ponte uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_p public.pontes%rowtype;
begin
  select * into v_p from public.pontes where id = p_ponte;
  if not found then raise exception 'Ponte não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_gestao(v_p.academia_id);
  update public.dispositivos set ponte_id = null where ponte_id = p_ponte;
  delete from public.pontes where id = p_ponte;
end $$;

-- Lista que a ponte guarda no computador da recepção para funcionar sem internet
create or replace function public.lista_acesso(p_ponte uuid)
returns table (aluno_id uuid, nome text, liberado boolean, motivo public.motivo_acesso, mensagem text, credenciais jsonb)
language plpgsql stable security definer set search_path = public as $$
declare v_acad uuid;
begin
  select academia_id into v_acad from public.pontes where id = p_ponte and ativa;
  if v_acad is null then return; end if;
  return query
  select a.id, a.nome, r.liberado, r.motivo, r.mensagem,
    coalesce((select jsonb_agg(jsonb_build_object('tipo', c.tipo, 'valor', c.valor))
              from public.credenciais c where c.aluno_id = a.id and c.ativa), '[]'::jsonb)
  from public.alunos a
  cross join lateral public.avaliar_acesso_interna(a.id) r
  where a.academia_id = v_acad
    and exists (select 1 from public.credenciais c where c.aluno_id = a.id and c.ativa);
end $$;

-- ---------------------------------------------------------------------------
-- Frequência
-- ---------------------------------------------------------------------------
create or replace function public.frequencia_resumo(p_academia uuid, p_inicio date, p_fim date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb; v_dias int;
begin
  if not public.eh_membro(p_academia) then
    raise exception 'Sem acesso a esta academia.' using errcode = '42501';
  end if;
  v_dias := greatest(p_fim - p_inicio + 1, 1);
  with ac as (
    select *, (momento at time zone 'America/Sao_Paulo') as local
    from public.acessos
    where academia_id = p_academia and sentido = 'entrada'
      and (momento at time zone 'America/Sao_Paulo')::date between p_inicio and p_fim
  )
  select jsonb_build_object(
    'entradas', (select count(*) from ac where liberado),
    'barrados', (select count(*) from ac where not liberado),
    'alunos', (select count(distinct aluno_id) from ac where liberado),
    'media_dia', (select round(count(*)::numeric / v_dias, 1) from ac where liberado),
    'por_hora', coalesce((select jsonb_agg(jsonb_build_object('hora', h, 'entradas', q) order by h) from (
        select extract(hour from local)::int as h, count(*) as q from ac where liberado group by 1) t), '[]'::jsonb),
    'por_dia_semana', coalesce((select jsonb_agg(jsonb_build_object('dia', d, 'entradas', q) order by d) from (
        select extract(isodow from local)::int as d, count(*) as q from ac where liberado group by 1) t), '[]'::jsonb),
    'por_dia', coalesce((select jsonb_agg(jsonb_build_object('data', dt, 'entradas', q) order by dt) from (
        select local::date as dt, count(*) as q from ac where liberado group by 1) t), '[]'::jsonb),
    'motivos_barrados', coalesce((select jsonb_agg(jsonb_build_object('motivo', m, 'vezes', q) order by q desc) from (
        select motivo as m, count(*) as q from ac where not liberado group by 1) t), '[]'::jsonb),
    'sem_vir', (select count(*) from public.alunos al
      join public.matriculas mt on mt.aluno_id = al.id and mt.status = 'ativa' and mt.data_fim >= current_date
      where al.academia_id = p_academia
        and not exists (select 1 from public.acessos x where x.aluno_id = al.id and x.liberado
                        and x.momento > now() - interval '10 days'))
  ) into v;
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
revoke execute on function public.avaliar_acesso_interna(uuid) from public, anon, authenticated;
revoke execute on function public.avaliar_acesso(uuid) from public, anon;
revoke execute on function public.registrar_acesso(uuid, uuid, public.sentido_acesso, public.origem_acesso, timestamptz, public.tipo_credencial, text, uuid) from public, anon, authenticated;
revoke execute on function public.acesso_por_credencial(uuid, text, public.tipo_credencial, uuid, public.sentido_acesso, public.origem_acesso, timestamptz, text) from public, anon;
revoke execute on function public.liberar_acesso_manual(uuid, text, uuid) from public, anon;
revoke execute on function public.gerar_credencial(uuid, public.tipo_credencial, text) from public, anon;
revoke execute on function public.remover_credencial(uuid) from public, anon;
revoke execute on function public.criar_ponte(uuid, text, uuid) from public, anon;
revoke execute on function public.remover_ponte(uuid) from public, anon;
revoke execute on function public.lista_acesso(uuid) from public, anon, authenticated;
revoke execute on function public.frequencia_resumo(uuid, date, date) from public, anon;
revoke execute on function public.ver_carteirinha(text) from public;

grant execute on function public.avaliar_acesso(uuid) to authenticated;
grant execute on function public.acesso_por_credencial(uuid, text, public.tipo_credencial, uuid, public.sentido_acesso, public.origem_acesso, timestamptz, text) to authenticated;
grant execute on function public.liberar_acesso_manual(uuid, text, uuid) to authenticated;
grant execute on function public.gerar_credencial(uuid, public.tipo_credencial, text) to authenticated;
grant execute on function public.remover_credencial(uuid) to authenticated;
grant execute on function public.criar_ponte(uuid, text, uuid) to authenticated;
grant execute on function public.remover_ponte(uuid) to authenticated;
grant execute on function public.frequencia_resumo(uuid, date, date) to authenticated;
grant execute on function public.ver_carteirinha(text) to anon, authenticated;
grant execute on function public.registrar_acesso(uuid, uuid, public.sentido_acesso, public.origem_acesso, timestamptz, public.tipo_credencial, text, uuid) to service_role;
grant execute on function public.lista_acesso(uuid) to service_role;

grant select on public.pontes, public.dispositivos, public.credenciais, public.acessos, public.v_acessos to authenticated;
grant insert, update, delete on public.dispositivos to authenticated;
grant update on public.pontes to authenticated;
grant all on public.pontes, public.dispositivos, public.credenciais, public.acessos to service_role;

-- A Ponte de Acesso (servidor) usa estas funções com a chave de serviço
grant execute on function public.acesso_por_credencial(uuid, text, public.tipo_credencial, uuid, public.sentido_acesso, public.origem_acesso, timestamptz, text) to service_role;
grant execute on function public.avaliar_acesso_interna(uuid) to service_role;
