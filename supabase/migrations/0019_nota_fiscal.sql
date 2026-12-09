-- =============================================================================
-- Gymbra — nota fiscal de serviço (NFS-e padrão nacional)
-- A academia configura os dados fiscais uma vez e a nota sai da cobrança
-- recebida, uma a uma ou em lote no fechamento do mês.
-- Rode depois de 0001 a 0018.
-- =============================================================================

do $$ begin
  create type public.regime_tributario as enum
    ('mei', 'simples', 'presumido', 'real');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.status_nota as enum
    ('rascunho', 'na_fila', 'enviada', 'autorizada', 'rejeitada', 'cancelada');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Como a academia emite
-- ---------------------------------------------------------------------------
create table if not exists public.config_fiscal (
  academia_id        uuid primary key references public.academias (id) on delete cascade,
  ativo              boolean not null default false,
  razao_social       text,
  inscricao_municipal text,
  regime             public.regime_tributario not null default 'simples',
  -- código IBGE de 7 dígitos do município onde o serviço é prestado
  codigo_municipio   text check (codigo_municipio is null or codigo_municipio ~ '^[0-9]{7}$'),
  -- código de tributação nacional (item da LC 116/03), 6 dígitos.
  -- Academia é o item 6.04: ginástica, dança, esportes, natação e congêneres.
  codigo_servico     text not null default '060400' check (codigo_servico ~ '^[0-9]{6}$'),
  descricao_servico  text not null default 'Mensalidade de prática de atividade física',
  aliquota_iss       numeric(5,2) not null default 0 check (aliquota_iss between 0 and 10),
  iss_retido_padrao  boolean not null default false,
  -- total aproximado de tributos (Lei 12.741/2012)
  pct_trib_federal   numeric(5,2) not null default 0 check (pct_trib_federal between 0 and 100),
  pct_trib_municipal numeric(5,2) not null default 0 check (pct_trib_municipal between 0 and 100),
  serie              text not null default '1',
  proximo_numero     bigint not null default 1 check (proximo_numero > 0),
  -- por onde a nota é transmitida
  emissor            text not null default 'nenhum'
                       check (emissor in ('nenhum', 'focus', 'plugnotas', 'nacional')),
  ambiente           text not null default 'homologacao'
                       check (ambiente in ('homologacao', 'producao')),
  credencial         text,                -- chave de API do provedor: nunca sai para o navegador
  emitir_ao_receber  boolean not null default false,
  observacao_nota    text,
  atualizado_em      timestamptz not null default now()
);

create table if not exists public.notas_fiscais (
  id             uuid primary key default gen_random_uuid(),
  academia_id    uuid not null references public.academias (id) on delete cascade,
  cobranca_id    uuid references public.cobrancas (id) on delete set null,
  aluno_id       uuid references public.alunos (id) on delete set null,
  venda_id       uuid references public.vendas (id) on delete set null,
  -- a quem a nota é emitida (o aluno, ou a empresa do convênio)
  tomador_nome   text not null,
  tomador_doc    text,                    -- CPF ou CNPJ, só dígitos
  tomador_email  text,
  tomador_cep    text,
  tomador_endereco text,
  tomador_numero text,
  tomador_bairro text,
  tomador_municipio text,
  tomador_uf     text,
  competencia    date not null,
  serie          text not null,
  numero         bigint not null,
  descricao      text not null,
  codigo_servico text not null,
  valor_servico  numeric(12,2) not null check (valor_servico > 0),
  deducoes       numeric(12,2) not null default 0 check (deducoes >= 0),
  base_calculo   numeric(12,2) not null,
  aliquota_iss   numeric(5,2) not null,
  valor_iss      numeric(12,2) not null,
  iss_retido     boolean not null default false,
  valor_liquido  numeric(12,2) not null,
  status         public.status_nota not null default 'rascunho',
  -- o que o emissor devolve
  numero_nfse    text,
  chave_acesso   text,
  link_pdf       text,
  link_xml       text,
  protocolo      text,
  erro           text,
  tentativas     integer not null default 0,
  enviada_em     timestamptz,
  autorizada_em  timestamptz,
  cancelada_em   timestamptz,
  motivo_cancelamento text,
  criado_por     uuid references auth.users (id) on delete set null,
  criado_em      timestamptz not null default now(),
  unique (academia_id, serie, numero)
);
create index if not exists notas_academia_idx on public.notas_fiscais (academia_id, competencia desc);
create index if not exists notas_aluno_idx on public.notas_fiscais (aluno_id, criado_em desc);
create index if not exists notas_cobranca_idx on public.notas_fiscais (cobranca_id)
  where cobranca_id is not null;
