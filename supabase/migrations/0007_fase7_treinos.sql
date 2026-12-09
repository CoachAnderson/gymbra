-- =============================================================================
-- Gymbra — Fase 7: Avaliação física e treinos
-- Anamnese com PAR-Q, avaliação física com cálculo de gordura e evolução,
-- biblioteca de exercícios, modelos de ficha, ficha do aluno com validade e
-- registro de cargas. Dados de saúde ficam com a equipe técnica.
-- Rode depois de 0001 a 0006.
-- =============================================================================

do $$ begin
  create type public.protocolo_dobras as enum ('pollock3', 'pollock7', 'nenhum');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.nivel_treino as enum ('iniciante', 'intermediario', 'avancado');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.grupo_muscular as enum
    ('peito', 'costas', 'ombros', 'biceps', 'triceps', 'antebraco', 'abdomen', 'lombar',
     'quadriceps', 'posterior', 'gluteos', 'panturrilha', 'corpo_todo', 'cardio', 'mobilidade');
exception when duplicate_object then null; end $$;

-- Quem é da equipe técnica: vê e escreve dados de saúde (a recepção não)
create or replace function public.eh_tecnico(p_academia uuid)
returns boolean language sql stable security definer set search_path = public as $$
  -- coalesce: quem não é da academia recebe falso, nunca nulo
  select coalesce(public.papel_em(p_academia) in ('dono', 'coordenador', 'professor'), false)
$$;

