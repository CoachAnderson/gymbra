-- =============================================================================
-- Gymbra — importar os dados do sistema antigo
-- A academia sobe a planilha que exportou do sistema que usa hoje, confere o
-- que o Gymbra entendeu, importa e, se algo sair errado, desfaz.
-- Rode depois de 0001 a 0017.
-- =============================================================================

do $$ begin
  create type public.tipo_importacao as enum ('alunos', 'cobrancas', 'planos');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.status_importacao as enum ('rascunho', 'conferida', 'aplicada', 'desfeita');
exception when duplicate_object then null; end $$;

create table if not exists public.importacoes (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  tipo          public.tipo_importacao not null,
  arquivo       text,
  origem        text,                       -- de qual sistema veio, só para o histórico
  mapeamento    jsonb not null default '{}'::jsonb,
  -- o que fazer quando o aluno já existe
  repetidos     text not null default 'ignorar' check (repetidos in ('ignorar', 'completar')),
  criar_planos  boolean not null default true,
  -- a coluna "valor" da planilha é a mensalidade ou o total do plano?
  valor_mensal  boolean not null default true,
  gerar_cobrancas boolean not null default false,
  status        public.status_importacao not null default 'rascunho',
  total         integer not null default 0,
  prontas       integer not null default 0,
  com_erro      integer not null default 0,
  repetidas     integer not null default 0,
  criadas       integer not null default 0,
  completadas   integer not null default 0,
  criado_por    uuid references auth.users (id) on delete set null,
  criado_em     timestamptz not null default now(),
  aplicada_em   timestamptz,
  desfeita_em   timestamptz
);
create index if not exists importacoes_idx on public.importacoes (academia_id, criado_em desc);

create table if not exists public.linhas_importacao (
  id            uuid primary key default gen_random_uuid(),
  importacao_id uuid not null references public.importacoes (id) on delete cascade,
  linha         integer not null,
  dados         jsonb not null,
  situacao      text not null default 'nova'
                  check (situacao in ('nova', 'pronta', 'erro', 'repetida', 'criada', 'completada')),
  aviso         text,
  aluno_id      uuid references public.alunos (id) on delete set null,
  unique (importacao_id, linha)
);
create index if not exists linhas_importacao_idx on public.linhas_importacao (importacao_id, linha);

-- marca de origem, para saber o que veio de cada lote e poder desfazer
alter table public.importacoes add column if not exists valor_mensal boolean not null default true;

alter table public.alunos     add column if not exists importacao_id uuid references public.importacoes (id) on delete set null;
alter table public.planos     add column if not exists importacao_id uuid references public.importacoes (id) on delete set null;
alter table public.matriculas add column if not exists importacao_id uuid references public.importacoes (id) on delete set null;
alter table public.cobrancas  add column if not exists importacao_id uuid references public.importacoes (id) on delete set null;
create index if not exists alunos_importacao_idx     on public.alunos (importacao_id)     where importacao_id is not null;
create index if not exists matriculas_importacao_idx on public.matriculas (importacao_id) where importacao_id is not null;
create index if not exists cobrancas_importacao_idx  on public.cobrancas (importacao_id)  where importacao_id is not null;
create index if not exists planos_importacao_idx     on public.planos (importacao_id)     where importacao_id is not null;

-- ---------------------------------------------------------------------------
-- Leitura tolerante: a planilha de cada sistema vem de um jeito
-- ---------------------------------------------------------------------------
create or replace function public.so_digitos(p text)
returns text language sql immutable as $$
  select regexp_replace(coalesce(p, ''), '[^0-9]', '', 'g')
$$;

-- "1.234,56", "1234.56", "R$ 119,90" e "119" viram número
create or replace function public.ler_dinheiro(p text)
returns numeric language plpgsql immutable as $$
declare v text;
begin
  v := btrim(coalesce(p, ''));
  if v = '' then return null; end if;
  v := regexp_replace(v, '[^0-9,.-]', '', 'g');
  if v = '' then return null; end if;
  -- vírgula como decimal (padrão brasileiro)
  if position(',' in v) > 0 then
    v := replace(replace(v, '.', ''), ',', '.');
  elsif length(v) - length(replace(v, '.', '')) > 1 then
    -- mais de um ponto: são separadores de milhar
    v := replace(v, '.', '');
  end if;
  begin
    return v::numeric;
  exception when others then
    return null;
  end;
