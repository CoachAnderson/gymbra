-- Gymbra · Fase 1 · Base: contas, academias, unidades, equipe, convites e teste grátis
-- Executar no Supabase (SQL Editor ou `supabase db push`).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.papel_membro as enum ('dono', 'coordenador', 'professor', 'recepcao');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.status_assinatura as enum ('teste', 'ativa', 'inadimplente', 'cancelada');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Configuração da plataforma (uma linha só)
-- ---------------------------------------------------------------------------
create table if not exists public.configuracoes_plataforma (
  id boolean primary key default true check (id),
  dias_teste_padrao int not null default 14 check (dias_teste_padrao between 0 and 365),
  dias_teste_livro  int not null default 30 check (dias_teste_livro between 0 and 365),
  atualizado_em timestamptz not null default now()
);
insert into public.configuracoes_plataforma (id) values (true) on conflict do nothing;

-- Códigos impressos no livro "A Academia que Ninguém Copia"
create table if not exists public.codigos_livro (
  codigo     text primary key check (codigo = upper(codigo) and length(codigo) between 4 and 40),
  descricao  text,
  dias_teste int check (dias_teste between 1 and 365),   -- vazio = usa configuracoes_plataforma.dias_teste_livro
  usos_max   int check (usos_max > 0),                   -- vazio = ilimitado
  usos       int not null default 0,
  ativo      boolean not null default true,
  criado_em  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Perfis (dados públicos do usuário dentro das academias de que participa)
-- ---------------------------------------------------------------------------
create table if not exists public.perfis (
  id        uuid primary key references auth.users (id) on delete cascade,
  nome      text not null default '',
  email     text not null default '',
  telefone  text,
  criado_em timestamptz not null default now()
);

create or replace function public.tratar_novo_usuario()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfis (id, nome, email)
  values (new.id, coalesce(new.raw_user_meta_data ->> 'nome', ''), coalesce(new.email, ''))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
for each row execute function public.tratar_novo_usuario();

-- ---------------------------------------------------------------------------
-- Academias, unidades, membros e convites
-- ---------------------------------------------------------------------------
create table if not exists public.academias (
  id           uuid primary key default gen_random_uuid(),
  nome         text not null check (length(btrim(nome)) >= 2),
  cnpj         text check (cnpj is null or cnpj ~ '^[0-9]{14}$'),
  telefone     text,
  email        text,
  cidade       text,
  uf           char(2) check (uf is null or uf ~ '^[A-Z]{2}$'),
  status       public.status_assinatura not null default 'teste',
  teste_ate    timestamptz not null,
  codigo_livro text references public.codigos_livro (codigo),
  criado_por   uuid not null references auth.users (id),
  criado_em    timestamptz not null default now()
);

create table if not exists public.unidades (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  nome        text not null check (length(btrim(nome)) >= 2),
  endereco    text,
  cidade      text,
  uf          char(2) check (uf is null or uf ~ '^[A-Z]{2}$'),
  telefone    text,
  ativa       boolean not null default true,
  criado_em   timestamptz not null default now()
);
create index if not exists unidades_academia_idx on public.unidades (academia_id);

create table if not exists public.membros (
  academia_id uuid not null references public.academias (id) on delete cascade,
  usuario_id  uuid not null references auth.users (id) on delete cascade,
  papel       public.papel_membro not null,
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now(),
  primary key (academia_id, usuario_id)
);
create index if not exists membros_usuario_idx on public.membros (usuario_id);

create table if not exists public.convites (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  email       text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  papel       public.papel_membro not null check (papel <> 'dono'),
  token       text not null unique default encode(gen_random_bytes(24), 'hex'),
  criado_por  uuid not null default auth.uid() references auth.users (id),
  criado_em   timestamptz not null default now(),
  expira_em   timestamptz not null default now() + interval '7 days',
  aceito_em   timestamptz,
  aceito_por  uuid references auth.users (id)
);
create index if not exists convites_academia_idx on public.convites (academia_id);

-- ---------------------------------------------------------------------------
-- Funções de apoio às regras de segurança
-- ---------------------------------------------------------------------------
create or replace function public.papel_em(p_academia uuid)
returns public.papel_membro language sql stable security definer set search_path = public as $$
  select papel from public.membros
  where academia_id = p_academia and usuario_id = auth.uid() and ativo
$$;

create or replace function public.eh_membro(p_academia uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.papel_em(p_academia) is not null
$$;

create or replace function public.pode_gerir(p_academia uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.papel_em(p_academia) in ('dono', 'coordenador'), false)
$$;

-- Academia pode gravar dados: assinatura ativa ou teste dentro do prazo.
-- Sem isso a conta fica somente leitura, sem perder nada.
create or replace function public.academia_ativa(p_academia uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.academias a
    where a.id = p_academia
      and (a.status = 'ativa' or (a.status = 'teste' and a.teste_ate > now()))
  )
$$;

create or replace function public.compartilha_academia(p_usuario uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.membros eu
    join public.membros outro on outro.academia_id = eu.academia_id
    where eu.usuario_id = auth.uid() and eu.ativo and outro.usuario_id = p_usuario
  )
$$;

-- ---------------------------------------------------------------------------
-- Regras de segurança (RLS): cada academia só enxerga os próprios dados
-- ---------------------------------------------------------------------------
alter table public.configuracoes_plataforma enable row level security;
alter table public.codigos_livro            enable row level security;
alter table public.perfis                   enable row level security;
alter table public.academias                enable row level security;
alter table public.unidades                 enable row level security;
alter table public.membros                  enable row level security;
alter table public.convites                 enable row level security;

drop policy if exists config_leitura on public.configuracoes_plataforma;
create policy config_leitura on public.configuracoes_plataforma
  for select to authenticated using (true);
-- codigos_livro: sem políticas = ninguém lê pela API; validação só pela função validar_codigo_livro.

drop policy if exists perfis_leitura on public.perfis;
create policy perfis_leitura on public.perfis for select to authenticated
  using (id = auth.uid() or public.compartilha_academia(id));
drop policy if exists perfis_edicao on public.perfis;
create policy perfis_edicao on public.perfis for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

drop policy if exists academias_leitura on public.academias;
create policy academias_leitura on public.academias for select to authenticated
  using (public.eh_membro(id));
drop policy if exists academias_edicao on public.academias;
create policy academias_edicao on public.academias for update to authenticated
  using (public.papel_em(id) = 'dono' and public.academia_ativa(id))
  with check (public.papel_em(id) = 'dono');

-- Campos de assinatura só mudam pelo servidor (pagamentos, Fase 3)
create or replace function public.proteger_campos_assinatura()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.status := old.status;
    new.teste_ate := old.teste_ate;
    new.codigo_livro := old.codigo_livro;
    new.criado_por := old.criado_por;
  end if;
  return new;
end $$;
drop trigger if exists proteger_assinatura on public.academias;
create trigger proteger_assinatura before update on public.academias
for each row execute function public.proteger_campos_assinatura();

drop policy if exists unidades_leitura on public.unidades;
create policy unidades_leitura on public.unidades for select to authenticated
  using (public.eh_membro(academia_id));
drop policy if exists unidades_insercao on public.unidades;
create policy unidades_insercao on public.unidades for insert to authenticated
  with check (public.pode_gerir(academia_id) and public.academia_ativa(academia_id));
drop policy if exists unidades_edicao on public.unidades;
create policy unidades_edicao on public.unidades for update to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));
drop policy if exists unidades_exclusao on public.unidades;
create policy unidades_exclusao on public.unidades for delete to authenticated
  using (public.papel_em(academia_id) = 'dono' and public.academia_ativa(academia_id));

