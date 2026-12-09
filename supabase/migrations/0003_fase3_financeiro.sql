-- =============================================================================
-- Gymbra — Fase 3: Financeiro
-- Mensalidades geradas pela matrícula, cobrança pelo Mercado Pago da academia,
-- baixa manual e automática, régua de cobrança, caixa, fechamento do dia,
-- contas a pagar, centros de custo por área e assinatura do próprio Gymbra.
-- Rode depois de 0001 e 0002.
-- =============================================================================

do $$ begin
  create type public.tipo_cobranca as enum ('mensalidade', 'matricula', 'multa', 'avulsa');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.status_cobranca as enum ('aberta', 'paga', 'cancelada');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.forma_pagamento as enum
    ('dinheiro', 'pix', 'cartao_credito', 'cartao_debito', 'boleto', 'transferencia', 'mercado_pago');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.tipo_lancamento as enum ('entrada', 'saida');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.status_conta as enum ('aberta', 'paga', 'cancelada');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Ajustes em tabelas existentes
-- ---------------------------------------------------------------------------
alter table public.configuracoes_plataforma
  add column if not exists preco_assinatura numeric(10, 2) check (preco_assinatura > 0);

alter table public.academias
  add column if not exists multa_atraso_pct numeric(5, 2) not null default 2 check (multa_atraso_pct between 0 and 2),
  add column if not exists juros_mes_pct    numeric(5, 2) not null default 1 check (juros_mes_pct between 0 and 10),
  add column if not exists chave_pix        text,
  add column if not exists pago_ate         timestamptz,
  add column if not exists mp_assinatura_id text,
  add column if not exists mp_assinatura_status text;

alter table public.matriculas
  add column if not exists mp_preapproval_id text,
  add column if not exists debito_automatico text check (debito_automatico in ('pendente', 'ativo', 'pausado', 'cancelado')),
  add column if not exists debito_link       text;
create unique index if not exists matriculas_preapproval_idx on public.matriculas (mp_preapproval_id) where mp_preapproval_id is not null;

-- Campos de assinatura do Gymbra só mudam pelo servidor
create or replace function public.proteger_campos_assinatura()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.status := old.status;
    new.teste_ate := old.teste_ate;
    new.codigo_livro := old.codigo_livro;
    new.criado_por := old.criado_por;
    new.pago_ate := old.pago_ate;
    new.mp_assinatura_id := old.mp_assinatura_id;
    new.mp_assinatura_status := old.mp_assinatura_status;
  end if;
  return new;
end $$;

-- Assinatura ativa vale até a data paga, com 7 dias de tolerância para o cartão ser recobrado
create or replace function public.academia_ativa(p_academia uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.academias a
    where a.id = p_academia
      and (
        (a.status = 'ativa' and (a.pago_ate is null or a.pago_ate + interval '7 days' > now()))
        or (a.status = 'teste' and a.teste_ate > now())
      )
  )
$$;

-- ---------------------------------------------------------------------------
-- Conta Mercado Pago de cada academia (o token nunca chega ao navegador)
-- ---------------------------------------------------------------------------
create table if not exists public.integracoes_mp (
  academia_id    uuid primary key references public.academias (id) on delete cascade,
  token_cifrado  text not null,
  mp_user_id     text,
  mp_apelido     text,
  conectado_em   timestamptz not null default now(),
  conectado_por  uuid references auth.users (id)
);