create or replace function public.exigir_tecnico(p_academia uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_tecnico(p_academia) then
    raise exception 'Só a equipe técnica (professor, coordenador ou dono) pode fazer isso.' using errcode = '42501';
  end if;
  if not public.academia_ativa(p_academia) then
    raise exception 'O período de teste terminou. A conta está em modo somente leitura.' using errcode = '42501';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Anamnese e PAR-Q
-- ---------------------------------------------------------------------------
create table if not exists public.anamneses (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  aluno_id      uuid not null references public.alunos (id) on delete cascade,
  data          date not null default current_date,
  -- PAR-Q (as sete perguntas)
  parq1_coracao       boolean not null default false,
  parq2_dor_peito     boolean not null default false,
  parq3_tontura       boolean not null default false,
  parq4_osso_articulacao boolean not null default false,
  parq5_remedio_pressao  boolean not null default false,
  parq6_motivo_medico boolean not null default false,
  parq7_outro         boolean not null default false,
  parq_detalhe  text,
  -- histórico
  pratica_atividade text,
  tempo_parado  text,
  lesoes        text,
  cirurgias     text,
  condicoes     text,                        -- o que o aluno relata de saúde
  medicamentos  text,
  fumante       boolean,
  sono_horas    numeric(3, 1),
  alimentacao   text,
  objetivo      text,
  disponibilidade text,
  observacoes   text,
  feita_por     uuid default auth.uid() references auth.users (id),
  criada_em     timestamptz not null default now()
);
create index if not exists anamneses_aluno_idx on public.anamneses (aluno_id, data desc);

create or replace function public.parq_positivo(a public.anamneses)
returns boolean language sql immutable as $$
  select a.parq1_coracao or a.parq2_dor_peito or a.parq3_tontura or a.parq4_osso_articulacao
      or a.parq5_remedio_pressao or a.parq6_motivo_medico or a.parq7_outro
$$;

-- ---------------------------------------------------------------------------
-- Avaliação física
-- ---------------------------------------------------------------------------
create table if not exists public.avaliacoes (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  aluno_id      uuid not null references public.alunos (id) on delete cascade,
  data          date not null default current_date,
  peso          numeric(5, 2) check (peso > 0 and peso < 400),
  altura_cm     numeric(5, 1) check (altura_cm > 50 and altura_cm < 260),
  -- perímetros em cm
  p_pescoco numeric(5, 1), p_ombro numeric(5, 1), p_torax numeric(5, 1), p_cintura numeric(5, 1),
  p_abdomen numeric(5, 1), p_quadril numeric(5, 1), p_braco_d numeric(5, 1), p_braco_e numeric(5, 1),
  p_coxa_d numeric(5, 1), p_coxa_e numeric(5, 1), p_pant_d numeric(5, 1), p_pant_e numeric(5, 1),
  -- dobras cutâneas em mm
  protocolo public.protocolo_dobras not null default 'nenhum',
  d_triceps numeric(4, 1), d_subescapular numeric(4, 1), d_peitoral numeric(4, 1), d_axilar numeric(4, 1),
  d_suprailiaca numeric(4, 1), d_abdominal numeric(4, 1), d_coxa numeric(4, 1),
  gordura_pct   numeric(5, 2),
  -- saúde e testes
  pa_sistolica int, pa_diastolica int, fc_repouso int,
  flexoes int, abdominais int, flexibilidade_cm numeric(5, 1), vo2 numeric(5, 2),
  observacoes   text,
  proxima_em    date,
  avaliador_id  uuid default auth.uid() references auth.users (id),
  criada_em     timestamptz not null default now()
);
create index if not exists avaliacoes_aluno_idx on public.avaliacoes (aluno_id, data desc);

-- Densidade corporal por Pollock e gordura por Siri
create or replace function public.calcular_gordura(
  p_protocolo public.protocolo_dobras, p_sexo text, p_idade int,
  d_triceps numeric, d_subescapular numeric, d_peitoral numeric, d_axilar numeric,
  d_suprailiaca numeric, d_abdominal numeric, d_coxa numeric
) returns numeric language plpgsql immutable as $$
declare soma numeric; dens numeric; homem boolean;
begin
  if p_protocolo = 'nenhum' or p_idade is null or p_idade <= 0 then return null; end if;
  homem := coalesce(p_sexo, '') <> 'feminino';

  if p_protocolo = 'pollock3' then
    if homem then
      soma := d_peitoral + d_abdominal + d_coxa;
      if soma is null then return null; end if;
      dens := 1.10938 - 0.0008267 * soma + 0.0000016 * soma * soma - 0.0002574 * p_idade;
    else
      soma := d_triceps + d_suprailiaca + d_coxa;
      if soma is null then return null; end if;
      dens := 1.0994921 - 0.0009929 * soma + 0.0000023 * soma * soma - 0.0001392 * p_idade;
    end if;
  else
    soma := d_peitoral + d_axilar + d_triceps + d_subescapular + d_abdominal + d_suprailiaca + d_coxa;
    if soma is null then return null; end if;
    if homem then
      dens := 1.112 - 0.00043499 * soma + 0.00000055 * soma * soma - 0.00028826 * p_idade;
    else
      dens := 1.097 - 0.00046971 * soma + 0.00000056 * soma * soma - 0.00012828 * p_idade;
    end if;
  end if;

  if dens is null or dens <= 0 then return null; end if;
  return round(((4.95 / dens) - 4.5) * 100, 2);   -- Siri
end $$;

-- Preenche a gordura e a data da próxima avaliação
create or replace function public.completar_avaliacao()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_al public.alunos%rowtype; v_idade int;
begin
  select * into v_al from public.alunos where id = new.aluno_id;
  v_idade := case when v_al.data_nascimento is null then null
                  else extract(year from age(new.data, v_al.data_nascimento))::int end;
  if new.gordura_pct is null then
    new.gordura_pct := public.calcular_gordura(new.protocolo, v_al.sexo, v_idade,
      new.d_triceps, new.d_subescapular, new.d_peitoral, new.d_axilar, new.d_suprailiaca, new.d_abdominal, new.d_coxa);
  end if;
  if new.proxima_em is null then new.proxima_em := new.data + 90; end if;
  return new;
end $$;
drop trigger if exists avaliacao_completar on public.avaliacoes;
create trigger avaliacao_completar before insert or update on public.avaliacoes
for each row execute function public.completar_avaliacao();

-- Cada avaliação com o IMC, a classificação e o que mudou desde a anterior
create or replace view public.v_avaliacoes with (security_invoker = true) as
select a.*,
  al.nome as aluno_nome,
  pf.nome as avaliador_nome,
  case when a.peso is not null and a.altura_cm is not null
       then round(a.peso / power(a.altura_cm / 100, 2), 2) end as imc,
  case when a.peso is not null and a.altura_cm is not null then
    case
      when a.peso / power(a.altura_cm / 100, 2) < 18.5 then 'Abaixo do peso'
      when a.peso / power(a.altura_cm / 100, 2) < 25 then 'Peso normal'
      when a.peso / power(a.altura_cm / 100, 2) < 30 then 'Sobrepeso'
      when a.peso / power(a.altura_cm / 100, 2) < 35 then 'Obesidade grau 1'
      when a.peso / power(a.altura_cm / 100, 2) < 40 then 'Obesidade grau 2'
      else 'Obesidade grau 3' end
  end as imc_classificacao,
  case when a.gordura_pct is not null and a.peso is not null
       then round(a.peso * a.gordura_pct / 100, 2) end as massa_gorda,
  case when a.gordura_pct is not null and a.peso is not null
       then round(a.peso * (100 - a.gordura_pct) / 100, 2) end as massa_magra,
  ant.data as anterior_data,
  round(a.peso - ant.peso, 2) as dif_peso,
  round(a.gordura_pct - ant.gordura_pct, 2) as dif_gordura,
  round(a.p_cintura - ant.p_cintura, 1) as dif_cintura
from public.avaliacoes a
join public.alunos al on al.id = a.aluno_id
left join public.perfis pf on pf.id = a.avaliador_id
left join lateral (
  select * from public.avaliacoes x where x.aluno_id = a.aluno_id and x.data < a.data order by x.data desc limit 1
) ant on true;

-- ---------------------------------------------------------------------------
-- Biblioteca de exercícios
-- ---------------------------------------------------------------------------
create table if not exists public.exercicios (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  nome        text not null check (length(btrim(nome)) >= 2),
  grupo       public.grupo_muscular not null,
  equipamento text,
  instrucoes  text,
  video_url   text,
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now()
);
create unique index if not exists exercicios_nome_idx on public.exercicios (academia_id, lower(nome));
create index if not exists exercicios_grupo_idx on public.exercicios (academia_id, grupo) where ativo;

create or replace function public.semear_exercicios(p_academia uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  perform public.exigir_tecnico(p_academia);
  insert into public.exercicios (academia_id, nome, grupo, equipamento)
  select p_academia, x.nome, x.grupo::public.grupo_muscular, x.equipamento
  from (values
    ('Supino reto', 'peito', 'Barra'), ('Supino inclinado', 'peito', 'Halteres'), ('Supino declinado', 'peito', 'Barra'),
    ('Crucifixo', 'peito', 'Halteres'), ('Crossover', 'peito', 'Polia'), ('Peck deck', 'peito', 'Máquina'),
    ('Flexão de braço', 'peito', 'Peso do corpo'),
    ('Puxada frente', 'costas', 'Polia alta'), ('Puxada atrás', 'costas', 'Polia alta'), ('Remada curvada', 'costas', 'Barra'),
    ('Remada unilateral', 'costas', 'Halter'), ('Remada baixa', 'costas', 'Polia'), ('Barra fixa', 'costas', 'Peso do corpo'),
    ('Pullover', 'costas', 'Halter'),
    ('Desenvolvimento', 'ombros', 'Halteres'), ('Desenvolvimento militar', 'ombros', 'Barra'), ('Elevação lateral', 'ombros', 'Halteres'),
    ('Elevação frontal', 'ombros', 'Halteres'), ('Crucifixo inverso', 'ombros', 'Halteres'), ('Encolhimento', 'ombros', 'Halteres'),
    ('Rosca direta', 'biceps', 'Barra'), ('Rosca alternada', 'biceps', 'Halteres'), ('Rosca martelo', 'biceps', 'Halteres'),
    ('Rosca scott', 'biceps', 'Banco scott'), ('Rosca concentrada', 'biceps', 'Halter'),
    ('Tríceps pulley', 'triceps', 'Polia'), ('Tríceps corda', 'triceps', 'Polia'), ('Tríceps testa', 'triceps', 'Barra W'),
    ('Tríceps banco', 'triceps', 'Peso do corpo'), ('Tríceps francês', 'triceps', 'Halter'),
    ('Rosca punho', 'antebraco', 'Barra'),
    ('Agachamento livre', 'quadriceps', 'Barra'), ('Agachamento no smith', 'quadriceps', 'Smith'), ('Leg press', 'quadriceps', 'Máquina'),
    ('Cadeira extensora', 'quadriceps', 'Máquina'), ('Afundo', 'quadriceps', 'Halteres'), ('Agachamento búlgaro', 'quadriceps', 'Halteres'),
    ('Hack machine', 'quadriceps', 'Máquina'),
    ('Mesa flexora', 'posterior', 'Máquina'), ('Cadeira flexora', 'posterior', 'Máquina'), ('Stiff', 'posterior', 'Barra'),
    ('Levantamento terra', 'posterior', 'Barra'),
    ('Elevação pélvica', 'gluteos', 'Barra'), ('Glúteo na polia', 'gluteos', 'Polia'), ('Cadeira abdutora', 'gluteos', 'Máquina'),
    ('Panturrilha em pé', 'panturrilha', 'Máquina'), ('Panturrilha sentado', 'panturrilha', 'Máquina'),
    ('Abdominal supra', 'abdomen', 'Peso do corpo'), ('Abdominal infra', 'abdomen', 'Peso do corpo'), ('Prancha', 'abdomen', 'Peso do corpo'),
    ('Abdominal oblíquo', 'abdomen', 'Peso do corpo'), ('Elevação de pernas', 'abdomen', 'Barra fixa'),
    ('Hiperextensão lombar', 'lombar', 'Banco romano'),
    ('Esteira', 'cardio', 'Esteira'), ('Bicicleta ergométrica', 'cardio', 'Bike'), ('Elíptico', 'cardio', 'Elíptico'),
    ('Escada', 'cardio', 'Escada'), ('Corda naval', 'cardio', 'Corda'), ('Remo ergômetro', 'cardio', 'Remo'),
    ('Alongamento de posterior', 'mobilidade', 'Peso do corpo'), ('Mobilidade de ombro', 'mobilidade', 'Elástico'),
    ('Mobilidade de quadril', 'mobilidade', 'Peso do corpo'), ('Agachamento com peso do corpo', 'corpo_todo', 'Peso do corpo'),
    ('Burpee', 'corpo_todo', 'Peso do corpo'), ('Kettlebell swing', 'corpo_todo', 'Kettlebell')
  ) as x(nome, grupo, equipamento)
  on conflict do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- Fichas de treino
-- ---------------------------------------------------------------------------
create table if not exists public.modelos_treino (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  nome        text not null check (length(btrim(nome)) >= 2),
  objetivo    text,
  nivel       public.nivel_treino not null default 'iniciante',
  dias        text[] not null default '{A}',
  observacoes text,
  ativo       boolean not null default true,
  criado_em   timestamptz not null default now()
);

create table if not exists public.fichas (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  aluno_id    uuid not null references public.alunos (id) on delete cascade,
  modelo_id   uuid references public.modelos_treino (id) on delete set null,
  nome        text not null default 'Treino',
  objetivo    text,
  nivel       public.nivel_treino not null default 'iniciante',
  dias        text[] not null default '{A}',
  inicio      date not null default current_date,
  validade    date not null,
  professor_id uuid default auth.uid() references auth.users (id),
  observacoes text,
  ativa       boolean not null default true,
  criada_em   timestamptz not null default now()
);
create index if not exists fichas_aluno_idx on public.fichas (aluno_id, ativa, validade desc);

create table if not exists public.ficha_itens (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references public.academias (id) on delete cascade,
  ficha_id     uuid references public.fichas (id) on delete cascade,
  modelo_id    uuid references public.modelos_treino (id) on delete cascade,
  dia          text not null default 'A',
  ordem        int not null default 1,
  exercicio_id uuid references public.exercicios (id) on delete set null,
  nome         text not null,
  series       int not null default 3 check (series between 1 and 20),
  repeticoes   text not null default '12',
  carga        text,
  descanso_seg int,
  metodo       text,
  observacao   text,
  check (ficha_id is not null or modelo_id is not null)
);
create index if not exists ficha_itens_idx on public.ficha_itens (ficha_id, dia, ordem);
create index if not exists modelo_itens_idx on public.ficha_itens (modelo_id, dia, ordem);

create table if not exists public.execucoes (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  aluno_id    uuid not null references public.alunos (id) on delete cascade,
  item_id     uuid not null references public.ficha_itens (id) on delete cascade,
  data        date not null default current_date,
  series      int,
  repeticoes  text,
  carga       numeric(6, 2),
  observacao  text,
  criada_em   timestamptz not null default now()
);
create index if not exists execucoes_idx on public.execucoes (aluno_id, item_id, data desc);

create or replace view public.v_fichas with (security_invoker = true) as
select f.*,
  al.nome as aluno_nome,
  pf.nome as professor_nome,
  (select count(*) from public.ficha_itens i where i.ficha_id = f.id) as exercicios,
  (f.validade < current_date) as vencida,
  (f.validade - current_date) as dias_para_vencer
from public.fichas f
join public.alunos al on al.id = f.aluno_id
left join public.perfis pf on pf.id = f.professor_id;

-- ---------------------------------------------------------------------------
-- Regras de segurança
-- Dados de saúde (anamnese e avaliação) só para a equipe técnica.
-- ---------------------------------------------------------------------------
alter table public.anamneses      enable row level security;
alter table public.avaliacoes     enable row level security;
alter table public.exercicios     enable row level security;
alter table public.modelos_treino enable row level security;
alter table public.fichas         enable row level security;
alter table public.ficha_itens    enable row level security;
alter table public.execucoes      enable row level security;

drop policy if exists anamneses_leitura on public.anamneses;
create policy anamneses_leitura on public.anamneses for select to authenticated using (public.eh_tecnico(academia_id));
drop policy if exists anamneses_escrita on public.anamneses;
create policy anamneses_escrita on public.anamneses for insert to authenticated
  with check (public.eh_tecnico(academia_id) and public.academia_ativa(academia_id));
drop policy if exists anamneses_edicao on public.anamneses;
create policy anamneses_edicao on public.anamneses for update to authenticated
  using (public.eh_tecnico(academia_id) and public.academia_ativa(academia_id))
  with check (public.eh_tecnico(academia_id));

drop policy if exists avaliacoes_leitura on public.avaliacoes;
create policy avaliacoes_leitura on public.avaliacoes for select to authenticated using (public.eh_tecnico(academia_id));
drop policy if exists avaliacoes_escrita on public.avaliacoes;
create policy avaliacoes_escrita on public.avaliacoes for insert to authenticated
  with check (public.eh_tecnico(academia_id) and public.academia_ativa(academia_id));
drop policy if exists avaliacoes_edicao on public.avaliacoes;
create policy avaliacoes_edicao on public.avaliacoes for update to authenticated
  using (public.eh_tecnico(academia_id) and public.academia_ativa(academia_id))
  with check (public.eh_tecnico(academia_id));
drop policy if exists avaliacoes_remocao on public.avaliacoes;
create policy avaliacoes_remocao on public.avaliacoes for delete to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id));

