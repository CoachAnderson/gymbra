-- =============================================================================
-- Gymbra — Fase 9: app do aluno e app da equipe
-- O aluno passa a ter login próprio e enxerga só o que é dele: treino, agenda,
-- pagamentos, carteirinha, desafios e mural. A equipe ganha a tela do dia.
-- Rode depois de 0001 a 0009.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- O aluno ganha login
-- ---------------------------------------------------------------------------
alter table public.alunos
  add column if not exists usuario_id uuid references auth.users (id) on delete set null;
create unique index if not exists alunos_usuario_idx
  on public.alunos (academia_id, usuario_id) where usuario_id is not null;

-- Qual é o meu cadastro de aluno nesta academia
create or replace function public.meu_aluno(p_academia uuid)
returns uuid language sql stable security definer set search_path = public as $$
  select a.id from public.alunos a
   where a.academia_id = p_academia and a.usuario_id = auth.uid()
   limit 1
$$;

create or replace function public.eh_aluno(p_academia uuid)
returns boolean language sql stable security definer set search_path = public as $$
  -- coalesce: quem não é aluno da academia recebe falso, nunca nulo
  select coalesce(public.meu_aluno(p_academia) is not null, false)
$$;

-- Sou eu mesmo este aluno?
create or replace function public.sou_eu(p_aluno uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce((select a.usuario_id = auth.uid() from public.alunos a where a.id = p_aluno), false)
$$;

-- Primeiro acesso pelo e-mail do cadastro (o Supabase já confirmou o e-mail)
create or replace function public.vincular_meu_cadastro()
returns table (academia_id uuid, academia text, aluno_id uuid) language plpgsql security definer set search_path = public as $$
declare v_email text;
begin
  select lower(btrim(u.email)) into v_email from auth.users u where u.id = auth.uid();
  if v_email is null or v_email = '' then
    raise exception 'Entre com o e-mail que está no seu cadastro da academia.' using errcode = '22023';
  end if;
  update public.alunos a
     set usuario_id = auth.uid()
   where a.usuario_id is null
     and lower(btrim(a.email)) = v_email
     -- uma conta por academia
     and not exists (select 1 from public.alunos b
                      where b.academia_id = a.academia_id and b.usuario_id = auth.uid());
  return query
    select a.academia_id, ac.nome, a.id
      from public.alunos a join public.academias ac on ac.id = a.academia_id
     where a.usuario_id = auth.uid();
end $$;

-- Para quem não tem e-mail no cadastro: a recepção gera um código de primeiro acesso
create table if not exists public.convites_aluno (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  aluno_id    uuid not null references public.alunos (id) on delete cascade,
  codigo_hash text not null,
  expira_em   timestamptz not null default now() + interval '7 days',
  usado_em    timestamptz,
  criado_por  uuid default auth.uid() references auth.users (id) on delete set null,
  criado_em   timestamptz not null default now()
);
create index if not exists convites_aluno_idx on public.convites_aluno (academia_id, aluno_id);

create or replace function public.gerar_convite_aluno(p_aluno uuid)
returns text language plpgsql security definer set search_path = public as $$
declare v_al public.alunos; v_codigo text;
begin
  select * into v_al from public.alunos where id = p_aluno;
  if v_al.id is null then
    raise exception 'Aluno não encontrado.' using errcode = 'P0002';
  end if;
  perform public.exigir_atendimento(v_al.academia_id);
  if v_al.usuario_id is not null then
    raise exception 'Este aluno já tem acesso ao aplicativo.' using errcode = '23505';
  end if;
  -- código curto, fácil de ditar no balcão
  v_codigo := upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  update public.convites_aluno set usado_em = now()
   where aluno_id = p_aluno and usado_em is null;
  insert into public.convites_aluno (academia_id, aluno_id, codigo_hash)
  values (v_al.academia_id, p_aluno, encode(sha256(v_codigo::bytea), 'hex'));
  return v_codigo;
end $$;

create or replace function public.usar_convite_aluno(p_codigo text)
returns table (academia_id uuid, academia text, aluno_id uuid) language plpgsql security definer set search_path = public as $$
declare v_c public.convites_aluno;
begin
  select * into v_c from public.convites_aluno
   where codigo_hash = encode(sha256(upper(btrim(p_codigo))::bytea), 'hex')
     and usado_em is null and expira_em > now();
  if v_c.id is null then
    raise exception 'Código inválido ou vencido. Peça outro na recepção.' using errcode = '42501';
  end if;
  if exists (select 1 from public.alunos a
              where a.academia_id = v_c.academia_id and a.usuario_id = auth.uid()) then
    raise exception 'Você já tem acesso a esta academia.' using errcode = '23505';
  end if;
  update public.alunos set usuario_id = auth.uid() where id = v_c.aluno_id;
  update public.convites_aluno set usado_em = now() where id = v_c.id;
  return query
    select a.academia_id, ac.nome, a.id
      from public.alunos a join public.academias ac on ac.id = a.academia_id
     where a.id = v_c.aluno_id;
end $$;

-- As academias onde eu sou aluno
create or replace function public.minhas_academias()
returns table (academia_id uuid, academia text, aluno_id uuid, aluno text, status text) language sql stable security definer set search_path = public as $$
  select a.academia_id, ac.nome, a.id, a.nome, ac.status::text
    from public.alunos a join public.academias ac on ac.id = a.academia_id
   where a.usuario_id = auth.uid()
   order by ac.nome
$$;

-- ---------------------------------------------------------------------------
-- Miolo das ações que o aluno também faz: a regra fica num lugar só, e cada
-- porta de entrada (equipe ou aluno) confere a sua própria permissão.
-- ---------------------------------------------------------------------------
create or replace function public.reservar_interna(p_aula uuid, p_aluno uuid, p_data date)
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

create or replace function public.cancelar_reserva_interna(p_reserva uuid)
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

-- As portas públicas passam a conferir a permissão e chamar o miolo
create or replace function public.reservar(p_aula uuid, p_aluno uuid, p_data date)
returns public.reservas language plpgsql security definer set search_path = public as $$
declare v_academia uuid;
begin
  select academia_id into v_academia from public.aulas where id = p_aula;
  if v_academia is null then
    raise exception 'Aula não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_aula(v_academia);
  return public.reservar_interna(p_aula, p_aluno, p_data);
end $$;

create or replace function public.cancelar_reserva(p_reserva uuid)
returns public.reservas language plpgsql security definer set search_path = public as $$
declare v_academia uuid;
begin
  select academia_id into v_academia from public.reservas where id = p_reserva;
  if v_academia is null then
    raise exception 'Reserva não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_aula(v_academia);
  return public.cancelar_reserva_interna(p_reserva);
end $$;

-- O mesmo para a carga do treino
create or replace function public.registrar_carga_interna(p_item uuid, p_aluno uuid, p_carga text, p_observacao text default null)
returns public.execucoes language plpgsql security definer set search_path = public as $$
declare v_i record; v_e public.execucoes;
begin
  select i.*, f.aluno_id as aluno into v_i
    from public.ficha_itens i join public.fichas f on f.id = i.ficha_id where i.id = p_item;
  if v_i is null then
    raise exception 'Exercício não encontrado na ficha.' using errcode = 'P0002';
  end if;
  insert into public.execucoes (academia_id, aluno_id, item_id, carga, observacao)
  values (v_i.academia_id, coalesce(p_aluno, v_i.aluno), p_item,
          nullif(btrim(coalesce(p_carga, '')), '')::numeric, nullif(btrim(coalesce(p_observacao, '')), ''))
  returning * into v_e;
  update public.ficha_itens
     set carga = coalesce(public.quantidade_texto(v_e.carga) || ' kg', carga)
   where id = p_item;
  return v_e;
end $$;


-- ---------------------------------------------------------------------------
-- O aluno enxerga o que é dele (e só isso)
-- ---------------------------------------------------------------------------
drop policy if exists alunos_eu on public.alunos;
create policy alunos_eu on public.alunos for select to authenticated using (usuario_id = auth.uid());

drop policy if exists matriculas_eu on public.matriculas;
create policy matriculas_eu on public.matriculas for select to authenticated using (public.sou_eu(aluno_id));

drop policy if exists cobrancas_eu on public.cobrancas;
create policy cobrancas_eu on public.cobrancas for select to authenticated using (public.sou_eu(aluno_id));

drop policy if exists fichas_eu on public.fichas;
create policy fichas_eu on public.fichas for select to authenticated using (public.sou_eu(aluno_id));

drop policy if exists ficha_itens_eu on public.ficha_itens;
create policy ficha_itens_eu on public.ficha_itens for select to authenticated
  using (exists (select 1 from public.fichas f where f.id = ficha_id and public.sou_eu(f.aluno_id)));

drop policy if exists execucoes_eu on public.execucoes;
create policy execucoes_eu on public.execucoes for select to authenticated using (public.sou_eu(aluno_id));

drop policy if exists avaliacoes_eu on public.avaliacoes;
create policy avaliacoes_eu on public.avaliacoes for select to authenticated using (public.sou_eu(aluno_id));

drop policy if exists anamneses_eu on public.anamneses;
create policy anamneses_eu on public.anamneses for select to authenticated using (public.sou_eu(aluno_id));

drop policy if exists acessos_eu on public.acessos;
create policy acessos_eu on public.acessos for select to authenticated using (public.sou_eu(aluno_id));

drop policy if exists reservas_eu on public.reservas;
create policy reservas_eu on public.reservas for select to authenticated using (public.sou_eu(aluno_id));

drop policy if exists turmas_eu on public.matriculas_turma;
create policy turmas_eu on public.matriculas_turma for select to authenticated using (public.sou_eu(aluno_id));

-- a grade e a biblioteca de exercícios são abertas para o aluno da casa
drop policy if exists aulas_aluno on public.aulas;
create policy aulas_aluno on public.aulas for select to authenticated using (public.eh_aluno(academia_id));

drop policy if exists ocorrencias_aluno on public.ocorrencias;
create policy ocorrencias_aluno on public.ocorrencias for select to authenticated using (public.eh_aluno(academia_id));

drop policy if exists salas_aluno on public.salas;
create policy salas_aluno on public.salas for select to authenticated using (public.eh_aluno(academia_id));

drop policy if exists exercicios_aluno on public.exercicios;
create policy exercicios_aluno on public.exercicios for select to authenticated using (public.eh_aluno(academia_id));

drop policy if exists planos_aluno on public.planos;
create policy planos_aluno on public.planos for select to authenticated using (public.eh_aluno(academia_id));

drop policy if exists academias_aluno on public.academias;
create policy academias_aluno on public.academias for select to authenticated using (public.eh_aluno(id));

-- ---------------------------------------------------------------------------
-- O que o aluno vê ao abrir o aplicativo
-- ---------------------------------------------------------------------------
create or replace function public.meu_painel(p_academia uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_aluno uuid; v_json json;
begin
  v_aluno := public.meu_aluno(p_academia);
  if v_aluno is null then
    raise exception 'Você não é aluno desta academia.' using errcode = '42501';
  end if;
  select json_build_object(
    'aluno_id', v_aluno,
    'nome', (select nome from public.alunos where id = v_aluno),
    'plano', (select p.nome from public.matriculas m join public.planos p on p.id = m.plano_id
               where m.aluno_id = v_aluno and m.status = 'ativa'
               order by m.data_fim desc limit 1),
    'plano_vence', (select max(m.data_fim) from public.matriculas m
                     where m.aluno_id = v_aluno and m.status = 'ativa'),
    'em_atraso', (select count(*) from public.cobrancas c
                   where c.aluno_id = v_aluno and c.status = 'aberta' and c.vencimento < current_date),
    'valor_em_atraso', coalesce((select sum(c.valor) from public.cobrancas c
                   where c.aluno_id = v_aluno and c.status = 'aberta' and c.vencimento < current_date), 0),
    'proxima_cobranca', (select json_build_object('descricao', c.descricao, 'vencimento', c.vencimento, 'valor', c.valor)
                   from public.cobrancas c
                   where c.aluno_id = v_aluno and c.status = 'aberta'
                   order by c.vencimento limit 1),
    'ficha', (select json_build_object('id', f.id, 'nome', f.nome, 'validade', f.validade,
                                       'vencida', f.validade < current_date)
                   from public.fichas f
                   where f.aluno_id = v_aluno and f.ativa
                   order by f.validade desc limit 1),
    'ultima_avaliacao', (select max(av.data) from public.avaliacoes av where av.aluno_id = v_aluno),
    'treinos_no_mes', (select count(distinct ac.criado_em::date) from public.acessos ac
                   where ac.aluno_id = v_aluno and ac.liberado
                     and ac.criado_em >= date_trunc('month', current_date)),
    'proxima_aula', (select json_build_object('aula', a.nome, 'data', r.data, 'hora', a.hora, 'status', r.status)
                   from public.reservas r join public.aulas a on a.id = r.aula_id
                   where r.aluno_id = v_aluno and r.status in ('reservada', 'fila')
                     and r.data >= current_date
                   order by r.data, a.hora limit 1)
  ) into v_json;
  return v_json;
end $$;

-- A grade que o aluno vê, já dizendo se ele está dentro, na fila ou de fora
create or replace function public.minha_grade(p_academia uuid, p_de date, p_ate date)
returns table (
  aula_id uuid, data date, nome text, area public.area_academia, sala text, professor text,
  hora time, duracao_min integer, capacidade integer, ocupadas integer, fila integer, vagas integer,
  status public.status_ocorrencia, motivo text, nivel text, modo public.modo_aula,
  minha_reserva uuid, meu_status public.status_reserva, minha_posicao integer
) language plpgsql stable security definer set search_path = public as $$
declare v_aluno uuid;
begin
  v_aluno := public.meu_aluno(p_academia);
  if v_aluno is null then
    raise exception 'Você não é aluno desta academia.' using errcode = '42501';
  end if;
  return query
  with dias as (select d::date as data from generate_series(p_de, p_ate, interval '1 day') d)
  select a.id, dias.data, a.nome, a.area, s.nome,
         pf.nome, a.hora, a.duracao_min, a.capacidade,
         public.ocupadas(a.id, dias.data),
         (select count(*)::integer from public.reservas r
           where r.aula_id = a.id and r.data = dias.data and r.status = 'fila'),
         greatest(a.capacidade - public.ocupadas(a.id, dias.data), 0),
         coalesce(o.status, 'prevista'::public.status_ocorrencia), o.motivo, a.nivel, a.modo,
         mr.id, mr.status, mr.posicao_fila
    from public.aulas a
    cross join dias
    left join public.salas s on s.id = a.sala_id
    left join public.ocorrencias o on o.aula_id = a.id and o.data = dias.data
    left join public.perfis pf on pf.id = coalesce(o.professor_id, a.professor_id)
    left join public.reservas mr on mr.aula_id = a.id and mr.data = dias.data
                                and mr.aluno_id = v_aluno and mr.status <> 'cancelada'
   where a.academia_id = p_academia
     and a.ativa
     and extract(dow from dias.data)::smallint = a.dia_semana
     and dias.data >= a.inicio
     and (a.fim is null or dias.data <= a.fim)
   order by dias.data, a.hora, a.nome;
end $$;

-- O aluno marca e desmarca a própria aula
create or replace function public.reservar_minha_aula(p_aula uuid, p_data date)
returns public.reservas language plpgsql security definer set search_path = public as $$
declare v_aula public.aulas; v_aluno uuid;
begin
  select * into v_aula from public.aulas where id = p_aula;
  if v_aula.id is null then
    raise exception 'Aula não encontrada.' using errcode = 'P0002';
  end if;
  v_aluno := public.meu_aluno(v_aula.academia_id);
  if v_aluno is null then
    raise exception 'Você não é aluno desta academia.' using errcode = '42501';
  end if;
  if v_aula.modo = 'turma_fixa' then
    raise exception 'Esta turma é fixa: fale com a recepção para entrar nela.' using errcode = '22023';
  end if;
  return public.reservar_interna(p_aula, v_aluno, p_data);
end $$;

create or replace function public.cancelar_minha_reserva(p_reserva uuid)
returns public.reservas language plpgsql security definer set search_path = public as $$
declare v_r public.reservas;
begin
  select * into v_r from public.reservas where id = p_reserva;
  if v_r.id is null or not public.sou_eu(v_r.aluno_id) then
    raise exception 'Reserva não encontrada.' using errcode = 'P0002';
  end if;
  return public.cancelar_reserva_interna(p_reserva);
end $$;

-- O aluno anota a carga que usou
create or replace function public.registrar_minha_carga(p_item uuid, p_carga text, p_observacao text default null)
returns public.execucoes language plpgsql security definer set search_path = public as $$
declare v_aluno uuid; v_ficha public.fichas;
begin
  select f.* into v_ficha from public.ficha_itens i join public.fichas f on f.id = i.ficha_id
   where i.id = p_item;
  if v_ficha.id is null then
    raise exception 'Exercício não encontrado na ficha.' using errcode = 'P0002';
  end if;
  if not public.sou_eu(v_ficha.aluno_id) then
    raise exception 'Essa ficha não é sua.' using errcode = '42501';
  end if;
  v_aluno := v_ficha.aluno_id;
  return public.registrar_carga_interna(p_item, v_aluno, p_carga, p_observacao);
end $$;

-- ---------------------------------------------------------------------------
-- Desafios: a academia propõe, o aluno entra, o ranking sai sozinho
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.tipo_desafio as enum ('frequencia', 'aulas', 'carga');
exception when duplicate_object then null; end $$;

create table if not exists public.desafios (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  nome        text not null check (length(btrim(nome)) >= 3),
  descricao   text,
  tipo        public.tipo_desafio not null default 'frequencia',
  meta        integer not null check (meta > 0),
  premio      text,
  inicio      date not null,
  fim         date not null,
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now(),
  check (fim >= inicio)
);
create index if not exists desafios_idx on public.desafios (academia_id, fim desc) where ativo;

create table if not exists public.inscricoes_desafio (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  desafio_id  uuid not null references public.desafios (id) on delete cascade,
  aluno_id    uuid not null references public.alunos (id) on delete cascade,
  inscrito_em timestamptz not null default now(),
  unique (desafio_id, aluno_id)
);

create or replace function public.entrar_no_desafio(p_desafio uuid)
returns public.inscricoes_desafio language plpgsql security definer set search_path = public as $$
declare v_d public.desafios; v_aluno uuid; v_i public.inscricoes_desafio;
begin
  select * into v_d from public.desafios where id = p_desafio;
  if v_d.id is null or not v_d.ativo then
    raise exception 'Desafio não encontrado.' using errcode = 'P0002';
  end if;
  v_aluno := public.meu_aluno(v_d.academia_id);
  if v_aluno is null then
    raise exception 'Você não é aluno desta academia.' using errcode = '42501';
  end if;
  if current_date > v_d.fim then
    raise exception 'Este desafio já terminou.' using errcode = '22023';
  end if;
  insert into public.inscricoes_desafio (academia_id, desafio_id, aluno_id)
  values (v_d.academia_id, p_desafio, v_aluno)
  on conflict (desafio_id, aluno_id) do update set inscrito_em = public.inscricoes_desafio.inscrito_em
  returning * into v_i;
  return v_i;
end $$;

create or replace function public.sair_do_desafio(p_desafio uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_d public.desafios; v_aluno uuid;
begin
  select * into v_d from public.desafios where id = p_desafio;
  if v_d.id is null then
    raise exception 'Desafio não encontrado.' using errcode = 'P0002';
  end if;
  v_aluno := public.meu_aluno(v_d.academia_id);
  delete from public.inscricoes_desafio where desafio_id = p_desafio and aluno_id = v_aluno;
end $$;

-- Quanto cada inscrito já fez. Nomes só para quem é da casa.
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
    select i.aluno_id,
           case v_d.tipo
             when 'frequencia' then (
               select count(distinct ac.criado_em::date)::integer from public.acessos ac
                where ac.aluno_id = i.aluno_id and ac.liberado
                  and ac.criado_em::date between v_d.inicio and v_d.fim)
             when 'aulas' then (
               select count(*)::integer from public.reservas r
                where r.aluno_id = i.aluno_id and r.status = 'presente'
                  and r.data between v_d.inicio and v_d.fim)
             else (
               select count(*)::integer from public.execucoes e
                where e.aluno_id = i.aluno_id
                  and e.data between v_d.inicio and v_d.fim)
           end as feito
      from public.inscricoes_desafio i
     where i.desafio_id = p_desafio
  )
  select rank() over (order by c.feito desc), c.aluno_id, al.nome, c.feito, v_d.meta,
         c.feito >= v_d.meta, public.sou_eu(c.aluno_id)
    from contagem c join public.alunos al on al.id = c.aluno_id
   order by c.feito desc, al.nome;
end $$;

-- ---------------------------------------------------------------------------
-- Mural: o que a academia quer contar para os alunos
-- ---------------------------------------------------------------------------
create table if not exists public.publicacoes (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references public.academias (id) on delete cascade,
  titulo       text not null check (length(btrim(titulo)) >= 3),
  texto        text not null check (length(btrim(texto)) >= 3),
  fixado       boolean not null default false,
  publicado_em timestamptz not null default now(),
  ate          date,
  autor_id     uuid default auth.uid() references auth.users (id) on delete set null,
  ativo        boolean not null default true
);
create index if not exists publicacoes_idx on public.publicacoes (academia_id, publicado_em desc) where ativo;

create or replace view public.v_mural with (security_invoker = true) as
select p.*, pf.nome as autor
  from public.publicacoes p
  left join public.perfis pf on pf.id = p.autor_id
 where p.ativo and (p.ate is null or p.ate >= current_date);

-- ---------------------------------------------------------------------------
-- App da equipe: o que fazer hoje
-- ---------------------------------------------------------------------------
create or replace function public.meu_dia(p_academia uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_json json; v_eu uuid := auth.uid();
begin
  if not public.eh_membro(p_academia) then
    raise exception 'Você não é da equipe desta academia.' using errcode = '42501';
  end if;
  select json_build_object(
    'minhas_aulas', coalesce((
      select json_agg(json_build_object('aula_id', g.aula_id, 'nome', g.nome, 'hora', g.hora,
                                        'sala', g.sala, 'ocupadas', g.ocupadas, 'capacidade', g.capacidade,
                                        'status', g.status) order by g.hora)
        from public.grade(p_academia, current_date, current_date) g
       where g.professor_id = v_eu), '[]'::json),
    'aulas_da_casa', (select count(*) from public.grade(p_academia, current_date, current_date)),
    'alunos_no_dia', (select count(distinct ac.aluno_id) from public.acessos ac
                       where ac.academia_id = p_academia and ac.liberado
                         and ac.criado_em::date = current_date),
    'cobrancas_vencendo', (select count(*) from public.cobrancas c
                       where c.academia_id = p_academia and c.status = 'aberta'
                         and c.vencimento = current_date),
    'cobrancas_atrasadas', (select count(*) from public.cobrancas c
                       where c.academia_id = p_academia and c.status = 'aberta'
                         and c.vencimento < current_date),
    'fichas_vencendo', (select count(*) from public.fichas f
                       where f.academia_id = p_academia and f.ativa
                         and f.validade between current_date and current_date + 7),
    'sem_ficha', (select count(*) from public.v_pendencias_tecnicas p
                       where p.academia_id = p_academia and p.sem_ficha),
    'avaliacoes_vencidas', (select count(*) from public.v_pendencias_tecnicas p
                       where p.academia_id = p_academia and p.avaliacao_vencida),
    'experimentais_hoje', (select count(*) from public.experimentais e
                       where e.academia_id = p_academia and e.quando::date = current_date),
    'oportunidades_para_contatar', (select count(*) from public.v_oportunidades o
                       where o.academia_id = p_academia
                         and o.situacao in ('atrasada', 'hoje', 'sem_retorno')),
    'kids_no_espaco', (select count(*) from public.estadas_kids e
                       where e.academia_id = p_academia and e.saida is null)
  ) into v_json;
  return v_json;
end $$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.convites_aluno     enable row level security;
alter table public.desafios           enable row level security;
alter table public.inscricoes_desafio enable row level security;
alter table public.publicacoes        enable row level security;

drop policy if exists convites_leitura on public.convites_aluno;
create policy convites_leitura on public.convites_aluno for select to authenticated
  using (public.pode_atender(academia_id));

drop policy if exists desafios_leitura on public.desafios;
create policy desafios_leitura on public.desafios for select to authenticated
  using (public.eh_membro(academia_id) or public.eh_aluno(academia_id));
drop policy if exists desafios_escrita on public.desafios;
create policy desafios_escrita on public.desafios for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

drop policy if exists inscricoes_leitura on public.inscricoes_desafio;
create policy inscricoes_leitura on public.inscricoes_desafio for select to authenticated
  using (public.eh_membro(academia_id) or public.sou_eu(aluno_id));

drop policy if exists mural_leitura on public.publicacoes;
create policy mural_leitura on public.publicacoes for select to authenticated
  using (public.eh_membro(academia_id) or (public.eh_aluno(academia_id) and ativo));
drop policy if exists mural_escrita on public.publicacoes;
create policy mural_escrita on public.publicacoes for all to authenticated
  using (public.pode_atender(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_atender(academia_id));

grant select, insert, update, delete on public.desafios, public.publicacoes to authenticated;
grant select on public.convites_aluno, public.inscricoes_desafio, public.v_mural to authenticated;
grant all on public.convites_aluno, public.desafios, public.inscricoes_desafio, public.publicacoes to service_role;

grant execute on function
  public.meu_aluno(uuid),
  public.eh_aluno(uuid),
  public.sou_eu(uuid),
  public.vincular_meu_cadastro(),
  public.gerar_convite_aluno(uuid),
  public.usar_convite_aluno(text),
  public.minhas_academias(),
  public.meu_painel(uuid),
  public.minha_grade(uuid, date, date),
  public.reservar_minha_aula(uuid, date),
  public.cancelar_minha_reserva(uuid),
  public.registrar_minha_carga(uuid, text, text),
  public.entrar_no_desafio(uuid),
  public.sair_do_desafio(uuid),
  public.ranking_desafio(uuid),
  public.meu_dia(uuid)
to authenticated;

-- o miolo não é chamado direto: só pelas portas que conferem permissão
revoke execute on function public.reservar_interna(uuid, uuid, date) from public, anon, authenticated;
revoke execute on function public.cancelar_reserva_interna(uuid) from public, anon, authenticated;
revoke execute on function public.registrar_carga_interna(uuid, uuid, text, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Check-in pelo aplicativo: o aluno aperta no celular e a catraca libera
-- ---------------------------------------------------------------------------
create table if not exists public.liberacoes_app (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references public.academias (id) on delete cascade,
  aluno_id     uuid not null references public.alunos (id) on delete cascade,
  acesso_id    uuid references public.acessos (id) on delete set null,
  ponte_id     uuid references public.pontes (id) on delete set null,
  dispositivo_id uuid references public.dispositivos (id) on delete set null,
  criado_em    timestamptz not null default now(),
  vale_ate     timestamptz not null default now() + interval '2 minutes',
  usado_em     timestamptz
);
create index if not exists liberacoes_app_abertas_idx
  on public.liberacoes_app (academia_id) where usado_em is null;

-- O aluno pede para entrar. As regras são as mesmas da catraca.
create or replace function public.meu_checkin(p_academia uuid)
returns table (liberado boolean, motivo public.motivo_acesso, mensagem text, vale_ate timestamptz)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare v_aluno uuid; v_r record; v_lib public.liberacoes_app;
begin
  v_aluno := public.meu_aluno(p_academia);
  if v_aluno is null then
    raise exception 'Você não é aluno desta academia.' using errcode = '42501';
  end if;
  -- um pedido de cada vez: se já tem um valendo, devolve o mesmo
  select l.* into v_lib from public.liberacoes_app l
   where l.aluno_id = v_aluno and l.usado_em is null and l.vale_ate > now()
   order by l.criado_em desc limit 1;
  if v_lib.id is not null then
    return query select true, 'liberado'::public.motivo_acesso,
                        'Pode passar na catraca.'::text, v_lib.vale_ate;
    return;
  end if;
  select * into v_r from public.registrar_acesso(v_aluno, null, 'entrada', 'app', now(), null, null, p_academia);
  if v_r.liberado then
    insert into public.liberacoes_app (academia_id, aluno_id, acesso_id)
    values (p_academia, v_aluno,
            (select ac.id from public.acessos ac
              where ac.aluno_id = v_aluno order by ac.criado_em desc limit 1))
    returning * into v_lib;
    return query select true, v_r.motivo, 'Pode passar na catraca.'::text, v_lib.vale_ate;
  else
    return query select false, v_r.motivo, v_r.mensagem, null::timestamptz;
  end if;
end $$;

-- O QR do aplicativo troca sozinho: vale por poucos minutos
create or replace function public.meu_qr(p_academia uuid)
returns table (codigo text, vale_ate timestamptz)
language plpgsql security definer set search_path = public as $$
#variable_conflict use_column
declare v_aluno uuid; v_valor text; v_ate timestamptz;
begin
  v_aluno := public.meu_aluno(p_academia);
  if v_aluno is null then
    raise exception 'Você não é aluno desta academia.' using errcode = '42501';
  end if;
  -- o código muda a cada 2 minutos e some depois disso
  v_ate := date_trunc('minute', now()) + interval '2 minutes';
  select c.valor into v_valor from public.credenciais c
   where c.aluno_id = v_aluno and c.tipo = 'qrcode' and c.ativa
   order by c.criada_em desc limit 1;
  if v_valor is null then
    v_valor := replace(gen_random_uuid()::text, '-', '');
    insert into public.credenciais (academia_id, aluno_id, tipo, valor)
    values (p_academia, v_aluno, 'qrcode', v_valor);
  end if;
  return query select v_valor, v_ate;
end $$;

-- A Ponte pergunta quem pediu para entrar pelo aplicativo
create or replace function public.liberacoes_pendentes(p_academia uuid)
returns table (id uuid, aluno_id uuid, aluno text, vale_ate timestamptz)
language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_membro(p_academia) then
    raise exception 'Você não é da equipe desta academia.' using errcode = '42501';
  end if;
  return query
    select l.id, l.aluno_id, al.nome, l.vale_ate
      from public.liberacoes_app l join public.alunos al on al.id = l.aluno_id
     where l.academia_id = p_academia and l.usado_em is null and l.vale_ate > now()
     order by l.criado_em;
end $$;

create or replace function public.marcar_liberacao_usada(p_liberacao uuid, p_dispositivo uuid default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_l public.liberacoes_app;
begin
  select * into v_l from public.liberacoes_app where id = p_liberacao;
  if v_l.id is null then
    return;
  end if;
  if not public.eh_membro(v_l.academia_id) then
    raise exception 'Você não é da equipe desta academia.' using errcode = '42501';
  end if;
  update public.liberacoes_app set usado_em = now(), dispositivo_id = coalesce(p_dispositivo, dispositivo_id)
   where id = p_liberacao and usado_em is null;
end $$;

alter table public.liberacoes_app enable row level security;
drop policy if exists liberacoes_leitura on public.liberacoes_app;
create policy liberacoes_leitura on public.liberacoes_app for select to authenticated
  using (public.eh_membro(academia_id) or public.sou_eu(aluno_id));
grant select on public.liberacoes_app to authenticated;
grant all on public.liberacoes_app to service_role;

grant execute on function
  public.meu_checkin(uuid),
  public.meu_qr(uuid),
  public.liberacoes_pendentes(uuid),
  public.marcar_liberacao_usada(uuid, uuid)
to authenticated;