-- uma cobrança não gera duas notas válidas
create unique index if not exists notas_cobranca_unica on public.notas_fiscais (cobranca_id)
  where cobranca_id is not null and status <> 'cancelada' and status <> 'rejeitada';
create index if not exists notas_fila_idx on public.notas_fiscais (academia_id)
  where status = 'na_fila';

create or replace function public.salvar_fiscal(
  p_academia uuid, p_ativo boolean, p_razao text, p_im text, p_regime public.regime_tributario,
  p_municipio text, p_servico text, p_descricao text, p_aliquota numeric,
  p_iss_retido boolean default false, p_federal numeric default 0, p_municipal numeric default 0,
  p_serie text default '1', p_emissor text default 'nenhum', p_ambiente text default 'homologacao',
  p_credencial text default null, p_ao_receber boolean default false, p_observacao text default null
) returns public.config_fiscal language plpgsql security definer set search_path = public as $$
declare v_c public.config_fiscal; v_cnpj text;
begin
  perform public.exigir_gestao(p_academia);
  if p_servico is null or p_servico !~ '^[0-9]{6}$' then
    raise exception 'O código de tributação nacional tem 6 dígitos (a academia costuma ser 060400).'
      using errcode = '22023';
  end if;
  select public.so_digitos(cnpj) into v_cnpj from public.academias where id = p_academia;
  if p_ativo then
    if coalesce(v_cnpj, '') = '' then
      raise exception 'Preencha o CNPJ da academia antes de ligar a nota fiscal.' using errcode = '22023';
    end if;
    if p_municipio is null or p_municipio !~ '^[0-9]{7}$' then
      raise exception 'Informe o código IBGE do município, com 7 dígitos.' using errcode = '22023';
    end if;
    if p_emissor = 'nenhum' then
      raise exception 'Escolha por onde a nota vai ser transmitida.' using errcode = '22023';
    end if;
    if p_emissor <> 'nacional' and length(btrim(coalesce(p_credencial, ''))) < 8
       and not exists (select 1 from public.config_fiscal c
                        where c.academia_id = p_academia and c.credencial is not null) then
      raise exception 'Cole a credencial do emissor.' using errcode = '22023';
    end if;
    -- com ISS retido a alíquota é obrigatória, e no Sistema Nacional o mínimo é 1,8%
    if p_iss_retido and coalesce(p_aliquota, 0) < 1.8 then
      raise exception 'Com ISS retido a alíquota é obrigatória e o mínimo no Sistema Nacional é 1,8%%.'
        using errcode = '22023';
    end if;
  end if;

  insert into public.config_fiscal as c (
    academia_id, ativo, razao_social, inscricao_municipal, regime, codigo_municipio,
    codigo_servico, descricao_servico, aliquota_iss, iss_retido_padrao,
    pct_trib_federal, pct_trib_municipal, serie, emissor, ambiente, credencial,
    emitir_ao_receber, observacao_nota)
  values (
    p_academia, p_ativo, nullif(btrim(coalesce(p_razao, '')), ''),
    nullif(public.so_digitos(p_im), ''), p_regime, p_municipio,
    p_servico, coalesce(nullif(btrim(p_descricao), ''), 'Mensalidade de prática de atividade física'),
    coalesce(p_aliquota, 0), p_iss_retido, coalesce(p_federal, 0), coalesce(p_municipal, 0),
    coalesce(nullif(btrim(p_serie), ''), '1'), p_emissor, p_ambiente,
    nullif(btrim(coalesce(p_credencial, '')), ''), p_ao_receber,
    nullif(btrim(coalesce(p_observacao, '')), ''))
  on conflict (academia_id) do update set
    ativo = excluded.ativo, razao_social = excluded.razao_social,
    inscricao_municipal = excluded.inscricao_municipal, regime = excluded.regime,
    codigo_municipio = excluded.codigo_municipio, codigo_servico = excluded.codigo_servico,
    descricao_servico = excluded.descricao_servico, aliquota_iss = excluded.aliquota_iss,
    iss_retido_padrao = excluded.iss_retido_padrao, pct_trib_federal = excluded.pct_trib_federal,
    pct_trib_municipal = excluded.pct_trib_municipal, serie = excluded.serie,
    emissor = excluded.emissor, ambiente = excluded.ambiente,
    -- credencial em branco mantém a que já estava
    credencial = coalesce(excluded.credencial, c.credencial),
    emitir_ao_receber = excluded.emitir_ao_receber, observacao_nota = excluded.observacao_nota,
    atualizado_em = now()
  returning * into v_c;
  return v_c;