drop policy if exists membros_leitura on public.membros;
create policy membros_leitura on public.membros for select to authenticated
  using (public.eh_membro(academia_id));
-- Alterar papel e remover membros: só pelas funções abaixo, que protegem o último dono.

drop policy if exists convites_leitura on public.convites;
create policy convites_leitura on public.convites for select to authenticated
  using (public.pode_gerir(academia_id));
drop policy if exists convites_insercao on public.convites;
create policy convites_insercao on public.convites for insert to authenticated
  with check (
    public.academia_ativa(academia_id)
    and (
      public.papel_em(academia_id) = 'dono'
      or (public.papel_em(academia_id) = 'coordenador' and papel in ('professor', 'recepcao'))
    )
  );
drop policy if exists convites_exclusao on public.convites;
create policy convites_exclusao on public.convites for delete to authenticated
  using (public.pode_gerir(academia_id) and aceito_em is null);

-- ---------------------------------------------------------------------------
-- Funções chamadas pelo aplicativo
-- ---------------------------------------------------------------------------

-- Quantos dias de teste um código do livro libera (null = código inválido)
create or replace function public.validar_codigo_livro(p_codigo text)
returns int language sql stable security definer set search_path = public as $$
  select coalesce(c.dias_teste, cfg.dias_teste_livro)
  from public.codigos_livro c, public.configuracoes_plataforma cfg
  where c.codigo = upper(btrim(p_codigo))
    and c.ativo
    and (c.usos_max is null or c.usos < c.usos_max)