-- Exercícios, modelos e fichas: a equipe inteira lê; a técnica escreve
drop policy if exists exercicios_leitura on public.exercicios;
create policy exercicios_leitura on public.exercicios for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists exercicios_escrita on public.exercicios;
create policy exercicios_escrita on public.exercicios for all to authenticated
  using (public.eh_tecnico(academia_id) and public.academia_ativa(academia_id))
  with check (public.eh_tecnico(academia_id));

drop policy if exists modelos_leitura on public.modelos_treino;
create policy modelos_leitura on public.modelos_treino for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists modelos_escrita on public.modelos_treino;
create policy modelos_escrita on public.modelos_treino for all to authenticated
  using (public.eh_tecnico(academia_id) and public.academia_ativa(academia_id))
  with check (public.eh_tecnico(academia_id));

drop policy if exists fichas_leitura on public.fichas;
create policy fichas_leitura on public.fichas for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists fichas_escrita on public.fichas;
create policy fichas_escrita on public.fichas for all to authenticated
  using (public.eh_tecnico(academia_id) and public.academia_ativa(academia_id))
  with check (public.eh_tecnico(academia_id));

drop policy if exists itens_leitura on public.ficha_itens;
create policy itens_leitura on public.ficha_itens for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists itens_escrita on public.ficha_itens;
create policy itens_escrita on public.ficha_itens for all to authenticated
  using (public.eh_tecnico(academia_id) and public.academia_ativa(academia_id))
  with check (public.eh_tecnico(academia_id));

