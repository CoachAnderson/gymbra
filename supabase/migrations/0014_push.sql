-- =============================================================================
-- Gymbra — notificações push
-- O celular do aluno e o da equipe recebem aviso mesmo com o aplicativo
-- fechado: aula chegando, vaga que abriu na fila, pagamento, mural e treino.
-- Rode depois de 0001 a 0013.
-- =============================================================================

do $$ begin
  create type public.tipo_aviso as enum
    ('aula_chegando', 'vaga_liberada', 'aula_cancelada', 'cobranca', 'mural',
     'treino_novo', 'avaliacao', 'desafio', 'equipe', 'livre');
exception when duplicate_object then null; end $$;

-- Um aparelho inscrito para receber avisos
create table if not exists public.aparelhos_push (
  id          uuid primary key default gen_random_uuid(),
  usuario_id  uuid not null references auth.users (id) on delete cascade,
  academia_id uuid references public.academias (id) on delete cascade,
  endpoint    text not null,
  p256dh      text not null,
  auth        text not null,
  aparelho    text,
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now(),
  usado_em    timestamptz,
  falhas      integer not null default 0,
  unique (endpoint)
);
create index if not exists aparelhos_push_idx on public.aparelhos_push (usuario_id) where ativo;

-- O que cada pessoa quer receber
create table if not exists public.preferencias_aviso (
  usuario_id     uuid primary key references auth.users (id) on delete cascade,
  aula_chegando  boolean not null default true,
  vaga_liberada  boolean not null default true,
  aula_cancelada boolean not null default true,
  cobranca       boolean not null default true,
  mural          boolean not null default true,
  treino_novo    boolean not null default true,
  desafio        boolean not null default true,
  equipe         boolean not null default true,
  silencio_de    time,
  silencio_ate   time
);

-- A fila de avisos: o sistema enfileira, a função de envio tira daqui
create table if not exists public.fila_push (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid references public.academias (id) on delete cascade,
  usuario_id   uuid not null references auth.users (id) on delete cascade,
  tipo         public.tipo_aviso not null default 'livre',
  titulo       text not null,
  texto        text not null,
  url          text,
  chave        text,
  criado_em    timestamptz not null default now(),
  enviar_apos  timestamptz not null default now(),
  enviado_em   timestamptz,
  erro         text,
  unique (usuario_id, chave)
);
create index if not exists fila_push_pendentes_idx
  on public.fila_push (enviar_apos) where enviado_em is null;

-- ---------------------------------------------------------------------------
-- O aparelho se inscreve
-- ---------------------------------------------------------------------------
create or replace function public.inscrever_aparelho(
  p_endpoint text, p_p256dh text, p_auth text,
  p_academia uuid default null, p_aparelho text default null
) returns public.aparelhos_push language plpgsql security definer set search_path = public as $$
declare v_a public.aparelhos_push;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta para receber avisos.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_endpoint, ''))) < 10 then
    raise exception 'Inscrição inválida.' using errcode = '22023';
  end if;
  insert into public.aparelhos_push (usuario_id, academia_id, endpoint, p256dh, auth, aparelho)
  values (auth.uid(), p_academia, btrim(p_endpoint), p_p256dh, p_auth,
          nullif(btrim(coalesce(p_aparelho, '')), ''))
  on conflict (endpoint) do update
    set usuario_id = auth.uid(), academia_id = coalesce(p_academia, public.aparelhos_push.academia_id),
        p256dh = excluded.p256dh, auth = excluded.auth, ativo = true, falhas = 0
  returning * into v_a;
  insert into public.preferencias_aviso (usuario_id) values (auth.uid())
  on conflict (usuario_id) do nothing;
  return v_a;
end $$;

create or replace function public.desinscrever_aparelho(p_endpoint text)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.aparelhos_push set ativo = false
   where endpoint = btrim(p_endpoint) and usuario_id = auth.uid();
end $$;

create or replace function public.salvar_preferencias_aviso(p_prefs jsonb)
returns public.preferencias_aviso language plpgsql security definer set search_path = public as $$
declare v_p public.preferencias_aviso;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta.' using errcode = '42501';
  end if;
  insert into public.preferencias_aviso (usuario_id) values (auth.uid())
  on conflict (usuario_id) do nothing;
  update public.preferencias_aviso set
    aula_chegando  = coalesce((p_prefs->>'aula_chegando')::boolean, aula_chegando),
    vaga_liberada  = coalesce((p_prefs->>'vaga_liberada')::boolean, vaga_liberada),
    aula_cancelada = coalesce((p_prefs->>'aula_cancelada')::boolean, aula_cancelada),
    cobranca       = coalesce((p_prefs->>'cobranca')::boolean, cobranca),
    mural          = coalesce((p_prefs->>'mural')::boolean, mural),
    treino_novo    = coalesce((p_prefs->>'treino_novo')::boolean, treino_novo),
    desafio        = coalesce((p_prefs->>'desafio')::boolean, desafio),
    equipe         = coalesce((p_prefs->>'equipe')::boolean, equipe),
    silencio_de    = coalesce((p_prefs->>'silencio_de')::time, silencio_de),
    silencio_ate   = coalesce((p_prefs->>'silencio_ate')::time, silencio_ate)
  where usuario_id = auth.uid()
  returning * into v_p;
  return v_p;