$$;

create or replace function public.criar_academia(
  p_nome text,
  p_cnpj text default null,
  p_telefone text default null,
  p_cidade text default null,
  p_uf text default null,
  p_codigo_livro text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_usuario uuid := auth.uid();
  v_dias int;
  v_codigo text := nullif(upper(btrim(coalesce(p_codigo_livro, ''))), '');
  v_id uuid;
begin
  if v_usuario is null then
    raise exception 'Faça login para criar a academia.' using errcode = '28000';
  end if;

  if v_codigo is not null then
    v_dias := public.validar_codigo_livro(v_codigo);
    if v_dias is null then
      raise exception 'Código do livro inválido ou esgotado.' using errcode = '22023';
    end if;
    update public.codigos_livro set usos = usos + 1 where codigo = v_codigo;
  else
    select dias_teste_padrao into v_dias from public.configuracoes_plataforma;
  end if;

  insert into public.academias (nome, cnpj, telefone, cidade, uf, teste_ate, codigo_livro, criado_por)
  values (
    btrim(p_nome),
    nullif(regexp_replace(coalesce(p_cnpj, ''), '\D', '', 'g'), ''),
    nullif(btrim(coalesce(p_telefone, '')), ''),
    nullif(btrim(coalesce(p_cidade, '')), ''),
    nullif(upper(btrim(coalesce(p_uf, ''))), ''),
    now() + make_interval(days => v_dias),
    v_codigo,
    v_usuario
  ) returning id into v_id;

  insert into public.membros (academia_id, usuario_id, papel) values (v_id, v_usuario, 'dono');
  insert into public.unidades (academia_id, nome, cidade, uf, telefone)
  values (v_id, btrim(p_nome),
          nullif(btrim(coalesce(p_cidade, '')), ''),
          nullif(upper(btrim(coalesce(p_uf, ''))), ''),
          nullif(btrim(coalesce(p_telefone, '')), ''));
  return v_id;
end $$;

-- Dados públicos de um convite, para a tela de aceite
create or replace function public.ver_convite(p_token text)
returns table (academia_nome text, papel public.papel_membro, email text, expirado boolean, aceito boolean)
language sql stable security definer set search_path = public as $$
  select a.nome, c.papel, c.email, c.expira_em < now(), c.aceito_em is not null
  from public.convites c join public.academias a on a.id = c.academia_id
  where c.token = p_token
$$;

create or replace function public.aceitar_convite(p_token text)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_usuario uuid := auth.uid();
  v_email text;
  v_convite public.convites%rowtype;
begin
  if v_usuario is null then
    raise exception 'Faça login para aceitar o convite.' using errcode = '28000';
  end if;
  select * into v_convite from public.convites where token = p_token for update;
  if not found then
    raise exception 'Convite não encontrado.' using errcode = 'P0002';
  end if;
  if v_convite.aceito_em is not null then
    raise exception 'Este convite já foi usado.' using errcode = '22023';
  end if;
  if v_convite.expira_em < now() then
    raise exception 'Este convite expirou. Peça um novo à academia.' using errcode = '22023';
  end if;
  select email into v_email from auth.users where id = v_usuario;
  if lower(v_email) <> lower(v_convite.email) then
    raise exception 'Este convite foi enviado para %. Entre com esse e-mail.', v_convite.email using errcode = '42501';
  end if;

  insert into public.membros (academia_id, usuario_id, papel)
  values (v_convite.academia_id, v_usuario, v_convite.papel)
  on conflict (academia_id, usuario_id) do update set papel = excluded.papel, ativo = true;

  update public.convites set aceito_em = now(), aceito_por = v_usuario where id = v_convite.id;
  return v_convite.academia_id;
end $$;

create or replace function public.alterar_papel_membro(p_academia uuid, p_usuario uuid, p_papel public.papel_membro)
returns void language plpgsql security definer set search_path = public as $$
declare v_atual public.papel_membro;
begin
  if public.papel_em(p_academia) is distinct from 'dono' then
    raise exception 'Só o dono pode alterar papéis.' using errcode = '42501';
  end if;
  if not public.academia_ativa(p_academia) then
    raise exception 'O período de teste terminou. A conta está em modo somente leitura.' using errcode = '42501';
  end if;
  select papel into v_atual from public.membros where academia_id = p_academia and usuario_id = p_usuario;
  if not found then
    raise exception 'Membro não encontrado.' using errcode = 'P0002';
  end if;
  if v_atual = 'dono' and p_papel <> 'dono' and
     (select count(*) from public.membros where academia_id = p_academia and papel = 'dono' and ativo) = 1 then
    raise exception 'A academia precisa de pelo menos um dono.' using errcode = '22023';
  end if;
  update public.membros set papel = p_papel where academia_id = p_academia and usuario_id = p_usuario;
end $$;

create or replace function public.remover_membro(p_academia uuid, p_usuario uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_meu public.papel_membro := public.papel_em(p_academia);
  v_alvo public.papel_membro;
begin
  select papel into v_alvo from public.membros where academia_id = p_academia and usuario_id = p_usuario;
  if not found then
    raise exception 'Membro não encontrado.' using errcode = 'P0002';
  end if;
  -- coalesce: quem não é da academia recebe falso, nunca nulo
  if not coalesce(v_meu = 'dono' or (v_meu = 'coordenador' and v_alvo in ('professor', 'recepcao')), false) then
    raise exception 'Você não tem permissão para remover este membro.' using errcode = '42501';
  end if;
  if v_alvo = 'dono' and
     (select count(*) from public.membros where academia_id = p_academia and papel = 'dono' and ativo) = 1 then
    raise exception 'A academia precisa de pelo menos um dono.' using errcode = '22023';
  end if;
  delete from public.membros where academia_id = p_academia and usuario_id = p_usuario;
end $$;

-- ---------------------------------------------------------------------------
-- Permissões: as funções só podem ser chamadas por usuários logados
-- ---------------------------------------------------------------------------
revoke execute on function public.criar_academia(text, text, text, text, text, text) from public, anon;
revoke execute on function public.aceitar_convite(text) from public, anon;
revoke execute on function public.alterar_papel_membro(uuid, uuid, public.papel_membro) from public, anon;
revoke execute on function public.remover_membro(uuid, uuid) from public, anon;
revoke execute on function public.validar_codigo_livro(text) from public;
grant execute on function public.validar_codigo_livro(text) to anon, authenticated;
revoke execute on function public.ver_convite(text) from public;
grant execute on function public.ver_convite(text) to anon, authenticated;
grant execute on function public.criar_academia(text, text, text, text, text, text) to authenticated;
grant execute on function public.aceitar_convite(text) to authenticated;
grant execute on function public.alterar_papel_membro(uuid, uuid, public.papel_membro) to authenticated;
grant execute on function public.remover_membro(uuid, uuid) to authenticated;

grant select on public.configuracoes_plataforma to authenticated;
grant select, update on public.perfis to authenticated;
grant select, update on public.academias to authenticated;
grant select, insert, update, delete on public.unidades to authenticated;
grant select on public.membros to authenticated;
grant select, insert, delete on public.convites to authenticated;