drop policy if exists execucoes_leitura on public.execucoes;
create policy execucoes_leitura on public.execucoes for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists execucoes_escrita on public.execucoes;
create policy execucoes_escrita on public.execucoes for insert to authenticated
  with check (public.eh_tecnico(academia_id) and public.academia_ativa(academia_id));

-- ---------------------------------------------------------------------------
-- Montagem de ficha
-- ---------------------------------------------------------------------------
-- Cria a ficha do aluno a partir de um modelo e desativa a anterior
create or replace function public.aplicar_modelo(
  p_aluno uuid, p_modelo uuid, p_dias_validade int default 90, p_inicio date default current_date
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_al public.alunos%rowtype; v_m public.modelos_treino%rowtype; v_id uuid;
begin
  select * into v_al from public.alunos where id = p_aluno;
  if not found then raise exception 'Aluno não encontrado.' using errcode = 'P0002'; end if;
  perform public.exigir_tecnico(v_al.academia_id);
  select * into v_m from public.modelos_treino where id = p_modelo and academia_id = v_al.academia_id;
  if not found then raise exception 'Modelo de treino não encontrado.' using errcode = 'P0002'; end if;
  if p_dias_validade < 7 or p_dias_validade > 365 then raise exception 'A validade deve ficar entre 7 e 365 dias.' using errcode = '22023'; end if;

  update public.fichas set ativa = false where aluno_id = p_aluno and ativa;
  insert into public.fichas (academia_id, aluno_id, modelo_id, nome, objetivo, nivel, dias, inicio, validade, observacoes)
  values (v_al.academia_id, p_aluno, p_modelo, v_m.nome, coalesce(v_m.objetivo, v_al.objetivo), v_m.nivel, v_m.dias,
    p_inicio, p_inicio + p_dias_validade, v_m.observacoes)
  returning id into v_id;

  insert into public.ficha_itens (academia_id, ficha_id, dia, ordem, exercicio_id, nome, series, repeticoes, carga, descanso_seg, metodo, observacao)
  select v_al.academia_id, v_id, i.dia, i.ordem, i.exercicio_id, i.nome, i.series, i.repeticoes, i.carga, i.descanso_seg, i.metodo, i.observacao
  from public.ficha_itens i where i.modelo_id = p_modelo;
  return v_id;
end $$;

-- Renova a ficha atual por mais N dias, copiando os exercícios e as cargas
create or replace function public.renovar_ficha(p_ficha uuid, p_dias int default 90)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_f public.fichas%rowtype; v_id uuid;
begin
  select * into v_f from public.fichas where id = p_ficha;
  if not found then raise exception 'Ficha não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_tecnico(v_f.academia_id);
  update public.fichas set ativa = false where aluno_id = v_f.aluno_id and ativa;
  insert into public.fichas (academia_id, aluno_id, modelo_id, nome, objetivo, nivel, dias, inicio, validade, observacoes)
  values (v_f.academia_id, v_f.aluno_id, v_f.modelo_id, v_f.nome, v_f.objetivo, v_f.nivel, v_f.dias,
    current_date, current_date + p_dias, v_f.observacoes)
  returning id into v_id;
  insert into public.ficha_itens (academia_id, ficha_id, dia, ordem, exercicio_id, nome, series, repeticoes, carga, descanso_seg, metodo, observacao)
  select v_f.academia_id, v_id, i.dia, i.ordem, i.exercicio_id, i.nome, i.series, i.repeticoes, i.carga, i.descanso_seg, i.metodo, i.observacao
  from public.ficha_itens i where i.ficha_id = p_ficha;
  return v_id;
end $$;

-- Salva a ficha montada na tela de uma vez só
-- p_itens: [{"dia":"A","ordem":1,"exercicio":uuid,"nome":"Supino","series":3,"repeticoes":"12","carga":"20 kg","descanso":60,"metodo":null,"observacao":null}]
create or replace function public.salvar_itens_ficha(p_ficha uuid, p_itens jsonb)
returns int language plpgsql security definer set search_path = public as $$
declare v_f public.fichas%rowtype; v_n int;
begin
  select * into v_f from public.fichas where id = p_ficha;
  if not found then raise exception 'Ficha não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_tecnico(v_f.academia_id);
  if jsonb_typeof(p_itens) <> 'array' then raise exception 'Lista de exercícios inválida.' using errcode = '22023'; end if;

  delete from public.ficha_itens where ficha_id = p_ficha;
  insert into public.ficha_itens (academia_id, ficha_id, dia, ordem, exercicio_id, nome, series, repeticoes, carga, descanso_seg, metodo, observacao)
  select v_f.academia_id, p_ficha,
    coalesce(x->>'dia', 'A'),
    coalesce((x->>'ordem')::int, 1),
    nullif(x->>'exercicio', '')::uuid,
    x->>'nome',
    coalesce((x->>'series')::int, 3),
    coalesce(nullif(x->>'repeticoes', ''), '12'),
    nullif(x->>'carga', ''),
    nullif(x->>'descanso', '')::int,
    nullif(x->>'metodo', ''),
    nullif(x->>'observacao', '')
  from jsonb_array_elements(p_itens) x
  where length(btrim(coalesce(x->>'nome', ''))) > 0;
  get diagnostics v_n = row_count;
  update public.fichas set dias = coalesce((select array_agg(distinct dia order by dia) from public.ficha_itens where ficha_id = p_ficha), '{A}')
  where id = p_ficha;
  return v_n;
end $$;

create or replace function public.criar_ficha(
  p_aluno uuid, p_nome text default 'Treino', p_nivel public.nivel_treino default 'iniciante',
  p_dias_validade int default 90, p_objetivo text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_al public.alunos%rowtype; v_id uuid;
begin
  select * into v_al from public.alunos where id = p_aluno;
  if not found then raise exception 'Aluno não encontrado.' using errcode = 'P0002'; end if;
  perform public.exigir_tecnico(v_al.academia_id);
  if p_dias_validade < 7 or p_dias_validade > 365 then raise exception 'A validade deve ficar entre 7 e 365 dias.' using errcode = '22023'; end if;
  update public.fichas set ativa = false where aluno_id = p_aluno and ativa;
  insert into public.fichas (academia_id, aluno_id, nome, objetivo, nivel, inicio, validade)
  values (v_al.academia_id, p_aluno, coalesce(nullif(btrim(p_nome), ''), 'Treino'), coalesce(p_objetivo, v_al.objetivo),
    p_nivel, current_date, current_date + p_dias_validade)
  returning id into v_id;
  return v_id;
end $$;

-- Registro de carga feito pelo professor ao lado do aluno
create or replace function public.registrar_carga(p_item uuid, p_carga numeric, p_series int default null, p_repeticoes text default null, p_observacao text default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_i record; v_id uuid;
begin
  select i.*, f.aluno_id as aluno from public.ficha_itens i join public.fichas f on f.id = i.ficha_id where i.id = p_item into v_i;
  if v_i is null then raise exception 'Exercício não encontrado na ficha.' using errcode = 'P0002'; end if;
  perform public.exigir_tecnico(v_i.academia_id);
  insert into public.execucoes (academia_id, aluno_id, item_id, carga, series, repeticoes, observacao)
  values (v_i.academia_id, v_i.aluno, p_item, p_carga, p_series, p_repeticoes, p_observacao)
  returning id into v_id;
  update public.ficha_itens set carga = coalesce(public.quantidade_texto(p_carga) || ' kg', carga) where id = p_item;
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Pendências técnicas: quem precisa de atenção do professor
-- (datas apenas, sem dado de saúde: a recepção também pode ver)
-- ---------------------------------------------------------------------------
create or replace view public.v_pendencias_tecnicas with (security_invoker = true) as
select al.id as aluno_id, al.academia_id, al.nome, al.telefone, al.objetivo,
  m.data_fim as plano_ate,
  av.data as ultima_avaliacao,
  av.proxima_em as avaliacao_prevista,
  (av.id is null) as sem_avaliacao,
  (av.proxima_em is not null and av.proxima_em < current_date) as avaliacao_vencida,
  fi.validade as ficha_ate,
  (fi.id is null) as sem_ficha,
  (fi.validade is not null and fi.validade < current_date) as ficha_vencida,
  an.data as ultima_anamnese,
  (an.id is null) as sem_anamnese,
  (al.liberacao_medica_ate is not null and al.liberacao_medica_ate < current_date) as liberacao_vencida
from public.alunos al
join public.matriculas m on m.aluno_id = al.id and m.status = 'ativa' and m.data_fim >= current_date
left join lateral (select * from public.avaliacoes x where x.aluno_id = al.id order by x.data desc limit 1) av on true
left join lateral (select * from public.fichas x where x.aluno_id = al.id and x.ativa order by x.validade desc limit 1) fi on true
left join lateral (select * from public.anamneses x where x.aluno_id = al.id order by x.data desc limit 1) an on true;

create or replace function public.resumo_tecnico(p_academia uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.eh_membro(p_academia) then raise exception 'Sem acesso a esta academia.' using errcode = '42501'; end if;
  select jsonb_build_object(
    'alunos_ativos', count(*),
    'sem_avaliacao', count(*) filter (where sem_avaliacao),
    'avaliacao_vencida', count(*) filter (where avaliacao_vencida),
    'sem_ficha', count(*) filter (where sem_ficha),
    'ficha_vencida', count(*) filter (where ficha_vencida),
    'sem_anamnese', count(*) filter (where sem_anamnese),
    'liberacao_vencida', count(*) filter (where liberacao_vencida)
  ) into v
  from public.v_pendencias_tecnicas where academia_id = p_academia;
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- Correção da Fase 1: sem o coalesce, quem não é da academia recebia nulo em vez
-- de falso e a checagem não barrava. Repetido aqui para quem já instalou antes.
-- ---------------------------------------------------------------------------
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
  if not coalesce(v_meu = 'dono' or (v_meu = 'coordenador' and v_alvo in ('professor', 'recepcao')), false) then
    raise exception 'Você não tem permissão para remover este membro.' using errcode = '42501';
  end if;
  if v_alvo = 'dono' and
     (select count(*) from public.membros where academia_id = p_academia and papel = 'dono' and ativo) = 1 then
    raise exception 'A academia precisa de pelo menos um dono.' using errcode = '22023';
  end if;
  delete from public.membros where academia_id = p_academia and usuario_id = p_usuario;
end $$;
revoke execute on function public.remover_membro(uuid, uuid) from public, anon;
grant execute on function public.remover_membro(uuid, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
revoke execute on function public.eh_tecnico(uuid), public.exigir_tecnico(uuid) from public, anon;
revoke execute on function public.semear_exercicios(uuid) from public, anon;
revoke execute on function public.aplicar_modelo(uuid, uuid, int, date) from public, anon;
revoke execute on function public.renovar_ficha(uuid, int) from public, anon;
revoke execute on function public.salvar_itens_ficha(uuid, jsonb) from public, anon;
revoke execute on function public.criar_ficha(uuid, text, public.nivel_treino, int, text) from public, anon;
revoke execute on function public.registrar_carga(uuid, numeric, int, text, text) from public, anon;
revoke execute on function public.resumo_tecnico(uuid) from public, anon;
revoke execute on function public.calcular_gordura(public.protocolo_dobras, text, int, numeric, numeric, numeric, numeric, numeric, numeric, numeric) from public, anon;

grant execute on function public.eh_tecnico(uuid) to authenticated;
grant execute on function public.semear_exercicios(uuid) to authenticated;
grant execute on function public.aplicar_modelo(uuid, uuid, int, date) to authenticated;
grant execute on function public.renovar_ficha(uuid, int) to authenticated;
grant execute on function public.salvar_itens_ficha(uuid, jsonb) to authenticated;
grant execute on function public.criar_ficha(uuid, text, public.nivel_treino, int, text) to authenticated;
grant execute on function public.registrar_carga(uuid, numeric, int, text, text) to authenticated;
grant execute on function public.resumo_tecnico(uuid) to authenticated;
grant execute on function public.calcular_gordura(public.protocolo_dobras, text, int, numeric, numeric, numeric, numeric, numeric, numeric, numeric) to authenticated;

grant select, insert, update on public.anamneses, public.avaliacoes to authenticated;
grant delete on public.avaliacoes to authenticated;
grant select, insert, update, delete on public.exercicios, public.modelos_treino, public.fichas, public.ficha_itens to authenticated;
grant select, insert on public.execucoes to authenticated;
grant select on public.v_avaliacoes, public.v_fichas, public.v_pendencias_tecnicas to authenticated;
grant all on public.anamneses, public.avaliacoes, public.exercicios, public.modelos_treino, public.fichas, public.ficha_itens, public.execucoes to service_role;