end $$;

-- ---------------------------------------------------------------------------
-- Enfileirar um aviso (respeitando o que a pessoa quer receber)
-- ---------------------------------------------------------------------------
create or replace function public.avisar(
  p_usuario uuid, p_tipo public.tipo_aviso, p_titulo text, p_texto text,
  p_url text default null, p_academia uuid default null,
  p_chave text default null, p_quando timestamptz default now()
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_quer boolean; v_id uuid;
begin
  if p_usuario is null then
    return null;
  end if;
  -- a pessoa precisa ter pelo menos um aparelho inscrito
  if not exists (select 1 from public.aparelhos_push a where a.usuario_id = p_usuario and a.ativo) then
    return null;
  end if;
  select case p_tipo
           when 'aula_chegando'  then pr.aula_chegando
           when 'vaga_liberada'  then pr.vaga_liberada
           when 'aula_cancelada' then pr.aula_cancelada
           when 'cobranca'       then pr.cobranca
           when 'mural'          then pr.mural
           when 'treino_novo'    then pr.treino_novo
           when 'desafio'        then pr.desafio
           when 'equipe'         then pr.equipe
           else true
         end into v_quer
    from public.preferencias_aviso pr where pr.usuario_id = p_usuario;
  if v_quer is false then
    return null;
  end if;
  insert into public.fila_push (academia_id, usuario_id, tipo, titulo, texto, url, chave, enviar_apos)
  values (p_academia, p_usuario, p_tipo, p_titulo, p_texto, p_url,
          coalesce(p_chave, p_tipo::text || ':' || md5(p_titulo || p_texto) || ':' || current_date::text),
          p_quando)
  on conflict (usuario_id, chave) do nothing
  returning id into v_id;
  return v_id;
end $$;

-- Avisar o aluno pelo cadastro dele (quando existe conta ligada)
create or replace function public.avisar_aluno(
  p_aluno uuid, p_tipo public.tipo_aviso, p_titulo text, p_texto text,
  p_url text default '/meu', p_chave text default null, p_quando timestamptz default now()
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_al public.alunos;
begin
  select * into v_al from public.alunos where id = p_aluno;
  if v_al.id is null or v_al.usuario_id is null then
    return null;
  end if;
  return public.avisar(v_al.usuario_id, p_tipo, p_titulo, p_texto, p_url, v_al.academia_id, p_chave, p_quando);
end $$;

-- ---------------------------------------------------------------------------
-- Os momentos que geram aviso sozinhos
-- ---------------------------------------------------------------------------

-- Vaga que abriu na fila de espera
create or replace function public.ao_subir_da_fila()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_aula public.aulas;
begin
  if old.status = 'fila' and new.status = 'reservada' then
    select * into v_aula from public.aulas where id = new.aula_id;
    perform public.avisar_aluno(
      new.aluno_id, 'vaga_liberada', 'Abriu vaga!',
      'Você entrou na aula de ' || v_aula.nome || ' em ' || to_char(new.data, 'DD/MM') ||
      ' às ' || to_char(v_aula.hora, 'HH24:MI') || '.',
      '/meu/agenda', 'vaga:' || new.id::text);
  end if;
  return new;
end $$;

drop trigger if exists reserva_avisa_vaga on public.reservas;
create trigger reserva_avisa_vaga after update on public.reservas
for each row execute function public.ao_subir_da_fila();

-- Aula cancelada no dia: avisa quem tinha marcado
create or replace function public.ao_cancelar_ocorrencia()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_aula public.aulas; v_r record;
begin
  if new.status = 'cancelada' and (old.status is distinct from 'cancelada') then
    select * into v_aula from public.aulas where id = new.aula_id;
    for v_r in
      select r.aluno_id from public.reservas r
       where r.aula_id = new.aula_id and r.data = new.data
         and r.status in ('reservada', 'fila', 'cancelada')
    loop
      perform public.avisar_aluno(
        v_r.aluno_id, 'aula_cancelada', 'Aula cancelada',
        v_aula.nome || ' de ' || to_char(new.data, 'DD/MM') || ' não vai acontecer. ' ||
        coalesce(new.motivo, ''),
        '/meu/agenda', 'cancel:' || new.id::text || ':' || v_r.aluno_id::text);
    end loop;
  end if;
  return new;
end $$;

drop trigger if exists ocorrencia_avisa_cancelamento on public.ocorrencias;
create trigger ocorrencia_avisa_cancelamento after insert or update on public.ocorrencias
for each row execute function public.ao_cancelar_ocorrencia();

-- Treino novo montado para o aluno
create or replace function public.ao_criar_ficha_avisar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.ativa then
    perform public.avisar_aluno(
      new.aluno_id, 'treino_novo', 'Seu treino novo está pronto',
      'O professor montou "' || new.nome || '". Abra o aplicativo para ver os exercícios.',
      '/meu/treino', 'ficha:' || new.id::text);
  end if;
  return new;
end $$;

drop trigger if exists ficha_avisa_aluno on public.fichas;
create trigger ficha_avisa_aluno after insert on public.fichas
for each row execute function public.ao_criar_ficha_avisar();

-- Recado novo no mural: avisa todos os alunos com conta
create or replace function public.ao_publicar_mural()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_al record;
begin
  if new.ativo then
    for v_al in
      select al.usuario_id from public.alunos al
       where al.academia_id = new.academia_id and al.usuario_id is not null
         and exists (select 1 from public.matriculas m
                      where m.aluno_id = al.id and m.status = 'ativa')
    loop
      perform public.avisar(v_al.usuario_id, 'mural', new.titulo,
        left(new.texto, 140), '/meu', new.academia_id, 'mural:' || new.id::text || ':' || v_al.usuario_id::text);
    end loop;
  end if;
  return new;
end $$;

drop trigger if exists mural_avisa_alunos on public.publicacoes;
create trigger mural_avisa_alunos after insert on public.publicacoes
for each row execute function public.ao_publicar_mural();

-- ---------------------------------------------------------------------------
-- A rotina: avisos que dependem da hora (aula chegando, cobrança vencendo)
-- Chamada de tempos em tempos pela função de envio.
-- ---------------------------------------------------------------------------
create or replace function public.montar_avisos_do_dia()
returns integer language plpgsql security definer set search_path = public as $$
declare v_r record; v_n integer := 0;
begin
  -- aulas que começam daqui a uma hora, para quem reservou
  for v_r in
    select r.aluno_id, a.nome, a.hora, r.data, r.id
      from public.reservas r
      join public.aulas a on a.id = r.aula_id
     where r.status = 'reservada' and r.data = current_date
       and (r.data + a.hora) at time zone 'America/Sao_Paulo'
           between now() + interval '50 minutes' and now() + interval '70 minutes'
       and not exists (select 1 from public.ocorrencias o
                        where o.aula_id = r.aula_id and o.data = r.data and o.status = 'cancelada')
  loop
    if public.avisar_aluno(v_r.aluno_id, 'aula_chegando', 'Sua aula é daqui a pouco',
         v_r.nome || ' às ' || to_char(v_r.hora, 'HH24:MI') || '. Até já!',
         '/meu/agenda', 'aula1h:' || v_r.id::text) is not null then
      v_n := v_n + 1;
    end if;
  end loop;

  -- cobrança que vence amanhã
  for v_r in
    select c.aluno_id, c.descricao, c.valor, c.vencimento, c.id
      from public.cobrancas c
     where c.status = 'aberta' and c.vencimento = current_date + 1
  loop
    if public.avisar_aluno(v_r.aluno_id, 'cobranca', 'Seu pagamento vence amanhã',
         v_r.descricao || ' — R$ ' || replace(to_char(v_r.valor, 'FM999999990.00'), '.', ',') ||
         '. Dá para pagar pelo aplicativo.',
         '/meu/pagamentos', 'vence:' || v_r.id::text) is not null then
      v_n := v_n + 1;
    end if;
  end loop;

  -- cobrança que venceu hoje e segue em aberto
  for v_r in
    select c.aluno_id, c.descricao, c.id
      from public.cobrancas c
     where c.status = 'aberta' and c.vencimento = current_date - 1
  loop
    if public.avisar_aluno(v_r.aluno_id, 'cobranca', 'Pagamento em aberto',
         v_r.descricao || ' venceu ontem. Resolva pelo aplicativo para não travar a catraca.',
         '/meu/pagamentos', 'venceu:' || v_r.id::text) is not null then
      v_n := v_n + 1;
    end if;
  end loop;

  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.aparelhos_push     enable row level security;
alter table public.preferencias_aviso enable row level security;
alter table public.fila_push          enable row level security;

drop policy if exists aparelhos_meus on public.aparelhos_push;
create policy aparelhos_meus on public.aparelhos_push for select to authenticated
  using (usuario_id = auth.uid());

drop policy if exists preferencias_minhas on public.preferencias_aviso;
create policy preferencias_minhas on public.preferencias_aviso for select to authenticated
  using (usuario_id = auth.uid());

drop policy if exists fila_minha on public.fila_push;
create policy fila_minha on public.fila_push for select to authenticated
  using (usuario_id = auth.uid());

grant select on public.aparelhos_push, public.preferencias_aviso, public.fila_push to authenticated;
grant all on public.aparelhos_push, public.preferencias_aviso, public.fila_push to service_role;

grant execute on function
  public.inscrever_aparelho(text, text, text, uuid, text),
  public.desinscrever_aparelho(text),
  public.salvar_preferencias_aviso(jsonb)
to authenticated;

-- quem dispara aviso é o sistema, não o navegador
revoke execute on function public.avisar(uuid, public.tipo_aviso, text, text, text, uuid, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.avisar_aluno(uuid, public.tipo_aviso, text, text, text, text, timestamptz) from public, anon, authenticated;
revoke execute on function public.montar_avisos_do_dia() from public, anon, authenticated;