-- Registro de avisos recebidos do Mercado Pago (auditoria e idempotência)
create table if not exists public.eventos_pagamento (
  id           bigint generated always as identity primary key,
  origem       text not null,              -- 'academia' ou 'gymbra'
  academia_id  uuid references public.academias (id) on delete set null,
  tipo         text,
  recurso_id   text,
  resultado    text,
  recebido_em  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Cobranças (mensalidades, taxa de matrícula, multas, avulsas)
-- ---------------------------------------------------------------------------
create table if not exists public.cobrancas (
  id               uuid primary key default gen_random_uuid(),
  academia_id      uuid not null references public.academias (id) on delete cascade,
  unidade_id       uuid references public.unidades (id) on delete set null,
  aluno_id         uuid not null references public.alunos (id) on delete cascade,
  matricula_id     uuid references public.matriculas (id) on delete cascade,
  tipo             public.tipo_cobranca not null,
  descricao        text not null,
  parcela          int,
  total_parcelas   int,
  competencia      date,
  vencimento       date not null,
  valor            numeric(10, 2) not null check (valor > 0),
  areas            public.area_academia[] not null default '{}',  -- centros de custo; vazio = geral
  status           public.status_cobranca not null default 'aberta',
  pago_em          date,
  valor_pago       numeric(10, 2),
  forma            public.forma_pagamento,
  recebido_por     uuid references auth.users (id),
  observacao       text,
  cancelada_em     timestamptz,
  motivo_cancelamento text,
  mp_preference_id text,
  mp_payment_id    text,
  link_pagamento   text,
  pix_copia_cola   text,
  pix_qr_base64    text,
  pix_expira_em    timestamptz,
  criado_por       uuid default auth.uid() references auth.users (id),
  criado_em        timestamptz not null default now(),
  check ((status = 'paga') = (pago_em is not null))
);
create index if not exists cobrancas_academia_idx on public.cobrancas (academia_id, status, vencimento);
create index if not exists cobrancas_aluno_idx on public.cobrancas (aluno_id);
create index if not exists cobrancas_matricula_idx on public.cobrancas (matricula_id);
create unique index if not exists cobrancas_mp_payment_idx on public.cobrancas (mp_payment_id) where mp_payment_id is not null;

-- Contatos feitos pela régua de cobrança
create table if not exists public.contatos_cobranca (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  cobranca_id uuid not null references public.cobrancas (id) on delete cascade,
  canal       text not null default 'whatsapp' check (canal in ('whatsapp', 'ligacao', 'presencial', 'email')),
  observacao  text,
  feito_por   uuid default auth.uid() references auth.users (id),
  feito_em    timestamptz not null default now()
);
create index if not exists contatos_cobranca_idx on public.contatos_cobranca (cobranca_id);

-- ---------------------------------------------------------------------------
-- Caixa: todo dinheiro que entra e sai
-- ---------------------------------------------------------------------------
create table if not exists public.contas_pagar (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  unidade_id    uuid references public.unidades (id) on delete set null,
  descricao     text not null check (length(btrim(descricao)) >= 2),
  fornecedor    text,
  categoria     text not null,
  centro_custo  public.area_academia,            -- vazio = geral
  vencimento    date not null,
  valor         numeric(10, 2) not null check (valor > 0),
  status        public.status_conta not null default 'aberta',
  pago_em       date,
  valor_pago    numeric(10, 2),
  forma         public.forma_pagamento,
  repetir_mensal boolean not null default false,
  observacao    text,
  criado_por    uuid default auth.uid() references auth.users (id),
  criado_em     timestamptz not null default now(),
  check ((status = 'paga') = (pago_em is not null))
);
create index if not exists contas_pagar_idx on public.contas_pagar (academia_id, status, vencimento);

create table if not exists public.lancamentos (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  unidade_id    uuid references public.unidades (id) on delete set null,
  data          date not null default current_date,
  tipo          public.tipo_lancamento not null,
  valor         numeric(10, 2) not null check (valor > 0),
  forma         public.forma_pagamento not null,
  centro_custo  public.area_academia,             -- vazio = geral
  categoria     text not null,
  descricao     text,
  cobranca_id   uuid references public.cobrancas (id) on delete set null,
  conta_id      uuid references public.contas_pagar (id) on delete set null,
  criado_por    uuid default auth.uid() references auth.users (id),
  criado_em     timestamptz not null default now(),
  estornado_em  timestamptz,
  estornado_por uuid references auth.users (id)
);
create index if not exists lancamentos_idx on public.lancamentos (academia_id, data);

create table if not exists public.fechamentos_caixa (
  id                uuid primary key default gen_random_uuid(),
  academia_id       uuid not null references public.academias (id) on delete cascade,
  unidade_id        uuid references public.unidades (id) on delete set null,
  data              date not null,
  troco_inicial     numeric(10, 2) not null default 0,
  dinheiro_esperado numeric(10, 2) not null,
  dinheiro_contado  numeric(10, 2) not null,
  diferenca         numeric(10, 2) generated always as (dinheiro_contado - dinheiro_esperado) stored,
  total_entradas    numeric(10, 2) not null,
  total_saidas      numeric(10, 2) not null,
  observacao        text,
  fechado_por       uuid default auth.uid() references auth.users (id),
  fechado_em        timestamptz not null default now()
);
create unique index if not exists fechamentos_unico on public.fechamentos_caixa
  (academia_id, coalesce(unidade_id, '00000000-0000-0000-0000-000000000000'::uuid), data);

-- ---------------------------------------------------------------------------
-- Cálculos
-- ---------------------------------------------------------------------------
-- Valor com multa e juros de atraso (juros pro rata dia)
create or replace function public.valor_com_encargos(p_valor numeric, p_vencimento date, p_data date, p_multa_pct numeric, p_juros_mes_pct numeric)
returns numeric language sql immutable as $$
  select case when p_data <= p_vencimento then p_valor
    else round(p_valor * (1 + coalesce(p_multa_pct, 0) / 100 + coalesce(p_juros_mes_pct, 0) / 100 / 30 * (p_data - p_vencimento)), 2)
  end
$$;

create or replace view public.v_cobrancas with (security_invoker = true) as
select c.*,
  al.nome      as aluno_nome,
  al.telefone  as aluno_telefone,
  al.email     as aluno_email,
  al.responsavel_nome,
  al.responsavel_telefone,
  case when c.status = 'aberta'
    then public.valor_com_encargos(c.valor, c.vencimento, current_date, ac.multa_atraso_pct, ac.juros_mes_pct)
    else c.valor end as valor_atualizado,
  greatest(current_date - c.vencimento, 0) as dias_atraso,
  case
    when c.status = 'paga' then 'paga'
    when c.status = 'cancelada' then 'cancelada'
    when c.vencimento < current_date then 'atrasada'
    when c.vencimento = current_date then 'vence_hoje'
    else 'a_vencer'
  end as situacao,
  (select max(cc.feito_em) from public.contatos_cobranca cc where cc.cobranca_id = c.id) as ultimo_contato
from public.cobrancas c
join public.alunos al on al.id = c.aluno_id
join public.academias ac on ac.id = c.academia_id;

-- Situação dos alunos agora mostra o que está em atraso
create or replace view public.v_alunos with (security_invoker = true) as
select a.*,
  m.id          as matricula_id,
  m.plano_nome  as plano_atual,
  m.data_fim    as vence_em,
  case
    when m.id is null then 'sem_matricula'
    when m.status = 'trancada' then 'trancado'
    when m.status = 'ativa' and m.data_fim >= current_date then 'ativo'
    when m.status = 'ativa' then 'vencido'
    else 'cancelado'
  end as situacao,
  coalesce(f.qtd, 0)   as cobrancas_atrasadas,
  coalesce(f.total, 0) as valor_em_atraso
from public.alunos a
left join lateral (
  select * from public.matriculas mm
  where mm.aluno_id = a.id
  order by (mm.status <> 'cancelada') desc, mm.data_fim desc, mm.criado_em desc
  limit 1
) m on true
left join lateral (
  select count(*)::int as qtd, sum(c.valor) as total from public.cobrancas c
  where c.aluno_id = a.id and c.status = 'aberta' and c.vencimento < current_date
) f on true;

-- ---------------------------------------------------------------------------
-- Regras de segurança
-- ---------------------------------------------------------------------------
alter table public.integracoes_mp     enable row level security;
alter table public.eventos_pagamento  enable row level security;
alter table public.cobrancas          enable row level security;
alter table public.contatos_cobranca  enable row level security;
alter table public.contas_pagar       enable row level security;
alter table public.lancamentos        enable row level security;
alter table public.fechamentos_caixa  enable row level security;
-- integracoes_mp e eventos_pagamento: sem políticas = só o servidor acessa

-- Cobranças: dono, coordenador e recepção veem; gravação só pelas funções
drop policy if exists cobrancas_leitura on public.cobrancas;
create policy cobrancas_leitura on public.cobrancas for select to authenticated using (public.pode_atender(academia_id));

drop policy if exists contatos_leitura on public.contatos_cobranca;
create policy contatos_leitura on public.contatos_cobranca for select to authenticated using (public.pode_atender(academia_id));
drop policy if exists contatos_insercao on public.contatos_cobranca;
create policy contatos_insercao on public.contatos_cobranca for insert to authenticated
  with check (public.pode_atender(academia_id) and public.academia_ativa(academia_id)
    and exists (select 1 from public.cobrancas c where c.id = cobranca_id and c.academia_id = contatos_cobranca.academia_id));

-- Lançamentos: equipe de atendimento vê o caixa; entradas avulsas pela recepção, saídas pela gestão
drop policy if exists lancamentos_leitura on public.lancamentos;
create policy lancamentos_leitura on public.lancamentos for select to authenticated using (public.pode_atender(academia_id));
drop policy if exists lancamentos_insercao on public.lancamentos;
create policy lancamentos_insercao on public.lancamentos for insert to authenticated
  with check (
    public.pode_atender(academia_id) and public.academia_ativa(academia_id)
    and (tipo = 'entrada' or public.pode_gerir(academia_id))
    and cobranca_id is null and conta_id is null and estornado_em is null
    and (unidade_id is null or exists (select 1 from public.unidades u where u.id = unidade_id and u.academia_id = lancamentos.academia_id))
  );

drop policy if exists fechamentos_leitura on public.fechamentos_caixa;
create policy fechamentos_leitura on public.fechamentos_caixa for select to authenticated using (public.pode_atender(academia_id));

-- Contas a pagar: dono e coordenador
drop policy if exists contas_leitura on public.contas_pagar;
create policy contas_leitura on public.contas_pagar for select to authenticated using (public.pode_gerir(academia_id));
drop policy if exists contas_insercao on public.contas_pagar;
create policy contas_insercao on public.contas_pagar for insert to authenticated
  with check (public.pode_gerir(academia_id) and public.academia_ativa(academia_id) and status = 'aberta' and pago_em is null);
drop policy if exists contas_edicao on public.contas_pagar;
create policy contas_edicao on public.contas_pagar for update to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id) and status = 'aberta')
  with check (public.pode_gerir(academia_id) and status = 'aberta' and pago_em is null);

