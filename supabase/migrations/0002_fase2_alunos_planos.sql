-- Gymbra · Fase 2 · Alunos, planos, matrículas, contrato digital, trancamento e cancelamento

-- ---------------------------------------------------------------------------
-- Tipos
-- ---------------------------------------------------------------------------
do $$ begin
  create type public.area_academia as enum ('musculacao', 'coletivas', 'aquatica', 'grupos_especiais', 'espaco_kids', 'personal', 'outros');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.status_matricula as enum ('ativa', 'trancada', 'cancelada');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.motivo_cancelamento as enum
    ('financeiro', 'mudanca', 'saude', 'falta_tempo', 'insatisfacao', 'lesao', 'outra_academia', 'viagem', 'outro');
exception when duplicate_object then null; end $$;

create or replace function public.nome_area(a public.area_academia)
returns text language sql immutable as $$
  select case a
    when 'musculacao' then 'Musculação'
    when 'coletivas' then 'Aulas coletivas'
    when 'aquatica' then 'Natação e hidroginástica'
    when 'grupos_especiais' then 'Grupos especiais'
    when 'espaco_kids' then 'Espaço kids'
    when 'personal' then 'Personal'
    else 'Outros' end
$$;

-- Quem atende alunos: dono, coordenador e recepção
create or replace function public.pode_atender(p_academia uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.papel_em(p_academia) in ('dono', 'coordenador', 'recepcao'), false)
$$;

-- ---------------------------------------------------------------------------
-- Planos
-- ---------------------------------------------------------------------------
create table if not exists public.planos (
  id                    uuid primary key default gen_random_uuid(),
  academia_id           uuid not null references public.academias (id) on delete cascade,
  nome                  text not null check (length(btrim(nome)) >= 2),
  descricao             text,
  areas                 public.area_academia[] not null check (cardinality(areas) >= 1),
  duracao_meses         int not null check (duracao_meses between 1 and 36),
  valor_total           numeric(10, 2) not null check (valor_total >= 0),
  taxa_matricula        numeric(10, 2) not null default 0 check (taxa_matricula >= 0),
  vezes_por_semana      int check (vezes_por_semana between 1 and 7),          -- vazio = livre
  permite_trancamento   boolean not null default true,
  dias_max_trancamento  int not null default 30 check (dias_max_trancamento between 0 and 365),
  multa_cancelamento_pct numeric(5, 2) not null default 0 check (multa_cancelamento_pct between 0 and 100),
  ativo                 boolean not null default true,
  criado_em             timestamptz not null default now()
);
create index if not exists planos_academia_idx on public.planos (academia_id);

-- ---------------------------------------------------------------------------
-- Alunos
-- ---------------------------------------------------------------------------
create table if not exists public.alunos (
  id                       uuid primary key default gen_random_uuid(),
  academia_id              uuid not null references public.academias (id) on delete cascade,
  unidade_id               uuid references public.unidades (id) on delete set null,
  nome                     text not null check (length(btrim(nome)) >= 2),
  cpf                      text check (cpf is null or cpf ~ '^[0-9]{11}$'),
  data_nascimento          date,
  sexo                     text check (sexo in ('feminino', 'masculino', 'outro', 'nao_informado')),
  telefone                 text,
  email                    text,
  cep                      text,
  logradouro               text,
  numero                   text,
  complemento              text,
  bairro                   text,
  cidade                   text,
  uf                       char(2) check (uf is null or uf ~ '^[A-Z]{2}$'),
  contato_emergencia_nome  text,
  contato_emergencia_tel   text,
  responsavel_nome         text,
  responsavel_cpf          text check (responsavel_cpf is null or responsavel_cpf ~ '^[0-9]{11}$'),
  responsavel_telefone     text,
  objetivo                 text,
  como_conheceu            text,
  observacoes              text,
  etiquetas                text[] not null default '{}',
  consentimento_lgpd_em    timestamptz,
  autoriza_imagem          boolean not null default false,
  criado_por               uuid default auth.uid() references auth.users (id),
  criado_em                timestamptz not null default now()
);
create index if not exists alunos_academia_idx on public.alunos (academia_id);
create unique index if not exists alunos_cpf_unico on public.alunos (academia_id, cpf) where cpf is not null;