end $$;

-- A credencial nunca sai para o navegador
create or replace function public.ver_fiscal(p_academia uuid)
returns table (
  ativo boolean, razao_social text, inscricao_municipal text, regime public.regime_tributario,
  codigo_municipio text, codigo_servico text, descricao_servico text, aliquota_iss numeric,
  iss_retido_padrao boolean, pct_trib_federal numeric, pct_trib_municipal numeric,
  serie text, proximo_numero bigint, emissor text, ambiente text, tem_credencial boolean,
  emitir_ao_receber boolean, observacao_nota text
) language plpgsql stable security definer set search_path = public as $$
begin
  perform public.exigir_gestao(p_academia);
  return query
    select c.ativo, c.razao_social, c.inscricao_municipal, c.regime, c.codigo_municipio,
           c.codigo_servico, c.descricao_servico, c.aliquota_iss, c.iss_retido_padrao,
           c.pct_trib_federal, c.pct_trib_municipal, c.serie, c.proximo_numero,
           c.emissor, c.ambiente, c.credencial is not null, c.emitir_ao_receber, c.observacao_nota
      from public.config_fiscal c where c.academia_id = p_academia;
end $$;

-- ---------------------------------------------------------------------------
-- Gerar a nota a partir de uma cobrança recebida
-- ---------------------------------------------------------------------------
create or replace function public.gerar_nota(
  p_cobranca uuid, p_iss_retido boolean default null, p_descricao text default null
) returns public.notas_fiscais language plpgsql security definer set search_path = public as $$
declare
  v_c public.cobrancas; v_f public.config_fiscal; v_a public.alunos; v_n public.notas_fiscais;
  v_doc text; v_base numeric; v_iss numeric; v_retido boolean; v_numero bigint;
begin
  select * into v_c from public.cobrancas where id = p_cobranca;
  if v_c.id is null then
    raise exception 'Cobrança não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_c.academia_id);

  select * into v_f from public.config_fiscal where academia_id = v_c.academia_id;
  if v_f.academia_id is null or not v_f.ativo then
    raise exception 'A nota fiscal ainda não está ligada. Configure em Financeiro · Nota fiscal.'
      using errcode = '22023';
  end if;
  if v_c.status <> 'paga' then
    raise exception 'A nota sai da cobrança recebida. Esta ainda está em aberto.' using errcode = '22023';
  end if;
  if exists (select 1 from public.notas_fiscais n
              where n.cobranca_id = p_cobranca and n.status not in ('cancelada', 'rejeitada')) then
    raise exception 'Esta cobrança já tem nota.' using errcode = '23505';
  end if;

  select * into v_a from public.alunos where id = v_c.aluno_id;
  v_doc := public.so_digitos(coalesce(v_a.cpf, ''));
  v_retido := coalesce(p_iss_retido, v_f.iss_retido_padrao);

  -- com ISS retido o imposto é recolhido no município de quem toma o serviço,
  -- e por isso o endereço do tomador passa a ser obrigatório
  if v_retido then
    if coalesce(v_doc, '') = '' then
      raise exception 'Com ISS retido o CPF do aluno é obrigatório. Complete o cadastro de %.', v_a.nome
        using errcode = '22023';
    end if;
    if coalesce(btrim(v_a.logradouro), '') = '' or coalesce(btrim(v_a.cidade), '') = ''
       or coalesce(btrim(v_a.uf), '') = '' then
      raise exception 'Com ISS retido o endereço do aluno é obrigatório. Complete o cadastro de %.', v_a.nome
        using errcode = '22023';
    end if;
    if v_f.aliquota_iss < 1.8 then
      raise exception 'Com ISS retido a alíquota mínima no Sistema Nacional é 1,8%%.' using errcode = '22023';
    end if;
  end if;

  v_base := round(coalesce(v_c.valor_pago, v_c.valor), 2);
  v_iss := round(v_base * v_f.aliquota_iss / 100, 2);

  update public.config_fiscal set proximo_numero = proximo_numero + 1
   where academia_id = v_c.academia_id returning proximo_numero - 1 into v_numero;

  insert into public.notas_fiscais (
    academia_id, cobranca_id, aluno_id, tomador_nome, tomador_doc, tomador_email,
    tomador_cep, tomador_endereco, tomador_numero, tomador_bairro, tomador_municipio, tomador_uf,
    competencia, serie, numero, descricao, codigo_servico, valor_servico, deducoes,
    base_calculo, aliquota_iss, valor_iss, iss_retido, valor_liquido, status, criado_por)
  values (
    v_c.academia_id, p_cobranca, v_c.aluno_id, v_a.nome, nullif(v_doc, ''), v_a.email,
    v_a.cep, v_a.logradouro, v_a.numero, v_a.bairro, v_a.cidade, v_a.uf,
    date_trunc('month', coalesce(v_c.pago_em, now()))::date, v_f.serie, v_numero,
    coalesce(nullif(btrim(coalesce(p_descricao, '')), ''),
             v_f.descricao_servico || ' — ' || v_c.descricao),
    v_f.codigo_servico, v_base, 0, v_base, v_f.aliquota_iss, v_iss, v_retido,
    case when v_retido then v_base - v_iss else v_base end,
    'na_fila'::public.status_nota, auth.uid())
  returning * into v_n;
  return v_n;