-- ---------------------------------------------------------------------------
-- Geração das mensalidades
-- ---------------------------------------------------------------------------
create or replace function public.gerar_cobrancas_matricula(p_matricula uuid, p_parcelas int)
returns int language plpgsql security definer set search_path = public as $$
declare
  v_m     public.matriculas%rowtype;
  v_liq   numeric;
  v_base  numeric;
  v_venc  date;
  v_comp  date;
  v_valor numeric;
  i       int;
begin
  select * into v_m from public.matriculas where id = p_matricula;
  if not found then raise exception 'Matrícula não encontrada.' using errcode = 'P0002'; end if;
  if p_parcelas is null or p_parcelas < 1 or p_parcelas > v_m.duracao_meses then
    raise exception 'Número de parcelas deve ser entre 1 e %.', v_m.duracao_meses using errcode = '22023';
  end if;
  if exists (select 1 from public.cobrancas where matricula_id = p_matricula and tipo = 'mensalidade' and status <> 'cancelada') then
    raise exception 'Esta matrícula já tem mensalidades geradas.' using errcode = '22023';
  end if;

  v_liq := v_m.valor_total - v_m.desconto;
  if v_liq > 0 and v_liq < 0.01 * p_parcelas then
    raise exception 'Valor pequeno demais para % parcelas.', p_parcelas using errcode = '22023';
  end if;
  if v_liq > 0 then
    v_base := trunc(v_liq / p_parcelas, 2);
    for i in 1 .. p_parcelas loop
      v_comp := (date_trunc('month', v_m.data_inicio) + make_interval(months => i - 1))::date;
      v_venc := case when i = 1 then v_m.data_inicio
                     else v_comp + (v_m.dia_vencimento - 1) end;
      v_valor := case when i = p_parcelas then v_liq - v_base * (p_parcelas - 1) else v_base end;
      insert into public.cobrancas (academia_id, unidade_id, aluno_id, matricula_id, tipo, descricao, parcela, total_parcelas,
        competencia, vencimento, valor, areas)
      values (v_m.academia_id, v_m.unidade_id, v_m.aluno_id, v_m.id, 'mensalidade',
        v_m.plano_nome || case when p_parcelas > 1 then ' — parcela ' || i || '/' || p_parcelas else '' end,
        i, p_parcelas, v_comp, v_venc, v_valor, v_m.areas);
    end loop;
  end if;

  if v_m.valor_matricula > 0 and not exists (select 1 from public.cobrancas where matricula_id = p_matricula and tipo = 'matricula' and status <> 'cancelada') then
    insert into public.cobrancas (academia_id, unidade_id, aluno_id, matricula_id, tipo, descricao, vencimento, valor, areas)
    values (v_m.academia_id, v_m.unidade_id, v_m.aluno_id, v_m.id, 'matricula', 'Taxa de matrícula — ' || v_m.plano_nome,
      v_m.data_inicio, v_m.valor_matricula, v_m.areas);
  end if;
  return p_parcelas;