end $$;

-- "31/12/2026", "2026-12-31", "31-12-2026" e "31.12.2026" viram data
create or replace function public.ler_data(p text)
returns date language plpgsql immutable as $$
declare v text; d integer; m integer; a integer; partes text[];
begin
  v := btrim(coalesce(p, ''));
  if v = '' then return null; end if;
  v := split_part(v, ' ', 1);                    -- descarta a hora, se vier junto
  if v ~ '^\d{4}-\d{1,2}-\d{1,2}$' then
    begin return v::date; exception when others then return null; end;
  end if;
  partes := regexp_split_to_array(v, '[/.-]');
  if array_length(partes, 1) <> 3 then return null; end if;
  begin
    d := partes[1]::integer; m := partes[2]::integer; a := partes[3]::integer;
  exception when others then return null;
  end;
  if a < 100 then a := a + 2000; end if;         -- "26" vira 2026
  if m < 1 or m > 12 or d < 1 or d > 31 then return null; end if;
  begin
    return make_date(a, m, d);
  exception when others then return null;
  end;
end $$;

create or replace function public.cpf_ok(p text)
returns boolean language plpgsql immutable as $$
declare v text; s integer; i integer; d1 integer; d2 integer;
begin
  v := public.so_digitos(p);
  if length(v) <> 11 then return false; end if;
  if v ~ '^(\d)\1{10}$' then return false; end if;     -- 111.111.111-11 e afins
  s := 0;
  for i in 1..9 loop s := s + substr(v, i, 1)::integer * (11 - i); end loop;
  d1 := 11 - (s % 11); if d1 >= 10 then d1 := 0; end if;
  s := 0;
  for i in 1..10 loop s := s + substr(v, i, 1)::integer * (12 - i); end loop;
  d2 := 11 - (s % 11); if d2 >= 10 then d2 := 0; end if;
  return d1 = substr(v, 10, 1)::integer and d2 = substr(v, 11, 1)::integer;
end $$;

-- "ativo", "Ativa", "ATIVO" e "1" dizem a mesma coisa
create or replace function public.ler_sim(p text)
returns boolean language sql immutable as $$
  select lower(btrim(coalesce(p, ''))) in ('sim', 's', 'true', 'ativo', 'ativa', 'verdadeiro', '1', 'x')
$$;

-- 17265.6 vira "17.265,60", do jeito que se lê aqui
create or replace function public.em_reais(p numeric)
returns text language sql immutable as $$
  select translate(to_char(coalesce(p, 0), 'FM999G999G999G990D00'), '.,', ',.')
$$;

create or replace function public.ler_texto(p jsonb, p_chave text)
returns text language sql immutable as $$
  select nullif(btrim(coalesce(p ->> p_chave, '')), '')
$$;

-- ---------------------------------------------------------------------------
-- O lote
-- ---------------------------------------------------------------------------
drop function if exists public.abrir_importacao(uuid, public.tipo_importacao, text, text, jsonb, text, boolean, boolean);
create or replace function public.abrir_importacao(
  p_academia uuid, p_tipo public.tipo_importacao, p_arquivo text default null,
  p_origem text default null, p_mapeamento jsonb default '{}'::jsonb,
  p_repetidos text default 'ignorar', p_criar_planos boolean default true,
  p_gerar_cobrancas boolean default false, p_valor_mensal boolean default true
) returns public.importacoes language plpgsql security definer set search_path = public as $$
declare v_i public.importacoes;
begin
  perform public.exigir_gestao(p_academia);
  if p_repetidos not in ('ignorar', 'completar') then
    raise exception 'Diga o que fazer com quem já está cadastrado.' using errcode = '22023';
  end if;
  insert into public.importacoes
    (academia_id, tipo, arquivo, origem, mapeamento, repetidos, criar_planos, gerar_cobrancas,
     valor_mensal, criado_por)
  values (p_academia, p_tipo, nullif(btrim(coalesce(p_arquivo, '')), ''),
          nullif(btrim(coalesce(p_origem, '')), ''), coalesce(p_mapeamento, '{}'::jsonb),
          p_repetidos, p_criar_planos, p_gerar_cobrancas, p_valor_mensal, auth.uid())
  returning * into v_i;
  return v_i;