-- ---------------------------------------------------------------------------
-- Modelo de contrato da academia
-- ---------------------------------------------------------------------------
create table if not exists public.modelos_contrato (
  academia_id   uuid primary key references public.academias (id) on delete cascade,
  texto         text not null check (length(texto) >= 50),
  atualizado_em timestamptz not null default now()
);

create or replace function public.contrato_padrao()
returns text language sql immutable as $$
select $txt$CONTRATO DE PRESTAÇÃO DE SERVIÇOS DE ATIVIDADE FÍSICA

CONTRATADA: {{academia_nome}}, CNPJ {{academia_cnpj}}.
CONTRATANTE: {{aluno_nome}}, CPF {{aluno_cpf}}.
{{responsavel}}

1. OBJETO
A CONTRATADA presta ao CONTRATANTE os serviços do plano {{plano_nome}}, que dá acesso a: {{areas}}.

2. VIGÊNCIA
O contrato vale por {{duracao_meses}} mês(es), de {{data_inicio}} a {{data_fim}}.

3. VALORES E PAGAMENTO
Valor total do plano: {{valor_total}} ({{valor_mensal}} por mês), com desconto de {{desconto}}.
Taxa de matrícula: {{valor_matricula}}.
Vencimento das parcelas: todo dia {{dia_vencimento}}.

4. TRANCAMENTO
{{regra_trancamento}}

5. CANCELAMENTO
O CONTRATANTE pode cancelar este contrato a qualquer momento, mediante solicitação. {{regra_cancelamento}}

6. SAÚDE
O CONTRATANTE declara estar apto à prática de atividade física e se compromete a informar a CONTRATADA sobre qualquer condição de saúde, apresentando liberação médica quando solicitada.

7. DADOS PESSOAIS
Os dados do CONTRATANTE são usados apenas para a prestação dos serviços e a gestão do relacionamento com a academia, conforme a Lei Geral de Proteção de Dados (Lei nº 13.709/2018). {{uso_imagem}}

8. FORO
Fica eleito o foro da comarca de {{cidade}} para dirimir dúvidas deste contrato.

{{cidade}}, {{data_hoje}}.$txt$
$$;

-- ---------------------------------------------------------------------------
-- Matrículas e trancamentos
-- ---------------------------------------------------------------------------
create table if not exists public.matriculas (
  id                   uuid primary key default gen_random_uuid(),
  academia_id          uuid not null references public.academias (id) on delete cascade,
  aluno_id             uuid not null references public.alunos (id) on delete cascade,
  plano_id             uuid not null references public.planos (id),
  unidade_id           uuid references public.unidades (id) on delete set null,
  plano_nome           text not null,
  areas                public.area_academia[] not null,
  duracao_meses        int not null,
  data_inicio          date not null,
  data_fim             date not null,
  valor_total          numeric(10, 2) not null,
  desconto             numeric(10, 2) not null default 0 check (desconto >= 0),
  valor_matricula      numeric(10, 2) not null default 0,
  dia_vencimento       int not null check (dia_vencimento between 1 and 28),
  status               public.status_matricula not null default 'ativa',
  contrato_texto       text not null,
  contrato_token       text not null unique default encode(gen_random_bytes(18), 'hex'),
  contrato_assinado_em timestamptz,
  assinatura_nome      text,
  assinatura_cpf       text,
  cancelada_em         timestamptz,
  motivo_cancelamento  public.motivo_cancelamento,
  detalhe_cancelamento text,
  multa_cancelamento   numeric(10, 2),
  criado_por           uuid default auth.uid() references auth.users (id),
  criado_em            timestamptz not null default now(),
  check (data_fim >= data_inicio),
  check (desconto <= valor_total)
);
create index if not exists matriculas_aluno_idx on public.matriculas (aluno_id);
create index if not exists matriculas_academia_idx on public.matriculas (academia_id, status);

create table if not exists public.trancamentos (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references public.academias (id) on delete cascade,
  matricula_id uuid not null references public.matriculas (id) on delete cascade,
  inicio       date not null,
  fim_previsto date not null,
  fim_real     date,
  motivo       text,
  criado_por   uuid default auth.uid() references auth.users (id),
  criado_em    timestamptz not null default now(),
  check (fim_previsto >= inicio)
);
create index if not exists trancamentos_matricula_idx on public.trancamentos (matricula_id);

-- Situação de cada aluno, calculada a partir das matrículas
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
  end as situacao