end $$;

-- A matrícula da Fase 2 passa a gerar as mensalidades na mesma operação
do $$ begin
  if exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
             where n.nspname = 'public' and p.proname = 'matricular' and pg_get_function_identity_arguments(p.oid) =
             'p_aluno uuid, p_plano uuid, p_data_inicio date, p_dia_vencimento integer, p_desconto numeric, p_unidade uuid') then
    alter function public.matricular(uuid, uuid, date, int, numeric, uuid) rename to matricular_contrato;
  end if;
end $$;
revoke execute on function public.matricular_contrato(uuid, uuid, date, int, numeric, uuid) from public, anon, authenticated;

create or replace function public.matricular(
  p_aluno uuid,
  p_plano uuid,
  p_data_inicio date,
  p_dia_vencimento int,
  p_desconto numeric default 0,
  p_unidade uuid default null,
  p_parcelas int default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_id uuid;
begin
  v_id := public.matricular_contrato(p_aluno, p_plano, p_data_inicio, p_dia_vencimento, p_desconto, p_unidade);
  perform public.gerar_cobrancas_matricula(v_id, coalesce(p_parcelas, (select duracao_meses from public.matriculas where id = v_id)));
  return v_id;
end $$;

-- Para matrículas feitas antes da Fase 3
create or replace function public.gerar_mensalidades(p_matricula uuid, p_parcelas int)
returns int language plpgsql security definer set search_path = public as $$
declare v_m public.matriculas%rowtype;
begin
  select * into v_m from public.matriculas where id = p_matricula;
  if not found then raise exception 'Matrícula não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_m.academia_id);
  if v_m.status = 'cancelada' then raise exception 'A matrícula está cancelada.' using errcode = '22023'; end if;
  return public.gerar_cobrancas_matricula(p_matricula, p_parcelas);
end $$;

-- Trancou: as parcelas em aberto a partir do início andam junto com a vigência
create or replace function public.cobrancas_ao_trancar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'INSERT' then
    update public.cobrancas set vencimento = vencimento + (new.fim_previsto - new.inicio + 1)
    where matricula_id = new.matricula_id and tipo = 'mensalidade' and status = 'aberta' and vencimento >= new.inicio;
  elsif tg_op = 'UPDATE' and old.fim_real is null and new.fim_real is not null and new.fim_real < new.fim_previsto then
    -- reativou antes: devolve os dias não usados
    update public.cobrancas set vencimento = greatest(vencimento - (new.fim_previsto - new.fim_real), new.fim_real + 1)
    where matricula_id = new.matricula_id and tipo = 'mensalidade' and status = 'aberta' and vencimento > new.fim_real;
  end if;
  return new;
end $$;
drop trigger if exists cobrancas_trancamento on public.trancamentos;
create trigger cobrancas_trancamento after insert or update on public.trancamentos
for each row execute function public.cobrancas_ao_trancar();

-- Cancelou: parcelas futuras são canceladas; as vencidas continuam devidas; multa vira cobrança
create or replace function public.cobrancas_ao_cancelar()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.status = 'cancelada' and old.status <> 'cancelada' then
    update public.cobrancas set status = 'cancelada', cancelada_em = now(), motivo_cancelamento = 'Matrícula cancelada'
    where matricula_id = new.id and status = 'aberta' and vencimento > current_date and tipo in ('mensalidade', 'matricula');
    if coalesce(new.multa_cancelamento, 0) > 0 then
      insert into public.cobrancas (academia_id, unidade_id, aluno_id, matricula_id, tipo, descricao, vencimento, valor, areas)
      values (new.academia_id, new.unidade_id, new.aluno_id, new.id, 'multa', 'Multa de cancelamento — ' || new.plano_nome,
        current_date, new.multa_cancelamento, new.areas);
    end if;
  end if;
  return new;
end $$;
drop trigger if exists cobrancas_cancelamento on public.matriculas;
create trigger cobrancas_cancelamento after update of status on public.matriculas
for each row execute function public.cobrancas_ao_cancelar();

-- ---------------------------------------------------------------------------
-- Recebimento
-- ---------------------------------------------------------------------------
create or replace function public.exigir_gestao(p_academia uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pode_gerir(p_academia) then
    raise exception 'Só o dono ou o coordenador pode fazer isso.' using errcode = '42501';
  end if;
  if not public.academia_ativa(p_academia) then
    raise exception 'O período de teste terminou. A conta está em modo somente leitura.' using errcode = '42501';
  end if;
end $$;

-- Baixa usada pela recepção e pelo aviso do Mercado Pago. Divide o valor pelos centros de custo.
create or replace function public.baixar_cobranca_interna(
  p_cobranca uuid, p_valor numeric, p_data date, p_forma public.forma_pagamento,
  p_mp_payment_id text default null, p_usuario uuid default null, p_obs text default null
) returns boolean language plpgsql security definer set search_path = public as $$
declare
  v_c     public.cobrancas%rowtype;
  v_n     int;
  v_parte numeric;
  v_area  public.area_academia;
  i       int := 0;
  v_cat   text;
begin
  select * into v_c from public.cobrancas where id = p_cobranca for update;
  if not found then raise exception 'Cobrança não encontrada.' using errcode = 'P0002'; end if;
  if v_c.status = 'paga' then return false; end if;           -- já recebida: nada a fazer
  if p_valor is null or p_valor <= 0 then raise exception 'Valor inválido.' using errcode = '22023'; end if;

  update public.cobrancas set status = 'paga', pago_em = p_data, valor_pago = p_valor, forma = p_forma,
    recebido_por = p_usuario, mp_payment_id = coalesce(p_mp_payment_id, mp_payment_id),
    observacao = coalesce(nullif(btrim(coalesce(p_obs, '')), ''), observacao),
    cancelada_em = null, motivo_cancelamento = null
  where id = p_cobranca;

  v_cat := case v_c.tipo when 'mensalidade' then 'Mensalidades' when 'matricula' then 'Matrículas'
                         when 'multa' then 'Multas' else 'Receitas avulsas' end;
  v_n := greatest(coalesce(array_length(v_c.areas, 1), 0), 1);
  v_parte := trunc(p_valor / v_n, 2);
  if coalesce(array_length(v_c.areas, 1), 0) = 0 then
    insert into public.lancamentos (academia_id, unidade_id, data, tipo, valor, forma, centro_custo, categoria, descricao, cobranca_id, criado_por)
    values (v_c.academia_id, v_c.unidade_id, p_data, 'entrada', p_valor, p_forma, null, v_cat, v_c.descricao, v_c.id, p_usuario);
  else
    foreach v_area in array v_c.areas loop
      i := i + 1;
      insert into public.lancamentos (academia_id, unidade_id, data, tipo, valor, forma, centro_custo, categoria, descricao, cobranca_id, criado_por)
      values (v_c.academia_id, v_c.unidade_id, p_data, 'entrada',
        case when i = v_n then p_valor - v_parte * (v_n - 1) else v_parte end,
        p_forma, v_area, v_cat, v_c.descricao, v_c.id, p_usuario);
    end loop;
  end if;
  return true;
end $$;

create or replace function public.receber_cobranca(
  p_cobranca uuid, p_forma public.forma_pagamento, p_valor numeric default null, p_data date default current_date, p_obs text default null
) returns numeric language plpgsql security definer set search_path = public as $$
declare
  v_c  public.cobrancas%rowtype;
  v_ac public.academias%rowtype;
  v_valor numeric;
begin
  select * into v_c from public.cobrancas where id = p_cobranca;
  if not found then raise exception 'Cobrança não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_c.academia_id);
  if v_c.status = 'paga' then raise exception 'Esta cobrança já foi recebida.' using errcode = '22023'; end if;
  if v_c.status = 'cancelada' then raise exception 'Esta cobrança está cancelada.' using errcode = '22023'; end if;
  if p_data > current_date then raise exception 'A data do recebimento não pode ser futura.' using errcode = '22023'; end if;
  select * into v_ac from public.academias where id = v_c.academia_id;
  v_valor := coalesce(p_valor, public.valor_com_encargos(v_c.valor, v_c.vencimento, coalesce(p_data, current_date), v_ac.multa_atraso_pct, v_ac.juros_mes_pct));
  perform public.baixar_cobranca_interna(p_cobranca, v_valor, coalesce(p_data, current_date), p_forma, null, auth.uid(), p_obs);
  return v_valor;
end $$;

create or replace function public.estornar_cobranca(p_cobranca uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_c public.cobrancas%rowtype;
begin
  select * into v_c from public.cobrancas where id = p_cobranca for update;
  if not found then raise exception 'Cobrança não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_gestao(v_c.academia_id);
  if v_c.status <> 'paga' then raise exception 'Só é possível estornar uma cobrança recebida.' using errcode = '22023'; end if;
  if v_c.mp_payment_id is not null then
    raise exception 'Pagamento feito pelo Mercado Pago: faça a devolução no Mercado Pago.' using errcode = '22023';
  end if;
  update public.lancamentos set estornado_em = now(), estornado_por = auth.uid() where cobranca_id = p_cobranca and estornado_em is null;
  update public.cobrancas set status = 'aberta', pago_em = null, valor_pago = null, forma = null, recebido_por = null where id = p_cobranca;
end $$;

create or replace function public.cancelar_cobranca(p_cobranca uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare v_c public.cobrancas%rowtype;
begin
  select * into v_c from public.cobrancas where id = p_cobranca for update;
  if not found then raise exception 'Cobrança não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_gestao(v_c.academia_id);
  if v_c.status <> 'aberta' then raise exception 'Só é possível cancelar uma cobrança em aberto.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo.' using errcode = '22023'; end if;
  update public.cobrancas set status = 'cancelada', cancelada_em = now(), motivo_cancelamento = btrim(p_motivo),
    link_pagamento = null, pix_copia_cola = null, pix_qr_base64 = null
  where id = p_cobranca;
end $$;

create or replace function public.alterar_vencimento(p_cobranca uuid, p_vencimento date, p_valor numeric default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_c public.cobrancas%rowtype;
begin
  select * into v_c from public.cobrancas where id = p_cobranca for update;
  if not found then raise exception 'Cobrança não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_gestao(v_c.academia_id);
  if v_c.status <> 'aberta' then raise exception 'Só é possível alterar uma cobrança em aberto.' using errcode = '22023'; end if;
  if p_valor is not null and p_valor <= 0 then raise exception 'Valor inválido.' using errcode = '22023'; end if;
  -- link e Pix antigos deixam de valer
  update public.cobrancas set vencimento = p_vencimento, valor = coalesce(p_valor, valor),
    link_pagamento = null, mp_preference_id = null, pix_copia_cola = null, pix_qr_base64 = null, pix_expira_em = null
  where id = p_cobranca;
end $$;

create or replace function public.criar_cobranca_avulsa(
  p_aluno uuid, p_descricao text, p_valor numeric, p_vencimento date, p_area public.area_academia default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_al public.alunos%rowtype; v_id uuid;
begin
  select * into v_al from public.alunos where id = p_aluno;
  if not found then raise exception 'Aluno não encontrado.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_al.academia_id);
  if length(btrim(coalesce(p_descricao, ''))) < 2 then raise exception 'Informe a descrição.' using errcode = '22023'; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'Valor inválido.' using errcode = '22023'; end if;
  insert into public.cobrancas (academia_id, unidade_id, aluno_id, tipo, descricao, vencimento, valor, areas)
  values (v_al.academia_id, v_al.unidade_id, p_aluno, 'avulsa', btrim(p_descricao), p_vencimento, p_valor,
    case when p_area is null then '{}'::public.area_academia[] else array[p_area] end)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.estornar_lancamento(p_lancamento uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_l public.lancamentos%rowtype;
begin
  select * into v_l from public.lancamentos where id = p_lancamento for update;
  if not found then raise exception 'Lançamento não encontrado.' using errcode = 'P0002'; end if;
  perform public.exigir_gestao(v_l.academia_id);
  if v_l.estornado_em is not null then raise exception 'Este lançamento já foi estornado.' using errcode = '22023'; end if;
  if v_l.cobranca_id is not null then raise exception 'Este lançamento é de uma cobrança: estorne pela cobrança.' using errcode = '22023'; end if;
  if v_l.conta_id is not null then raise exception 'Este lançamento é de uma conta a pagar: estorne pela conta.' using errcode = '22023'; end if;
  update public.lancamentos set estornado_em = now(), estornado_por = auth.uid() where id = p_lancamento;
end $$;

-- ---------------------------------------------------------------------------
-- Contas a pagar
-- ---------------------------------------------------------------------------
create or replace function public.pagar_conta(
  p_conta uuid, p_forma public.forma_pagamento, p_data date default current_date, p_valor numeric default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_c public.contas_pagar%rowtype;
  v_valor numeric;
  v_prox uuid;
begin
  select * into v_c from public.contas_pagar where id = p_conta for update;
  if not found then raise exception 'Conta não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_gestao(v_c.academia_id);
  if v_c.status <> 'aberta' then raise exception 'Esta conta não está em aberto.' using errcode = '22023'; end if;
  if p_data > current_date then raise exception 'A data do pagamento não pode ser futura.' using errcode = '22023'; end if;
  v_valor := coalesce(p_valor, v_c.valor);
  if v_valor <= 0 then raise exception 'Valor inválido.' using errcode = '22023'; end if;
  update public.contas_pagar set status = 'paga', pago_em = p_data, valor_pago = v_valor, forma = p_forma where id = p_conta;
  insert into public.lancamentos (academia_id, unidade_id, data, tipo, valor, forma, centro_custo, categoria, descricao, conta_id, criado_por)
  values (v_c.academia_id, v_c.unidade_id, p_data, 'saida', v_valor, p_forma, v_c.centro_custo, v_c.categoria,
    v_c.descricao || coalesce(' — ' || v_c.fornecedor, ''), v_c.id, auth.uid());
  if v_c.repetir_mensal then
    insert into public.contas_pagar (academia_id, unidade_id, descricao, fornecedor, categoria, centro_custo, vencimento, valor, repetir_mensal, observacao, criado_por)
    values (v_c.academia_id, v_c.unidade_id, v_c.descricao, v_c.fornecedor, v_c.categoria, v_c.centro_custo,
      (v_c.vencimento + interval '1 month')::date, v_c.valor, true, v_c.observacao, auth.uid())
    returning id into v_prox;
  end if;
  return v_prox;
end $$;

create or replace function public.estornar_conta(p_conta uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_c public.contas_pagar%rowtype;
begin
  select * into v_c from public.contas_pagar where id = p_conta for update;
  if not found then raise exception 'Conta não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_gestao(v_c.academia_id);
  if v_c.status <> 'paga' then raise exception 'Esta conta não está paga.' using errcode = '22023'; end if;
  update public.lancamentos set estornado_em = now(), estornado_por = auth.uid() where conta_id = p_conta and estornado_em is null;
  update public.contas_pagar set status = 'aberta', pago_em = null, valor_pago = null, forma = null where id = p_conta;
end $$;

create or replace function public.cancelar_conta(p_conta uuid)
returns void language plpgsql security definer set search_path = public as $$
declare v_c public.contas_pagar%rowtype;
begin
  select * into v_c from public.contas_pagar where id = p_conta for update;
  if not found then raise exception 'Conta não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_gestao(v_c.academia_id);
  if v_c.status <> 'aberta' then raise exception 'Só é possível cancelar uma conta em aberto.' using errcode = '22023'; end if;
  update public.contas_pagar set status = 'cancelada' where id = p_conta;
end $$;

-- ---------------------------------------------------------------------------
-- Fechamento do caixa do dia
-- ---------------------------------------------------------------------------
create or replace function public.resumo_caixa(p_academia uuid, p_data date, p_unidade uuid default null)
returns table (forma public.forma_pagamento, entradas numeric, saidas numeric)
language sql stable security definer set search_path = public as $$
  select l.forma,
    coalesce(sum(l.valor) filter (where l.tipo = 'entrada'), 0),
    coalesce(sum(l.valor) filter (where l.tipo = 'saida'), 0)
  from public.lancamentos l
  where l.academia_id = p_academia and l.data = p_data and l.estornado_em is null
    and (p_unidade is null or l.unidade_id = p_unidade)
    and public.pode_atender(p_academia)
  group by l.forma
  order by l.forma
$$;

create or replace function public.fechar_caixa(
  p_academia uuid, p_data date, p_troco_inicial numeric, p_dinheiro_contado numeric, p_unidade uuid default null, p_obs text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_ent numeric; v_sai numeric; v_din numeric; v_id uuid;
begin
  perform public.exigir_atendimento(p_academia);
  if p_data > current_date then raise exception 'Não é possível fechar um dia futuro.' using errcode = '22023'; end if;
  if p_dinheiro_contado is null or p_dinheiro_contado < 0 or coalesce(p_troco_inicial, 0) < 0 then
    raise exception 'Informe os valores em dinheiro.' using errcode = '22023';
  end if;
  select coalesce(sum(entradas), 0), coalesce(sum(saidas), 0),
         coalesce(sum(entradas - saidas) filter (where forma = 'dinheiro'), 0)
    into v_ent, v_sai, v_din
  from public.resumo_caixa(p_academia, p_data, p_unidade);
  insert into public.fechamentos_caixa (academia_id, unidade_id, data, troco_inicial, dinheiro_esperado, dinheiro_contado,
    total_entradas, total_saidas, observacao)
  values (p_academia, p_unidade, p_data, coalesce(p_troco_inicial, 0), coalesce(p_troco_inicial, 0) + v_din, p_dinheiro_contado,
    v_ent, v_sai, nullif(btrim(coalesce(p_obs, '')), ''))
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'O caixa deste dia já foi fechado.' using errcode = '22023';
end $$;

-- ---------------------------------------------------------------------------
-- Relatório do período: resultado, inadimplência e centros de custo
-- ---------------------------------------------------------------------------
create or replace function public.relatorio_financeiro(p_academia uuid, p_inicio date, p_fim date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.pode_gerir(p_academia) then
    raise exception 'Só o dono ou o coordenador pode ver o relatório.' using errcode = '42501';
  end if;
  with l as (
    select * from public.lancamentos where academia_id = p_academia and data between p_inicio and p_fim and estornado_em is null
  ), prev as (
    select * from public.cobrancas where academia_id = p_academia and vencimento between p_inicio and p_fim and status <> 'cancelada'
  )
  select jsonb_build_object(
    'entradas', (select coalesce(sum(valor), 0) from l where tipo = 'entrada'),
    'saidas',   (select coalesce(sum(valor), 0) from l where tipo = 'saida'),
    'previsto', (select coalesce(sum(valor), 0) from prev),
    'previsto_recebido', (select coalesce(sum(valor), 0) from prev where status = 'paga'),
    'previsto_atrasado', (select coalesce(sum(valor), 0) from prev where status = 'aberta' and vencimento < current_date),
    'atrasado_total', (select coalesce(sum(valor), 0) from public.cobrancas where academia_id = p_academia and status = 'aberta' and vencimento < current_date),
    'alunos_em_atraso', (select count(distinct aluno_id) from public.cobrancas where academia_id = p_academia and status = 'aberta' and vencimento < current_date),
    'alunos_pagantes', (select count(distinct c.aluno_id) from l join public.cobrancas c on c.id = l.cobranca_id where l.tipo = 'entrada' and c.tipo = 'mensalidade'),
    'receita_mensalidades', (select coalesce(sum(l.valor), 0) from l join public.cobrancas c on c.id = l.cobranca_id where c.tipo = 'mensalidade'),
    'centros', coalesce((select jsonb_agg(x order by x->>'centro') from (
        select jsonb_build_object('centro', coalesce(centro_custo::text, 'geral'),
          'entradas', coalesce(sum(valor) filter (where tipo = 'entrada'), 0),
          'saidas', coalesce(sum(valor) filter (where tipo = 'saida'), 0)) as x
        from l group by centro_custo) t), '[]'::jsonb),
    'categorias', coalesce((select jsonb_agg(x order by (x->>'valor')::numeric desc) from (
        select jsonb_build_object('categoria', categoria, 'tipo', tipo, 'valor', sum(valor)) as x
        from l group by categoria, tipo) t), '[]'::jsonb),
    'formas', coalesce((select jsonb_agg(x) from (
        select jsonb_build_object('forma', forma, 'valor', sum(valor)) as x
        from l where tipo = 'entrada' group by forma) t), '[]'::jsonb)
  ) into v;
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- Mercado Pago: status para o painel e funções usadas só pelo servidor
-- ---------------------------------------------------------------------------
create or replace function public.status_mercado_pago(p_academia uuid)
returns table (conectado boolean, apelido text, conectado_em timestamptz)
language sql stable security definer set search_path = public as $$
  select i.academia_id is not null, i.mp_apelido, i.conectado_em
  from (select p_academia as id) a
  left join public.integracoes_mp i on i.academia_id = a.id
  where public.eh_membro(p_academia)
$$;

create or replace function public.desconectar_mercado_pago(p_academia uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if public.papel_em(p_academia) is distinct from 'dono' then
    raise exception 'Só o dono pode desconectar a conta do Mercado Pago.' using errcode = '42501';
  end if;
  delete from public.integracoes_mp where academia_id = p_academia;
end $$;

create or replace function public.preco_assinatura()
returns numeric language sql stable security definer set search_path = public as $$
  select preco_assinatura from public.configuracoes_plataforma limit 1
$$;

-- Débito automático no cartão: cada pagamento aprovado quita a parcela em aberto mais antiga
create or replace function public.baixar_debito_automatico(p_preapproval text, p_payment_id text, p_valor numeric, p_data date)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_m public.matriculas%rowtype; v_c uuid;
begin
  if exists (select 1 from public.cobrancas where mp_payment_id = p_payment_id) then return null; end if;
  select * into v_m from public.matriculas where mp_preapproval_id = p_preapproval;
  if not found then return null; end if;
  select id into v_c from public.cobrancas
  where matricula_id = v_m.id and tipo = 'mensalidade' and status = 'aberta'
  order by vencimento limit 1 for update;
  if v_c is null then return null; end if;
  perform public.baixar_cobranca_interna(v_c, p_valor, p_data, 'cartao_credito', p_payment_id, null, 'Débito automático no cartão');
  return v_c;
end $$;

-- Assinatura do Gymbra paga pela academia
create or replace function public.aplicar_assinatura_gymbra(p_academia uuid, p_preapproval text, p_status text, p_pago_ate timestamptz)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.academias set
    mp_assinatura_id = coalesce(p_preapproval, mp_assinatura_id),
    mp_assinatura_status = coalesce(p_status, mp_assinatura_status),
    pago_ate = greatest(coalesce(pago_ate, p_pago_ate), coalesce(p_pago_ate, pago_ate)),
    status = case
      when p_pago_ate is not null then 'ativa'::public.status_assinatura
      when p_status = 'cancelled' and status = 'ativa' and (pago_ate is null or pago_ate < now()) then 'cancelada'::public.status_assinatura
      else status end
  where id = p_academia;
end $$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
revoke all on public.integracoes_mp, public.eventos_pagamento from anon, authenticated;

revoke execute on function public.gerar_cobrancas_matricula(uuid, int) from public, anon, authenticated;
revoke execute on function public.baixar_cobranca_interna(uuid, numeric, date, public.forma_pagamento, text, uuid, text) from public, anon, authenticated;
revoke execute on function public.baixar_debito_automatico(text, text, numeric, date) from public, anon, authenticated;
revoke execute on function public.aplicar_assinatura_gymbra(uuid, text, text, timestamptz) from public, anon, authenticated;
grant execute on function public.baixar_cobranca_interna(uuid, numeric, date, public.forma_pagamento, text, uuid, text) to service_role;
grant execute on function public.baixar_debito_automatico(text, text, numeric, date) to service_role;
grant execute on function public.aplicar_assinatura_gymbra(uuid, text, text, timestamptz) to service_role;

revoke execute on function public.matricular(uuid, uuid, date, int, numeric, uuid, int) from public, anon;
revoke execute on function public.gerar_mensalidades(uuid, int) from public, anon;
revoke execute on function public.receber_cobranca(uuid, public.forma_pagamento, numeric, date, text) from public, anon;
revoke execute on function public.estornar_cobranca(uuid) from public, anon;
revoke execute on function public.cancelar_cobranca(uuid, text) from public, anon;
revoke execute on function public.alterar_vencimento(uuid, date, numeric) from public, anon;
revoke execute on function public.criar_cobranca_avulsa(uuid, text, numeric, date, public.area_academia) from public, anon;
revoke execute on function public.estornar_lancamento(uuid) from public, anon;
revoke execute on function public.pagar_conta(uuid, public.forma_pagamento, date, numeric) from public, anon;
revoke execute on function public.estornar_conta(uuid) from public, anon;
revoke execute on function public.cancelar_conta(uuid) from public, anon;
revoke execute on function public.resumo_caixa(uuid, date, uuid) from public, anon;
revoke execute on function public.fechar_caixa(uuid, date, numeric, numeric, uuid, text) from public, anon;
revoke execute on function public.relatorio_financeiro(uuid, date, date) from public, anon;
revoke execute on function public.status_mercado_pago(uuid) from public, anon;
revoke execute on function public.desconectar_mercado_pago(uuid) from public, anon;
revoke execute on function public.preco_assinatura() from public, anon;

grant execute on function public.matricular(uuid, uuid, date, int, numeric, uuid, int) to authenticated;
grant execute on function public.gerar_mensalidades(uuid, int) to authenticated;
grant execute on function public.receber_cobranca(uuid, public.forma_pagamento, numeric, date, text) to authenticated;
grant execute on function public.estornar_cobranca(uuid) to authenticated;
grant execute on function public.cancelar_cobranca(uuid, text) to authenticated;
grant execute on function public.alterar_vencimento(uuid, date, numeric) to authenticated;
grant execute on function public.criar_cobranca_avulsa(uuid, text, numeric, date, public.area_academia) to authenticated;
grant execute on function public.estornar_lancamento(uuid) to authenticated;
grant execute on function public.pagar_conta(uuid, public.forma_pagamento, date, numeric) to authenticated;
grant execute on function public.estornar_conta(uuid) to authenticated;
grant execute on function public.cancelar_conta(uuid) to authenticated;
grant execute on function public.resumo_caixa(uuid, date, uuid) to authenticated;
grant execute on function public.fechar_caixa(uuid, date, numeric, numeric, uuid, text) to authenticated;
grant execute on function public.relatorio_financeiro(uuid, date, date) to authenticated;
grant execute on function public.status_mercado_pago(uuid) to authenticated;
grant execute on function public.desconectar_mercado_pago(uuid) to authenticated;
grant execute on function public.preco_assinatura() to authenticated;

grant select on public.cobrancas, public.v_cobrancas, public.fechamentos_caixa to authenticated;
grant select, insert on public.contatos_cobranca, public.lancamentos to authenticated;
grant select, insert, update on public.contas_pagar to authenticated;
grant select on public.v_alunos to authenticated;
grant all on public.cobrancas, public.lancamentos, public.integracoes_mp, public.eventos_pagamento, public.matriculas, public.academias to service_role;
grant usage on all sequences in schema public to service_role;