end $$;

-- As linhas chegam em blocos, para a planilha grande não estourar o pedido
create or replace function public.enviar_linhas(p_importacao uuid, p_linhas jsonb)
returns integer language plpgsql security definer set search_path = public as $$
declare v_i public.importacoes; v_n integer;
begin
  select * into v_i from public.importacoes where id = p_importacao;
  if v_i.id is null then
    raise exception 'Importação não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_i.academia_id);
  if v_i.status <> 'rascunho' then
    raise exception 'Esta importação já foi conferida. Comece outra.' using errcode = '22023';
  end if;
  if jsonb_typeof(p_linhas) <> 'array' then
    raise exception 'Mande as linhas em uma lista.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_linhas) > 2000 then
    raise exception 'Mande no máximo 2000 linhas por vez.' using errcode = '22023';
  end if;
  insert into public.linhas_importacao (importacao_id, linha, dados)
  select p_importacao,
         coalesce((x.valor ->> '_linha')::integer, v_i.total + x.ordem::integer),
         x.valor - '_linha'
    from (select valor, row_number() over () as ordem
            from jsonb_array_elements(p_linhas) as valor) x
  on conflict (importacao_id, linha) do update set dados = excluded.dados, situacao = 'nova', aviso = null;
  get diagnostics v_n = row_count;
  update public.importacoes i
     set total = (select count(*) from public.linhas_importacao l where l.importacao_id = p_importacao)
   where i.id = p_importacao;
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- Conferir: diz o que vai acontecer, sem gravar nada no cadastro
-- ---------------------------------------------------------------------------
create or replace function public.conferir_importacao(p_importacao uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_i public.importacoes; v_l record; v_d jsonb;
  v_nome text; v_cpf text; v_email text; v_nasc date; v_valor numeric;
  v_sit text; v_aviso text; v_aluno uuid; v_plano text; v_venc date;
  v_prontas integer := 0; v_erro integer := 0; v_rep integer := 0; v_meses integer;
  v_vistos text[] := '{}';
  v_chave text;
begin
  select * into v_i from public.importacoes where id = p_importacao;
  if v_i.id is null then
    raise exception 'Importação não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_i.academia_id);
  if v_i.status in ('aplicada', 'desfeita') then
    raise exception 'Esta importação já foi aplicada.' using errcode = '22023';
  end if;

  for v_l in select * from public.linhas_importacao where importacao_id = p_importacao order by linha loop
    v_d := v_l.dados; v_sit := 'pronta'; v_aviso := null; v_aluno := null;

    if v_i.tipo = 'alunos' then
      v_nome  := public.ler_texto(v_d, 'nome');
      v_cpf   := public.so_digitos(public.ler_texto(v_d, 'cpf'));
      v_email := lower(coalesce(public.ler_texto(v_d, 'email'), ''));
      v_nasc  := public.ler_data(public.ler_texto(v_d, 'nascimento'));

      if v_nome is null or length(v_nome) < 3 then
        v_sit := 'erro'; v_aviso := 'Sem nome, ou nome muito curto.';
      elsif v_cpf <> '' and not public.cpf_ok(v_cpf) then
        v_sit := 'erro'; v_aviso := 'CPF inválido: ' || v_cpf || '.';
      elsif v_email <> '' and v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
        v_sit := 'erro'; v_aviso := 'E-mail com formato estranho: ' || v_email || '.';
      elsif public.ler_texto(v_d, 'nascimento') is not null and v_nasc is null then
        v_sit := 'erro'; v_aviso := 'Não entendi a data de nascimento "' ||
                                     public.ler_texto(v_d, 'nascimento') || '".';
      elsif v_nasc is not null and v_nasc > current_date then
        v_sit := 'erro'; v_aviso := 'Data de nascimento no futuro.';
      end if;

      -- repetido dentro da própria planilha
      if v_sit = 'pronta' then
        v_chave := case when v_cpf <> '' then 'c:' || v_cpf
                        when v_email <> '' then 'e:' || v_email
                        else 'n:' || lower(v_nome) || coalesce(v_nasc::text, '') end;
        if v_chave = any (v_vistos) then
          v_sit := 'erro'; v_aviso := 'Esta pessoa aparece duas vezes na planilha.';
        else
          v_vistos := v_vistos || v_chave;
        end if;
      end if;

      -- já cadastrado na academia
      if v_sit = 'pronta' then
        select a.id into v_aluno from public.alunos a
         where a.academia_id = v_i.academia_id
           and ((v_cpf <> '' and public.so_digitos(a.cpf) = v_cpf)
             or (v_cpf = '' and v_email <> '' and lower(a.email) = v_email)
             or (v_cpf = '' and v_email = '' and lower(a.nome) = lower(v_nome)
                 and a.data_nascimento is not distinct from v_nasc))
         limit 1;
        if v_aluno is not null then
          if v_i.repetidos = 'completar' then
            v_sit := 'repetida'; v_aviso := 'Já está cadastrado: vou completar o que estiver em branco.';
          else
            v_sit := 'repetida'; v_aviso := 'Já está cadastrado: vou pular.';
          end if;
        end if;
      end if;

      -- a matrícula é opcional, mas se vier precisa fazer sentido
      if v_sit in ('pronta', 'repetida') then
        v_plano := public.ler_texto(v_d, 'plano');
        if v_plano is not null then
          v_valor := public.ler_dinheiro(public.ler_texto(v_d, 'valor'));
          if v_valor is null and not exists (
               select 1 from public.planos p
                where p.academia_id = v_i.academia_id and lower(p.nome) = lower(v_plano)) then
            v_sit := 'erro';
            v_aviso := 'O plano "' || v_plano || '" não existe ainda e a planilha não traz o valor.';
          elsif public.ler_texto(v_d, 'inicio') is not null
                and public.ler_data(public.ler_texto(v_d, 'inicio')) is null then
            v_sit := 'erro';
            v_aviso := 'Não entendi a data de início "' || public.ler_texto(v_d, 'inicio') || '".';
          end if;
          -- plano de mais de um mês: mostra o total que vai ficar, para a
          -- academia perceber na hora se a coluna de valor foi entendida errado
          if v_sit <> 'erro' and v_valor is not null then
            v_meses := coalesce(nullif(public.so_digitos(public.ler_texto(v_d, 'meses')), '')::integer, 1);
            if v_meses > 1 then
              v_aviso := coalesce(v_aviso || ' ', '') || 'Plano de ' || v_meses || ' meses: o total vai ficar em R$ ' ||
                public.em_reais(case when v_i.valor_mensal then v_valor * v_meses else v_valor end) || '.';
            end if;
          end if;
        end if;
      end if;

    elsif v_i.tipo = 'cobrancas' then
      v_cpf   := public.so_digitos(public.ler_texto(v_d, 'cpf'));
      v_nome  := public.ler_texto(v_d, 'nome');
      v_valor := public.ler_dinheiro(public.ler_texto(v_d, 'valor'));
      v_venc  := public.ler_data(public.ler_texto(v_d, 'vencimento'));

      select a.id into v_aluno from public.alunos a
       where a.academia_id = v_i.academia_id
         and ((v_cpf <> '' and public.so_digitos(a.cpf) = v_cpf)
           or (v_cpf = '' and v_nome is not null and lower(a.nome) = lower(v_nome)))
       limit 1;

      if v_aluno is null then
        v_sit := 'erro';
        v_aviso := 'Não achei este aluno no cadastro. Importe os alunos primeiro.';
      elsif v_valor is null or v_valor <= 0 then
        v_sit := 'erro'; v_aviso := 'Valor em branco ou inválido.';
      elsif v_venc is null then
        v_sit := 'erro'; v_aviso := 'Não entendi o vencimento "' ||
                                     coalesce(public.ler_texto(v_d, 'vencimento'), '') || '".';
      elsif exists (
        select 1 from public.cobrancas c
         where c.aluno_id = v_aluno and c.vencimento = v_venc and c.valor = v_valor
           and c.status <> 'cancelada') then
        v_sit := 'repetida'; v_aviso := 'Esta cobrança já existe: vou pular.';
      end if;

    else  -- planos
      v_nome  := public.ler_texto(v_d, 'nome');
      v_valor := public.ler_dinheiro(public.ler_texto(v_d, 'valor'));
      if v_nome is null or length(v_nome) < 2 then
        v_sit := 'erro'; v_aviso := 'Sem nome do plano.';
      elsif v_valor is null or v_valor <= 0 then
        v_sit := 'erro'; v_aviso := 'Valor em branco ou inválido.';
      elsif exists (select 1 from public.planos p
                     where p.academia_id = v_i.academia_id and lower(p.nome) = lower(v_nome)) then
        v_sit := 'repetida'; v_aviso := 'Este plano já existe: vou pular.';
      end if;
    end if;

    update public.linhas_importacao
       set situacao = v_sit, aviso = v_aviso, aluno_id = v_aluno
     where id = v_l.id;
    if v_sit = 'pronta' then v_prontas := v_prontas + 1;
    elsif v_sit = 'erro' then v_erro := v_erro + 1;
    else v_rep := v_rep + 1; end if;
  end loop;

  update public.importacoes
     set status = 'conferida', prontas = v_prontas, com_erro = v_erro, repetidas = v_rep
   where id = p_importacao;

  return json_build_object(
    'total', v_prontas + v_erro + v_rep,
    'prontas', v_prontas,
    'com_erro', v_erro,
    'repetidas', v_rep,
    'repetidos', v_i.repetidos
  );
end $$;

-- ---------------------------------------------------------------------------
-- Aplicar: grava de verdade
-- ---------------------------------------------------------------------------
create or replace function public.aplicar_importacao(p_importacao uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_i public.importacoes; v_l record; v_d jsonb; v_criadas integer := 0; v_compl integer := 0;
  v_aluno uuid; v_plano uuid; v_nome text; v_valor numeric; v_inicio date; v_fim date;
  v_dur integer; v_dia integer; v_areas public.area_academia[]; v_m public.matriculas;
  v_venc date; v_sit text;
begin
  select * into v_i from public.importacoes where id = p_importacao;
  if v_i.id is null then
    raise exception 'Importação não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_i.academia_id);
  if v_i.status <> 'conferida' then
    raise exception 'Confira a planilha antes de importar.' using errcode = '22023';
  end if;

  for v_l in
    select * from public.linhas_importacao
     where importacao_id = p_importacao
       and (situacao = 'pronta' or (situacao = 'repetida' and v_i.repetidos = 'completar'))
     order by linha
  loop
    v_d := v_l.dados; v_aluno := v_l.aluno_id; v_sit := null;

    if v_i.tipo = 'alunos' then
      if v_aluno is null then
        insert into public.alunos (
          academia_id, nome, cpf, data_nascimento, sexo, telefone, email,
          cep, logradouro, numero, complemento, bairro, cidade, uf,
          observacoes, consentimento_lgpd_em, criado_por, importacao_id)
        values (
          v_i.academia_id, public.ler_texto(v_d, 'nome'),
          nullif(public.so_digitos(public.ler_texto(v_d, 'cpf')), ''),
          public.ler_data(public.ler_texto(v_d, 'nascimento')),
          case lower(coalesce(public.ler_texto(v_d, 'sexo'), ''))
            when 'f' then 'feminino' when 'feminino' then 'feminino'
            when 'm' then 'masculino' when 'masculino' then 'masculino' else null end,
          nullif(public.so_digitos(public.ler_texto(v_d, 'telefone')), ''),
          lower(public.ler_texto(v_d, 'email')),
          nullif(public.so_digitos(public.ler_texto(v_d, 'cep')), ''),
          public.ler_texto(v_d, 'logradouro'), public.ler_texto(v_d, 'numero'),
          public.ler_texto(v_d, 'complemento'), public.ler_texto(v_d, 'bairro'),
          public.ler_texto(v_d, 'cidade'),
          -- UF em branco precisa virar nulo: duas letras ou nada
          nullif(upper(left(coalesce(public.ler_texto(v_d, 'uf'), ''), 2)), ''),
          public.ler_texto(v_d, 'observacoes'),
          -- o consentimento veio do sistema antigo; a academia confirma na primeira visita
          null, auth.uid(), p_importacao)
        returning id into v_aluno;
        v_criadas := v_criadas + 1; v_sit := 'criada';
      else
        -- completa só o que está em branco: nunca passa por cima do que já existe
        update public.alunos a set
          cpf = coalesce(a.cpf, nullif(public.so_digitos(public.ler_texto(v_d, 'cpf')), '')),
          data_nascimento = coalesce(a.data_nascimento, public.ler_data(public.ler_texto(v_d, 'nascimento'))),
          telefone = coalesce(a.telefone, nullif(public.so_digitos(public.ler_texto(v_d, 'telefone')), '')),
          email = coalesce(a.email, lower(public.ler_texto(v_d, 'email'))),
          cep = coalesce(a.cep, nullif(public.so_digitos(public.ler_texto(v_d, 'cep')), '')),
          logradouro = coalesce(a.logradouro, public.ler_texto(v_d, 'logradouro')),
          numero = coalesce(a.numero, public.ler_texto(v_d, 'numero')),
          bairro = coalesce(a.bairro, public.ler_texto(v_d, 'bairro')),
          cidade = coalesce(a.cidade, public.ler_texto(v_d, 'cidade')),
          uf = coalesce(a.uf, nullif(upper(left(coalesce(public.ler_texto(v_d, 'uf'), ''), 2)), '')),
          sexo = coalesce(a.sexo, case lower(coalesce(public.ler_texto(v_d, 'sexo'), ''))
            when 'f' then 'feminino' when 'feminino' then 'feminino'
            when 'm' then 'masculino' when 'masculino' then 'masculino' else null end),
          observacoes = coalesce(a.observacoes, public.ler_texto(v_d, 'observacoes'))
         where a.id = v_aluno;
        v_compl := v_compl + 1; v_sit := 'completada';
      end if;

      -- matrícula, quando a planilha trouxer o plano
      v_nome := public.ler_texto(v_d, 'plano');
      if v_nome is not null and not exists (
           select 1 from public.matriculas m where m.aluno_id = v_aluno and m.status = 'ativa') then
        v_valor := public.ler_dinheiro(public.ler_texto(v_d, 'valor'));
        select p.id, p.duracao_meses, p.valor_total, p.areas into v_plano, v_dur, v_valor, v_areas
          from public.planos p
         where p.academia_id = v_i.academia_id and lower(p.nome) = lower(v_nome) limit 1;
        if v_plano is null and v_i.criar_planos then
          v_valor := public.ler_dinheiro(public.ler_texto(v_d, 'valor'));
          v_dur := coalesce(nullif(public.so_digitos(public.ler_texto(v_d, 'meses')), '')::integer, 1);
          insert into public.planos (academia_id, nome, areas, duracao_meses, valor_total, importacao_id)
          values (v_i.academia_id, v_nome, array['musculacao']::public.area_academia[],
                  v_dur, case when v_i.valor_mensal then v_valor * v_dur else v_valor end,
                  p_importacao)
          returning id, duracao_meses, valor_total, areas into v_plano, v_dur, v_valor, v_areas;
        end if;

        if v_plano is not null then
          v_inicio := coalesce(public.ler_data(public.ler_texto(v_d, 'inicio')), current_date);
          v_fim := coalesce(public.ler_data(public.ler_texto(v_d, 'fim')),
                            (v_inicio + make_interval(months => v_dur) - interval '1 day')::date);
          v_dia := coalesce(nullif(public.so_digitos(public.ler_texto(v_d, 'dia_vencimento')), '')::integer,
                            extract(day from v_inicio)::integer);
          if v_dia < 1 or v_dia > 28 then v_dia := 5; end if;
          insert into public.matriculas (
            academia_id, aluno_id, plano_id, plano_nome, areas, duracao_meses,
            data_inicio, data_fim, valor_total, dia_vencimento, status,
            contrato_texto, criado_por, importacao_id)
          values (
            v_i.academia_id, v_aluno, v_plano, v_nome, v_areas, v_dur,
            v_inicio, v_fim, v_valor, v_dia,
            -- a matrícula entra ativa; vencida é o que a data diz, não o cadastro
            'ativa'::public.status_matricula,
            'Matrícula trazida do sistema anterior em ' || to_char(now(), 'DD/MM/YYYY') ||
            '. O contrato assinado continua valendo; para assinar pelo Gymbra, faça uma nova matrícula.',
            auth.uid(), p_importacao)
          returning * into v_m;
          if v_i.gerar_cobrancas and v_m.data_fim >= current_date then
            perform public.gerar_cobrancas_matricula(v_m.id);
            update public.cobrancas set importacao_id = p_importacao where matricula_id = v_m.id;
          end if;
        end if;
      end if;

    elsif v_i.tipo = 'cobrancas' then
      v_venc := public.ler_data(public.ler_texto(v_d, 'vencimento'));
      insert into public.cobrancas (
        academia_id, aluno_id, tipo, descricao, vencimento, valor, status,
        observacao, criado_por, importacao_id)
      values (
        v_i.academia_id, v_aluno, 'avulsa'::public.tipo_cobranca,
        coalesce(public.ler_texto(v_d, 'descricao'), 'Cobrança do sistema anterior'),
        v_venc, public.ler_dinheiro(public.ler_texto(v_d, 'valor')), 'aberta'::public.status_cobranca,
        'Trazida do sistema anterior', auth.uid(), p_importacao);
      v_criadas := v_criadas + 1; v_sit := 'criada';

    else  -- planos
      v_valor := public.ler_dinheiro(public.ler_texto(v_d, 'valor'));
      v_dur := coalesce(nullif(public.so_digitos(public.ler_texto(v_d, 'meses')), '')::integer, 1);
      insert into public.planos (
        academia_id, nome, descricao, areas, duracao_meses, valor_total,
        taxa_matricula, ativo, importacao_id)
      values (
        v_i.academia_id, public.ler_texto(v_d, 'nome'), public.ler_texto(v_d, 'descricao'),
        array['musculacao']::public.area_academia[], v_dur,
        case when v_i.valor_mensal then v_valor * v_dur else v_valor end,
        coalesce(public.ler_dinheiro(public.ler_texto(v_d, 'taxa')), 0), true, p_importacao);
      v_criadas := v_criadas + 1; v_sit := 'criada';
    end if;

    update public.linhas_importacao set situacao = v_sit, aluno_id = v_aluno where id = v_l.id;
  end loop;

  update public.importacoes
     set status = 'aplicada', criadas = v_criadas, completadas = v_compl, aplicada_em = now()
   where id = p_importacao;

  return json_build_object('criadas', v_criadas, 'completadas', v_compl);
end $$;

-- ---------------------------------------------------------------------------
-- Desfazer: tira o que este lote criou, e só se nada tiver acontecido depois
-- ---------------------------------------------------------------------------
create or replace function public.desfazer_importacao(p_importacao uuid)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_i public.importacoes; v_pagas integer; v_mexidos integer;
  v_alunos integer; v_mats integer; v_cobs integer; v_planos integer;
begin
  select * into v_i from public.importacoes where id = p_importacao;
  if v_i.id is null then
    raise exception 'Importação não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_i.academia_id);
  if v_i.status <> 'aplicada' then
    raise exception 'Só dá para desfazer uma importação que foi aplicada.' using errcode = '22023';
  end if;

  -- cobrança recebida não some: o dinheiro já entrou no caixa
  select count(*) into v_pagas from public.cobrancas
   where importacao_id = p_importacao and status = 'paga';
  if v_pagas > 0 then
    raise exception 'Não dá para desfazer: % cobrança(s) deste lote já foram recebidas. Cancele ou estorne antes.',
      v_pagas using errcode = '22023';
  end if;

  -- aluno que já treinou, pagou ou teve ficha montada ficou sendo da casa
  select count(*) into v_mexidos from public.alunos a
   where a.importacao_id = p_importacao
     and (exists (select 1 from public.acessos x where x.aluno_id = a.id)
       or exists (select 1 from public.fichas f where f.aluno_id = a.id)
       or exists (select 1 from public.avaliacoes v where v.aluno_id = a.id)
       or exists (select 1 from public.cobrancas c
                   where c.aluno_id = a.id and c.importacao_id is distinct from p_importacao));
  if v_mexidos > 0 then
    raise exception 'Não dá para desfazer: % aluno(s) deste lote já têm movimento (entrada, ficha, avaliação ou cobrança nova).',
      v_mexidos using errcode = '22023';
  end if;

  delete from public.cobrancas  where importacao_id = p_importacao;
  get diagnostics v_cobs = row_count;
  delete from public.matriculas where importacao_id = p_importacao;
  get diagnostics v_mats = row_count;
  delete from public.alunos     where importacao_id = p_importacao;
  get diagnostics v_alunos = row_count;
  delete from public.planos p
   where p.importacao_id = p_importacao
     and not exists (select 1 from public.matriculas m where m.plano_id = p.id);
  get diagnostics v_planos = row_count;

  update public.importacoes set status = 'desfeita', desfeita_em = now() where id = p_importacao;
  update public.linhas_importacao set situacao = 'pronta' where importacao_id = p_importacao
    and situacao in ('criada', 'completada');

  return json_build_object('alunos', v_alunos, 'matriculas', v_mats,
                           'cobrancas', v_cobs, 'planos', v_planos);
end $$;

-- ---------------------------------------------------------------------------
-- O que a tela mostra
-- ---------------------------------------------------------------------------
drop function if exists public.importacoes_da_academia(uuid);
create or replace function public.importacoes_da_academia(p_academia uuid)
returns table (
  id uuid, tipo public.tipo_importacao, arquivo text, origem text,
  status public.status_importacao, total integer, prontas integer, com_erro integer,
  repetidas integer, criadas integer, completadas integer, repetidos text, quem text,
  criado_em timestamptz, aplicada_em timestamptz
) language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_gestao(p_academia);
  return query
    select i.id, i.tipo, i.arquivo, i.origem, i.status, i.total, i.prontas, i.com_erro,
           i.repetidas, i.criadas, i.completadas, i.repetidos, pf.nome, i.criado_em, i.aplicada_em
      from public.importacoes i
      left join public.perfis pf on pf.id = i.criado_por
     where i.academia_id = p_academia
     order by i.criado_em desc limit 50;
end $$;

create or replace function public.linhas_da_importacao(
  p_importacao uuid, p_situacao text default null, p_limite integer default 200
) returns table (linha integer, situacao text, aviso text, dados jsonb)
language plpgsql stable security definer set search_path = public as $$
declare v_i public.importacoes;
begin
  select * into v_i from public.importacoes where id = p_importacao;
  if v_i.id is null then
    raise exception 'Importação não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_i.academia_id);
  return query
    select l.linha, l.situacao, l.aviso, l.dados
      from public.linhas_importacao l
     where l.importacao_id = p_importacao
       and (p_situacao is null or l.situacao = p_situacao)
     order by case when l.situacao = 'erro' then 0 else 1 end, l.linha
     limit least(coalesce(p_limite, 200), 1000);
end $$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.importacoes       enable row level security;
alter table public.linhas_importacao enable row level security;

drop policy if exists importacoes_leitura on public.importacoes;
create policy importacoes_leitura on public.importacoes for select to authenticated
  using (public.pode_gerir(academia_id));

grant select on public.importacoes to authenticated;
grant all on public.importacoes, public.linhas_importacao to service_role;

grant execute on function
  public.so_digitos(text), public.ler_dinheiro(text), public.ler_data(text),
  public.cpf_ok(text), public.ler_sim(text), public.ler_texto(jsonb, text), public.em_reais(numeric),
  public.abrir_importacao(uuid, public.tipo_importacao, text, text, jsonb, text, boolean, boolean, boolean),
  public.enviar_linhas(uuid, jsonb),
  public.conferir_importacao(uuid),
  public.aplicar_importacao(uuid),
  public.desfazer_importacao(uuid),
  public.importacoes_da_academia(uuid),
  public.linhas_da_importacao(uuid, text, integer)
to authenticated;