from public.alunos a
left join lateral (
  select * from public.matriculas mm
  where mm.aluno_id = a.id
  order by (mm.status <> 'cancelada') desc, mm.data_fim desc, mm.criado_em desc
  limit 1
) m on true;

-- ---------------------------------------------------------------------------
-- Regras de segurança
-- ---------------------------------------------------------------------------
alter table public.planos           enable row level security;
alter table public.alunos           enable row level security;
alter table public.modelos_contrato enable row level security;
alter table public.matriculas       enable row level security;
alter table public.trancamentos     enable row level security;

drop policy if exists planos_leitura on public.planos;
create policy planos_leitura on public.planos for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists planos_insercao on public.planos;
create policy planos_insercao on public.planos for insert to authenticated
  with check (public.pode_gerir(academia_id) and public.academia_ativa(academia_id));
drop policy if exists planos_edicao on public.planos;
create policy planos_edicao on public.planos for update to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id)) with check (public.pode_gerir(academia_id));

drop policy if exists alunos_leitura on public.alunos;
create policy alunos_leitura on public.alunos for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists alunos_insercao on public.alunos;
create policy alunos_insercao on public.alunos for insert to authenticated
  with check (public.pode_atender(academia_id) and public.academia_ativa(academia_id));
drop policy if exists alunos_edicao on public.alunos;
create policy alunos_edicao on public.alunos for update to authenticated
  using (public.pode_atender(academia_id) and public.academia_ativa(academia_id)) with check (public.pode_atender(academia_id));
drop policy if exists alunos_exclusao on public.alunos;
create policy alunos_exclusao on public.alunos for delete to authenticated
  using (public.papel_em(academia_id) = 'dono' and public.academia_ativa(academia_id));

drop policy if exists modelos_leitura on public.modelos_contrato;
create policy modelos_leitura on public.modelos_contrato for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists modelos_escrita on public.modelos_contrato;
create policy modelos_escrita on public.modelos_contrato for all to authenticated
  using (public.papel_em(academia_id) = 'dono' and public.academia_ativa(academia_id))
  with check (public.papel_em(academia_id) = 'dono' and public.academia_ativa(academia_id));

-- Matrículas e trancamentos: leitura pela equipe; gravação só pelas funções abaixo
drop policy if exists matriculas_leitura on public.matriculas;
create policy matriculas_leitura on public.matriculas for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists trancamentos_leitura on public.trancamentos;
create policy trancamentos_leitura on public.trancamentos for select to authenticated using (public.eh_membro(academia_id));

-- ---------------------------------------------------------------------------
-- Funções
-- ---------------------------------------------------------------------------
create or replace function public.reais(v numeric)
returns text language sql immutable as $$
  select 'R$ ' || translate(to_char(coalesce(v, 0), 'FM999,999,990.00'), ',.', '.,')
$$;