end $$;

-- Emite tudo o que foi recebido no mês e ainda não tem nota
create or replace function public.gerar_notas_do_mes(p_academia uuid, p_competencia date)
returns json language plpgsql security definer set search_path = public as $$
declare
  v_f public.config_fiscal; v_r record; v_feitas integer := 0;
  v_falhas integer := 0; v_erros text[] := '{}'; v_de date; v_ate date;
begin
  perform public.exigir_gestao(p_academia);
  select * into v_f from public.config_fiscal where academia_id = p_academia;
  if v_f.academia_id is null or not v_f.ativo then
    raise exception 'A nota fiscal ainda não está ligada.' using errcode = '22023';
  end if;
  v_de := date_trunc('month', p_competencia)::date;
  v_ate := (v_de + interval '1 month')::date;

  for v_r in
    select c.id, c.descricao, a.nome
      from public.cobrancas c
      join public.alunos a on a.id = c.aluno_id
     where c.academia_id = p_academia and c.status = 'paga'
       and c.pago_em >= v_de and c.pago_em < v_ate
       and not exists (select 1 from public.notas_fiscais n
                        where n.cobranca_id = c.id and n.status not in ('cancelada', 'rejeitada'))
     order by c.pago_em
  loop
    begin
      perform public.gerar_nota(v_r.id);
      v_feitas := v_feitas + 1;
    exception when others then
      v_falhas := v_falhas + 1;
      if array_length(v_erros, 1) is null or array_length(v_erros, 1) < 20 then
        v_erros := v_erros || (v_r.nome || ': ' || SQLERRM);
      end if;
    end;
  end loop;

  return json_build_object('geradas', v_feitas, 'falharam', v_falhas, 'motivos', to_json(v_erros));
end $$;

-- Emitir sozinho quando a cobrança é recebida
create or replace function public.ao_receber_emitir_nota()
returns trigger language plpgsql security definer set search_path = public as $$
declare v_f public.config_fiscal;
begin
  if new.status <> 'paga' or coalesce(old.status, 'aberta') = 'paga' then
    return new;
  end if;
  select * into v_f from public.config_fiscal where academia_id = new.academia_id;
  if v_f.academia_id is null or not v_f.ativo or not v_f.emitir_ao_receber then
    return new;
  end if;
  begin
    perform public.gerar_nota(new.id);
  exception when others then
    -- a nota que falhou não pode derrubar o recebimento: a academia emite depois
    null;
  end;
  return new;
end $$;