create or replace function public.exigir_atendimento(p_academia uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pode_atender(p_academia) then
    raise exception 'Você não tem permissão para esta ação.' using errcode = '42501';
  end if;
  if not public.academia_ativa(p_academia) then
    raise exception 'O período de teste terminou. A conta está em modo somente leitura.' using errcode = '42501';
  end if;
end $$;

create or replace function public.matricular(
  p_aluno uuid,
  p_plano uuid,
  p_data_inicio date,
  p_dia_vencimento int,
  p_desconto numeric default 0,
  p_unidade uuid default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_aluno public.alunos%rowtype;
  v_plano public.planos%rowtype;
  v_acad  public.academias%rowtype;
  v_fim   date;
  v_texto text;
  v_liq   numeric;
  v_id    uuid;
begin
  select * into v_aluno from public.alunos where id = p_aluno;
  if not found then raise exception 'Aluno não encontrado.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_aluno.academia_id);

  select * into v_plano from public.planos where id = p_plano and academia_id = v_aluno.academia_id;
  if not found then raise exception 'Plano não encontrado.' using errcode = 'P0002'; end if;
  if not v_plano.ativo then raise exception 'Este plano está inativo.' using errcode = '22023'; end if;
  if coalesce(p_desconto, 0) > v_plano.valor_total then
    raise exception 'O desconto não pode ser maior que o valor do plano.' using errcode = '22023';
  end if;
  if exists (select 1 from public.matriculas where aluno_id = p_aluno and status in ('ativa', 'trancada') and data_fim >= p_data_inicio) then
    raise exception 'O aluno já tem uma matrícula vigente nesse período. Cancele-a ou escolha uma data de início posterior.' using errcode = '22023';
  end if;
  if p_unidade is not null and not exists (select 1 from public.unidades where id = p_unidade and academia_id = v_aluno.academia_id) then
    raise exception 'Unidade inválida.' using errcode = '22023';
  end if;

  select * into v_acad from public.academias where id = v_aluno.academia_id;
  v_fim := (p_data_inicio + make_interval(months => v_plano.duracao_meses))::date - 1;
  v_liq := v_plano.valor_total - coalesce(p_desconto, 0);

  select texto into v_texto from public.modelos_contrato where academia_id = v_acad.id;
  v_texto := coalesce(v_texto, public.contrato_padrao());
  v_texto := replace(v_texto, '{{academia_nome}}', v_acad.nome);
  v_texto := replace(v_texto, '{{academia_cnpj}}', coalesce(regexp_replace(v_acad.cnpj, '^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$', '\1.\2.\3/\4-\5'), 'não informado'));
  v_texto := replace(v_texto, '{{aluno_nome}}', v_aluno.nome);
  v_texto := replace(v_texto, '{{aluno_cpf}}', coalesce(regexp_replace(v_aluno.cpf, '^(\d{3})(\d{3})(\d{3})(\d{2})$', '\1.\2.\3-\4'), 'não informado'));
  v_texto := replace(v_texto, '{{responsavel}}', case when v_aluno.responsavel_nome is not null
      then 'RESPONSÁVEL LEGAL: ' || v_aluno.responsavel_nome || coalesce(', CPF ' || regexp_replace(v_aluno.responsavel_cpf, '^(\d{3})(\d{3})(\d{3})(\d{2})$', '\1.\2.\3-\4'), '') || '.'
      else '' end);
  v_texto := replace(v_texto, '{{plano_nome}}', v_plano.nome);
  v_texto := replace(v_texto, '{{areas}}', (select string_agg(public.nome_area(x), ', ') from unnest(v_plano.areas) x));
  v_texto := replace(v_texto, '{{duracao_meses}}', v_plano.duracao_meses::text);
  v_texto := replace(v_texto, '{{data_inicio}}', to_char(p_data_inicio, 'DD/MM/YYYY'));
  v_texto := replace(v_texto, '{{data_fim}}', to_char(v_fim, 'DD/MM/YYYY'));
  v_texto := replace(v_texto, '{{valor_total}}', public.reais(v_liq));
  v_texto := replace(v_texto, '{{valor_mensal}}', public.reais(round(v_liq / v_plano.duracao_meses, 2)));
  v_texto := replace(v_texto, '{{desconto}}', public.reais(coalesce(p_desconto, 0)));
  v_texto := replace(v_texto, '{{valor_matricula}}', public.reais(v_plano.taxa_matricula));
  v_texto := replace(v_texto, '{{dia_vencimento}}', p_dia_vencimento::text);
  v_texto := replace(v_texto, '{{regra_trancamento}}', case when v_plano.permite_trancamento
      then 'O CONTRATANTE pode trancar o plano por até ' || v_plano.dias_max_trancamento || ' dias, e a vigência é prorrogada pelo mesmo período.'
      else 'Este plano não permite trancamento.' end);
  v_texto := replace(v_texto, '{{regra_cancelamento}}', case when v_plano.multa_cancelamento_pct > 0
      then 'Em caso de cancelamento antes do fim da vigência, incide multa de ' || trim(to_char(v_plano.multa_cancelamento_pct, 'FM990D##')) || '% sobre o valor restante do contrato.'
      else 'Não há multa por cancelamento.' end);
  v_texto := replace(v_texto, '{{uso_imagem}}', case when v_aluno.autoriza_imagem
      then 'O CONTRATANTE autoriza o uso de sua imagem em materiais da academia.'
      else 'O CONTRATANTE não autoriza o uso de sua imagem.' end);
  v_texto := replace(v_texto, '{{cidade}}', coalesce(v_acad.cidade, '________'));
  v_texto := replace(v_texto, '{{data_hoje}}', to_char(current_date, 'DD/MM/YYYY'));

  insert into public.matriculas (academia_id, aluno_id, plano_id, unidade_id, plano_nome, areas, duracao_meses,
    data_inicio, data_fim, valor_total, desconto, valor_matricula, dia_vencimento, contrato_texto)
  values (v_aluno.academia_id, p_aluno, p_plano, coalesce(p_unidade, v_aluno.unidade_id), v_plano.nome, v_plano.areas,
    v_plano.duracao_meses, p_data_inicio, v_fim, v_plano.valor_total, coalesce(p_desconto, 0), v_plano.taxa_matricula,
    p_dia_vencimento, v_texto)
  returning id into v_id;
  return v_id;
end $$;

create or replace function public.trancar_matricula(p_matricula uuid, p_inicio date, p_fim date, p_motivo text default null)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_m public.matriculas%rowtype;
  v_max int;
  v_permite boolean;
  v_usados int;
begin
  select * into v_m from public.matriculas where id = p_matricula for update;
  if not found then raise exception 'Matrícula não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_m.academia_id);
  if v_m.status <> 'ativa' then raise exception 'Só é possível trancar uma matrícula ativa.' using errcode = '22023'; end if;
  if p_fim < p_inicio or p_inicio < v_m.data_inicio or p_inicio > v_m.data_fim then
    raise exception 'Período de trancamento inválido.' using errcode = '22023';
  end if;
  select permite_trancamento, dias_max_trancamento into v_permite, v_max from public.planos where id = v_m.plano_id;
  if not v_permite then raise exception 'O plano desta matrícula não permite trancamento.' using errcode = '22023'; end if;
  select coalesce(sum(coalesce(fim_real, fim_previsto) - inicio + 1), 0) into v_usados from public.trancamentos where matricula_id = p_matricula;
  if v_usados + (p_fim - p_inicio + 1) > v_max then
    raise exception 'O plano permite até % dias de trancamento; já foram usados %.', v_max, v_usados using errcode = '22023';
  end if;
  insert into public.trancamentos (academia_id, matricula_id, inicio, fim_previsto, motivo)
  values (v_m.academia_id, p_matricula, p_inicio, p_fim, nullif(btrim(coalesce(p_motivo, '')), ''));
  update public.matriculas set status = 'trancada', data_fim = data_fim + (p_fim - p_inicio + 1) where id = p_matricula;
end $$;

create or replace function public.reativar_matricula(p_matricula uuid)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_m public.matriculas%rowtype;
  v_t public.trancamentos%rowtype;
  v_fim date := greatest(current_date - 1, (select inicio from public.trancamentos where matricula_id = p_matricula and fim_real is null order by inicio desc limit 1));
begin
  select * into v_m from public.matriculas where id = p_matricula for update;
  if not found then raise exception 'Matrícula não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_m.academia_id);
  if v_m.status <> 'trancada' then raise exception 'A matrícula não está trancada.' using errcode = '22023'; end if;
  select * into v_t from public.trancamentos where matricula_id = p_matricula and fim_real is null order by inicio desc limit 1 for update;
  if found then
    v_fim := least(v_fim, v_t.fim_previsto);
    -- devolve os dias não usados do trancamento
    update public.matriculas set data_fim = data_fim - (v_t.fim_previsto - v_fim) where id = p_matricula;
    update public.trancamentos set fim_real = v_fim where id = v_t.id;
  end if;
  update public.matriculas set status = 'ativa' where id = p_matricula;
end $$;

create or replace function public.cancelar_matricula(
  p_matricula uuid,
  p_motivo public.motivo_cancelamento,
  p_detalhe text default null,
  p_multa numeric default null
) returns void language plpgsql security definer set search_path = public as $$
declare v_m public.matriculas%rowtype;
begin
  select * into v_m from public.matriculas where id = p_matricula for update;
  if not found then raise exception 'Matrícula não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_m.academia_id);
  if v_m.status = 'cancelada' then raise exception 'Esta matrícula já está cancelada.' using errcode = '22023'; end if;
  if p_multa is not null and p_multa < 0 then raise exception 'Multa inválida.' using errcode = '22023'; end if;
  update public.trancamentos set fim_real = least(fim_previsto, current_date) where matricula_id = p_matricula and fim_real is null;
  update public.matriculas set status = 'cancelada', cancelada_em = now(), motivo_cancelamento = p_motivo,
    detalhe_cancelamento = nullif(btrim(coalesce(p_detalhe, '')), ''), multa_cancelamento = p_multa
  where id = p_matricula;
end $$;

-- Multa sugerida: percentual do plano sobre o valor proporcional aos dias restantes
create or replace function public.multa_sugerida(p_matricula uuid)
returns numeric language sql stable security definer set search_path = public as $$
  select round(
    greatest(m.data_fim - greatest(current_date, m.data_inicio) + 1, 0)::numeric
    / nullif(m.data_fim - m.data_inicio + 1, 0)
    * (m.valor_total - m.desconto) * p.multa_cancelamento_pct / 100, 2)
  from public.matriculas m join public.planos p on p.id = m.plano_id
  where m.id = p_matricula and public.eh_membro(m.academia_id)
$$;

-- Contrato: leitura e assinatura pelo aluno, sem login, pelo link
create or replace function public.ver_contrato(p_token text)
returns table (academia_nome text, aluno_nome text, texto text, assinado_em timestamptz, assinatura_nome text, exige_cpf_responsavel boolean)
language sql stable security definer set search_path = public as $$
  select ac.nome, al.nome, m.contrato_texto, m.contrato_assinado_em, m.assinatura_nome, al.responsavel_cpf is not null
  from public.matriculas m
  join public.alunos al on al.id = m.aluno_id
  join public.academias ac on ac.id = m.academia_id
  where m.contrato_token = p_token and m.status <> 'cancelada'
$$;

create or replace function public.assinar_contrato(p_token text, p_nome text, p_cpf text)
returns timestamptz language plpgsql security definer set search_path = public as $$
declare
  v_m public.matriculas%rowtype;
  v_al public.alunos%rowtype;
  v_cpf text := regexp_replace(coalesce(p_cpf, ''), '\D', '', 'g');
  v_esperado text;
begin
  select * into v_m from public.matriculas where contrato_token = p_token for update;
  if not found or v_m.status = 'cancelada' then raise exception 'Contrato não encontrado.' using errcode = 'P0002'; end if;
  if v_m.contrato_assinado_em is not null then raise exception 'Este contrato já foi assinado.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_nome, ''))) < 5 then raise exception 'Informe o nome completo.' using errcode = '22023'; end if;
  select * into v_al from public.alunos where id = v_m.aluno_id;
  v_esperado := coalesce(v_al.responsavel_cpf, v_al.cpf);
  if v_esperado is null then
    raise exception 'O CPF não está no cadastro. Peça à academia para completar o cadastro antes de assinar.' using errcode = '22023';
  end if;
  if v_cpf <> v_esperado then
    raise exception 'O CPF não confere com o cadastro.' using errcode = '22023';
  end if;
  update public.matriculas set contrato_assinado_em = now(), assinatura_nome = btrim(p_nome), assinatura_cpf = v_cpf
  where id = v_m.id;
  return now();
end $$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
revoke execute on function public.matricular(uuid, uuid, date, int, numeric, uuid) from public, anon;
revoke execute on function public.trancar_matricula(uuid, date, date, text) from public, anon;
revoke execute on function public.reativar_matricula(uuid) from public, anon;
revoke execute on function public.cancelar_matricula(uuid, public.motivo_cancelamento, text, numeric) from public, anon;
revoke execute on function public.multa_sugerida(uuid) from public, anon;
revoke execute on function public.exigir_atendimento(uuid) from public, anon;
grant execute on function public.matricular(uuid, uuid, date, int, numeric, uuid) to authenticated;
grant execute on function public.trancar_matricula(uuid, date, date, text) to authenticated;
grant execute on function public.reativar_matricula(uuid) to authenticated;
grant execute on function public.cancelar_matricula(uuid, public.motivo_cancelamento, text, numeric) to authenticated;
grant execute on function public.multa_sugerida(uuid) to authenticated;
revoke execute on function public.ver_contrato(text) from public;
revoke execute on function public.assinar_contrato(text, text, text) from public;
grant execute on function public.ver_contrato(text) to anon, authenticated;
grant execute on function public.assinar_contrato(text, text, text) to anon, authenticated;
grant execute on function public.contrato_padrao() to authenticated;

grant select, insert, update on public.planos to authenticated;
grant select, insert, update, delete on public.alunos to authenticated;
grant select, insert, update, delete on public.modelos_contrato to authenticated;
grant select on public.matriculas, public.trancamentos to authenticated;
grant select on public.v_alunos to authenticated;