drop trigger if exists cobranca_paga_emite_nota on public.cobrancas;
create trigger cobranca_paga_emite_nota after update of status on public.cobrancas
for each row execute function public.ao_receber_emitir_nota();

-- ---------------------------------------------------------------------------
-- O que o emissor devolve
-- ---------------------------------------------------------------------------
create or replace function public.marcar_nota_enviada(p_nota uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.notas_fiscais
     set status = 'enviada', enviada_em = now(), tentativas = tentativas + 1, erro = null
   where id = p_nota and status in ('na_fila', 'rejeitada');
end $$;

create or replace function public.marcar_nota_autorizada(
  p_nota uuid, p_numero text, p_chave text default null,
  p_pdf text default null, p_xml text default null, p_protocolo text default null
) returns public.notas_fiscais language plpgsql security definer set search_path = public as $$
declare v_n public.notas_fiscais;
begin
  update public.notas_fiscais
     set status = 'autorizada', numero_nfse = p_numero, chave_acesso = p_chave,
         link_pdf = p_pdf, link_xml = p_xml, protocolo = p_protocolo,
         autorizada_em = now(), erro = null
   where id = p_nota returning * into v_n;
  if v_n.id is null then
    raise exception 'Nota não encontrada.' using errcode = 'P0002';
  end if;
  return v_n;
end $$;

create or replace function public.marcar_nota_rejeitada(p_nota uuid, p_erro text)
returns public.notas_fiscais language plpgsql security definer set search_path = public as $$
declare v_n public.notas_fiscais;
begin
  update public.notas_fiscais
     set status = 'rejeitada', erro = left(coalesce(p_erro, 'Sem detalhe'), 1000),
         tentativas = tentativas + 1
   where id = p_nota returning * into v_n;
  if v_n.id is null then
    raise exception 'Nota não encontrada.' using errcode = 'P0002';
  end if;
  return v_n;
end $$;

create or replace function public.cancelar_nota(p_nota uuid, p_motivo text)
returns public.notas_fiscais language plpgsql security definer set search_path = public as $$
declare v_n public.notas_fiscais;
begin
  select * into v_n from public.notas_fiscais where id = p_nota;
  if v_n.id is null then
    raise exception 'Nota não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_n.academia_id);
  if v_n.status = 'cancelada' then
    raise exception 'Esta nota já está cancelada.' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 10 then
    raise exception 'O motivo do cancelamento precisa de pelo menos 10 letras.' using errcode = '22023';
  end if;
  update public.notas_fiscais
     set status = 'cancelada', cancelada_em = now(), motivo_cancelamento = btrim(p_motivo)
   where id = p_nota returning * into v_n;
  return v_n;
end $$;

-- Tentar de novo uma nota que o município recusou
create or replace function public.reenviar_nota(p_nota uuid)
returns public.notas_fiscais language plpgsql security definer set search_path = public as $$
declare v_n public.notas_fiscais;
begin
  select * into v_n from public.notas_fiscais where id = p_nota;
  if v_n.id is null then
    raise exception 'Nota não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_n.academia_id);
  if v_n.status not in ('rejeitada', 'na_fila') then
    raise exception 'Só dá para reenviar uma nota recusada.' using errcode = '22023';
  end if;
  if v_n.tentativas >= 10 then
    raise exception 'Esta nota já foi tentada 10 vezes. Corrija o cadastro antes de insistir.'
      using errcode = '22023';
  end if;
  update public.notas_fiscais set status = 'na_fila', erro = null
   where id = p_nota returning * into v_n;
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- O que as telas mostram
-- ---------------------------------------------------------------------------
create or replace function public.notas_do_mes(p_academia uuid, p_competencia date)
returns table (
  id uuid, numero bigint, serie text, numero_nfse text, aluno text, descricao text,
  valor_servico numeric, aliquota_iss numeric, valor_iss numeric, iss_retido boolean,
  status public.status_nota, erro text, link_pdf text, criado_em timestamptz
) language plpgsql stable security definer set search_path = public as $$
declare v_de date;
begin
  perform public.exigir_gestao(p_academia);
  v_de := date_trunc('month', p_competencia)::date;
  return query
    select n.id, n.numero, n.serie, n.numero_nfse, coalesce(a.nome, n.tomador_nome), n.descricao,
           n.valor_servico, n.aliquota_iss, n.valor_iss, n.iss_retido, n.status, n.erro,
           n.link_pdf, n.criado_em
      from public.notas_fiscais n
      left join public.alunos a on a.id = n.aluno_id
     where n.academia_id = p_academia and n.competencia = v_de
     order by n.numero desc;
end $$;

create or replace function public.resumo_fiscal(p_academia uuid, p_competencia date)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_de date; v_ate date; v_json json;
begin
  perform public.exigir_gestao(p_academia);
  v_de := date_trunc('month', p_competencia)::date;
  v_ate := (v_de + interval '1 month')::date;
  select json_build_object(
    'autorizadas', count(*) filter (where n.status = 'autorizada'),
    'na_fila', count(*) filter (where n.status in ('na_fila', 'enviada')),
    'rejeitadas', count(*) filter (where n.status = 'rejeitada'),
    'canceladas', count(*) filter (where n.status = 'cancelada'),
    'valor_servicos', coalesce(sum(n.valor_servico) filter (where n.status = 'autorizada'), 0),
    'valor_iss', coalesce(sum(n.valor_iss) filter (where n.status = 'autorizada'), 0),
    'recebido_sem_nota', (
      select coalesce(count(*), 0) from public.cobrancas c
       where c.academia_id = p_academia and c.status = 'paga'
         and c.pago_em >= v_de and c.pago_em < v_ate
         and not exists (select 1 from public.notas_fiscais x
                          where x.cobranca_id = c.id and x.status not in ('cancelada', 'rejeitada')))
  ) into v_json
    from public.notas_fiscais n
   where n.academia_id = p_academia and n.competencia = v_de;
  return v_json;
end $$;

-- As notas do aluno, no aplicativo dele
create or replace function public.minhas_notas(p_academia uuid)
returns table (numero_nfse text, descricao text, valor_servico numeric,
               competencia date, link_pdf text, autorizada_em timestamptz)
language plpgsql stable security definer set search_path = public as $$
declare v_aluno uuid;
begin
  v_aluno := public.meu_aluno(p_academia);
  if v_aluno is null then
    raise exception 'Você não é aluno desta academia.' using errcode = '42501';
  end if;
  return query
    select n.numero_nfse, n.descricao, n.valor_servico, n.competencia, n.link_pdf, n.autorizada_em
      from public.notas_fiscais n
     where n.aluno_id = v_aluno and n.status = 'autorizada'
     order by n.competencia desc, n.numero desc limit 24;
end $$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.config_fiscal  enable row level security;
alter table public.notas_fiscais  enable row level security;

-- config_fiscal não tem política de leitura: a credencial só é lida pela função
-- de serviço, e o painel enxerga pelo ver_fiscal

drop policy if exists notas_leitura on public.notas_fiscais;
create policy notas_leitura on public.notas_fiscais for select to authenticated
  using (public.pode_gerir(academia_id) or public.sou_eu(aluno_id));

grant select on public.notas_fiscais to authenticated;
grant all on public.config_fiscal, public.notas_fiscais to service_role;

-- As funções que só o servidor chama ficam fora do alcance do navegador.
-- É preciso tirar de "public" também: o Postgres concede execução a public por
-- padrão, e revogar só de authenticated não fecha a porta.
revoke execute on function public.marcar_nota_enviada(uuid) from public, anon, authenticated;
revoke execute on function public.marcar_nota_autorizada(uuid, text, text, text, text, text)
  from public, anon, authenticated;
revoke execute on function public.marcar_nota_rejeitada(uuid, text) from public, anon, authenticated;
revoke execute on function public.ao_receber_emitir_nota() from public, anon, authenticated;

grant execute on function
  public.salvar_fiscal(uuid, boolean, text, text, public.regime_tributario, text, text, text,
                       numeric, boolean, numeric, numeric, text, text, text, text, boolean, text),
  public.ver_fiscal(uuid),
  public.gerar_nota(uuid, boolean, text),
  public.gerar_notas_do_mes(uuid, date),
  public.cancelar_nota(uuid, text),
  public.reenviar_nota(uuid),
  public.notas_do_mes(uuid, date),
  public.resumo_fiscal(uuid, date),
  public.minhas_notas(uuid)
to authenticated;
