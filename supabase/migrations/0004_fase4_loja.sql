-- =============================================================================
-- Gymbra — Fase 4: Loja e estoque
-- Suplementos, bebidas, roupas e acessórios: cadastro com estoque e custo médio,
-- venda no balcão à vista ou lançada na conta do aluno, entrada de compra,
-- ajuste de estoque e relatório com margem. Usa o caixa da Fase 3.
-- Rode depois de 0001, 0002 e 0003.
-- =============================================================================

do $$ begin
  create type public.tipo_movimento_estoque as enum ('entrada', 'venda', 'ajuste', 'devolucao', 'perda');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.status_venda as enum ('concluida', 'cancelada');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Produtos
-- ---------------------------------------------------------------------------
-- 24.000 vira "24"; 1.500 vira "1,5"
create or replace function public.quantidade_texto(v numeric)
returns text language sql immutable as $$
  select replace(rtrim(rtrim(to_char(coalesce(v, 0), 'FM999999990.999'), '0'), '.'), '.', ',')
$$;


create table if not exists public.produtos (
  id              uuid primary key default gen_random_uuid(),
  academia_id     uuid not null references public.academias (id) on delete cascade,
  nome            text not null check (length(btrim(nome)) >= 2),
  descricao       text,
  categoria       text not null,
  codigo_barras   text check (codigo_barras ~ '^[0-9]{6,20}$'),
  unidade         text not null default 'un',
  preco_venda     numeric(10, 2) not null check (preco_venda >= 0),
  custo_medio     numeric(10, 4) not null default 0 check (custo_medio >= 0),
  estoque         numeric(12, 3) not null default 0,
  estoque_minimo  numeric(12, 3) not null default 0 check (estoque_minimo >= 0),
  controla_estoque boolean not null default true,
  centro_custo    public.area_academia,
  ativo           boolean not null default true,
  criado_em       timestamptz not null default now()
);
create unique index if not exists produtos_codigo_unico on public.produtos (academia_id, codigo_barras) where codigo_barras is not null;
create index if not exists produtos_academia_idx on public.produtos (academia_id, ativo, nome);

create table if not exists public.movimentos_estoque (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  produto_id    uuid not null references public.produtos (id) on delete cascade,
  tipo          public.tipo_movimento_estoque not null,
  quantidade    numeric(12, 3) not null,            -- positivo entra, negativo sai
  custo_unitario numeric(10, 4),
  saldo_depois  numeric(12, 3) not null,
  venda_id      uuid,
  motivo        text,
  criado_por    uuid default auth.uid() references auth.users (id),
  criado_em     timestamptz not null default now()
);
create index if not exists movimentos_produto_idx on public.movimentos_estoque (produto_id, criado_em desc);

-- ---------------------------------------------------------------------------
-- Vendas
-- ---------------------------------------------------------------------------
create table if not exists public.vendas (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  unidade_id    uuid references public.unidades (id) on delete set null,
  numero        bigint generated always as identity,
  aluno_id      uuid references public.alunos (id) on delete set null,
  cliente_nome  text,
  data          date not null default current_date,
  subtotal      numeric(10, 2) not null check (subtotal >= 0),
  desconto      numeric(10, 2) not null default 0 check (desconto >= 0),
  total         numeric(10, 2) not null check (total >= 0),
  custo_total   numeric(10, 2) not null default 0,
  forma         public.forma_pagamento,              -- vazio = lançada na conta do aluno
  cobranca_id   uuid references public.cobrancas (id) on delete set null,
  status        public.status_venda not null default 'concluida',
  cancelada_em  timestamptz,
  motivo_cancelamento text,
  observacao    text,
  vendido_por   uuid default auth.uid() references auth.users (id),
  criado_em     timestamptz not null default now(),
  check (desconto <= subtotal)
  -- forma preenchida = paga na hora; vazia = lançada na conta, com cobranca_id (garantido por registrar_venda)
);
create index if not exists vendas_academia_idx on public.vendas (academia_id, data desc);
create index if not exists vendas_aluno_idx on public.vendas (aluno_id);

create table if not exists public.itens_venda (
  id             uuid primary key default gen_random_uuid(),
  academia_id    uuid not null references public.academias (id) on delete cascade,
  venda_id       uuid not null references public.vendas (id) on delete cascade,
  produto_id     uuid references public.produtos (id) on delete set null,
  nome           text not null,
  quantidade     numeric(12, 3) not null check (quantidade > 0),
  preco_unitario numeric(10, 2) not null check (preco_unitario >= 0),
  custo_unitario numeric(10, 4) not null default 0,
  centro_custo   public.area_academia,
  total          numeric(10, 2) not null
);
create index if not exists itens_venda_idx on public.itens_venda (venda_id);
create index if not exists itens_produto_idx on public.itens_venda (produto_id);

alter table public.movimentos_estoque
  drop constraint if exists movimentos_estoque_venda_fk;
alter table public.movimentos_estoque
  add constraint movimentos_estoque_venda_fk foreign key (venda_id) references public.vendas (id) on delete set null;

alter table public.cobrancas add column if not exists venda_id uuid references public.vendas (id) on delete set null;
alter table public.lancamentos add column if not exists venda_id uuid references public.vendas (id) on delete set null;
create index if not exists lancamentos_venda_idx on public.lancamentos (venda_id);

-- Vendas com o nome de quem comprou e a situação do pagamento
create or replace view public.v_vendas with (security_invoker = true) as
select v.*,
  coalesce(al.nome, v.cliente_nome, 'Cliente avulso') as comprador,
  al.telefone as aluno_telefone,
  v.total - v.custo_total as lucro,
  (select string_agg(public.quantidade_texto(i.quantidade) || '× ' || i.nome, ', ' order by i.nome) from public.itens_venda i where i.venda_id = v.id) as itens,
  case
    when v.status = 'cancelada' then 'cancelada'
    when v.forma is not null then 'paga'
    when c.status = 'paga' then 'paga'
    when c.status = 'cancelada' then 'cancelada'
    else 'a_receber'
  end as pagamento
from public.vendas v
left join public.alunos al on al.id = v.aluno_id
left join public.cobrancas c on c.id = v.cobranca_id;

-- ---------------------------------------------------------------------------
-- Regras de segurança
-- ---------------------------------------------------------------------------
alter table public.produtos           enable row level security;
alter table public.movimentos_estoque enable row level security;
alter table public.vendas             enable row level security;
alter table public.itens_venda        enable row level security;

drop policy if exists produtos_leitura on public.produtos;
create policy produtos_leitura on public.produtos for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists produtos_insercao on public.produtos;
create policy produtos_insercao on public.produtos for insert to authenticated
  with check (public.pode_gerir(academia_id) and public.academia_ativa(academia_id) and estoque = 0 and custo_medio = 0);
drop policy if exists produtos_edicao on public.produtos;
create policy produtos_edicao on public.produtos for update to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

drop policy if exists movimentos_leitura on public.movimentos_estoque;
create policy movimentos_leitura on public.movimentos_estoque for select to authenticated using (public.pode_atender(academia_id));
drop policy if exists vendas_leitura on public.vendas;
create policy vendas_leitura on public.vendas for select to authenticated using (public.pode_atender(academia_id));
drop policy if exists itens_leitura on public.itens_venda;
create policy itens_leitura on public.itens_venda for select to authenticated using (public.pode_atender(academia_id));
-- gravação de estoque e vendas: só pelas funções abaixo

-- Lançamento manual não pode se passar por venda
drop policy if exists lancamentos_insercao on public.lancamentos;
create policy lancamentos_insercao on public.lancamentos for insert to authenticated
  with check (
    public.pode_atender(academia_id) and public.academia_ativa(academia_id)
    and (tipo = 'entrada' or public.pode_gerir(academia_id))
    and cobranca_id is null and conta_id is null and venda_id is null and estornado_em is null
    and (unidade_id is null or exists (select 1 from public.unidades u where u.id = unidade_id and u.academia_id = lancamentos.academia_id))
  );

-- Estoque não pode ser mexido direto pelo aplicativo, nem por quem edita o produto
create or replace function public.proteger_estoque()
returns trigger language plpgsql as $$
begin
  if current_user in ('authenticated', 'anon') then
    new.estoque := old.estoque;
    new.custo_medio := old.custo_medio;
  end if;
  return new;
end $$;
drop trigger if exists proteger_estoque_produto on public.produtos;
create trigger proteger_estoque_produto before update on public.produtos
for each row execute function public.proteger_estoque();

-- ---------------------------------------------------------------------------
-- Movimentação de estoque
-- ---------------------------------------------------------------------------
create or replace function public.mover_estoque(
  p_produto uuid, p_tipo public.tipo_movimento_estoque, p_quantidade numeric,
  p_custo numeric default null, p_venda uuid default null, p_motivo text default null
) returns numeric language plpgsql security definer set search_path = public as $$
declare
  v_p public.produtos%rowtype;
  v_saldo numeric;
  v_custo numeric;
begin
  select * into v_p from public.produtos where id = p_produto for update;
  if not found then raise exception 'Produto não encontrado.' using errcode = 'P0002'; end if;
  if not v_p.controla_estoque then return null; end if;

  v_saldo := v_p.estoque + p_quantidade;
  if v_saldo < 0 then
    raise exception 'Estoque insuficiente de %: há % % e a saída é de %.', v_p.nome,
      public.quantidade_texto(v_p.estoque), v_p.unidade, public.quantidade_texto(-p_quantidade)
      using errcode = '22023';
  end if;

  v_custo := v_p.custo_medio;
  if p_quantidade > 0 and p_custo is not null then
    -- custo médio ponderado
    v_custo := case when v_saldo > 0 then (greatest(v_p.estoque, 0) * v_p.custo_medio + p_quantidade * p_custo) / (greatest(v_p.estoque, 0) + p_quantidade) else p_custo end;
  end if;

  update public.produtos set estoque = v_saldo, custo_medio = round(v_custo, 4) where id = p_produto;
  insert into public.movimentos_estoque (academia_id, produto_id, tipo, quantidade, custo_unitario, saldo_depois, venda_id, motivo, criado_por)
  values (v_p.academia_id, p_produto, p_tipo, p_quantidade, coalesce(p_custo, v_p.custo_medio), v_saldo, p_venda, nullif(btrim(coalesce(p_motivo, '')), ''), auth.uid());
  return v_saldo;
end $$;

-- Entrada de compra: soma ao estoque e, se quiser, já registra o pagamento ao fornecedor
create or replace function public.entrada_estoque(
  p_produto uuid, p_quantidade numeric, p_custo_unitario numeric,
  p_pagamento text default 'nenhum',                  -- 'caixa', 'conta' ou 'nenhum'
  p_forma public.forma_pagamento default null,
  p_fornecedor text default null,
  p_vencimento date default null,
  p_obs text default null
) returns numeric language plpgsql security definer set search_path = public as $$
declare
  v_p public.produtos%rowtype;
  v_total numeric;
  v_saldo numeric;
begin
  select * into v_p from public.produtos where id = p_produto;
  if not found then raise exception 'Produto não encontrado.' using errcode = 'P0002'; end if;
  perform public.exigir_gestao(v_p.academia_id);
  if p_quantidade is null or p_quantidade <= 0 then raise exception 'Quantidade inválida.' using errcode = '22023'; end if;
  if p_custo_unitario is null or p_custo_unitario < 0 then raise exception 'Custo inválido.' using errcode = '22023'; end if;
  if p_pagamento not in ('caixa', 'conta', 'nenhum') then raise exception 'Forma de registro inválida.' using errcode = '22023'; end if;
  if p_pagamento = 'caixa' and p_forma is null then raise exception 'Informe como a compra foi paga.' using errcode = '22023'; end if;

  v_total := round(p_quantidade * p_custo_unitario, 2);
  v_saldo := public.mover_estoque(p_produto, 'entrada', p_quantidade, p_custo_unitario, null,
    coalesce('Compra' || coalesce(' — ' || p_fornecedor, ''), 'Compra') || coalesce(' · ' || p_obs, ''));

  if p_pagamento = 'caixa' and v_total > 0 then
    insert into public.lancamentos (academia_id, data, tipo, valor, forma, centro_custo, categoria, descricao, criado_por)
    values (v_p.academia_id, current_date, 'saida', v_total, p_forma, v_p.centro_custo, 'Compra de produtos',
      v_p.nome || coalesce(' — ' || p_fornecedor, ''), auth.uid());
  elsif p_pagamento = 'conta' and v_total > 0 then
    insert into public.contas_pagar (academia_id, descricao, fornecedor, categoria, centro_custo, vencimento, valor, observacao, criado_por)
    values (v_p.academia_id, 'Compra de ' || v_p.nome, p_fornecedor, 'Compra de produtos', v_p.centro_custo,
      coalesce(p_vencimento, current_date), v_total, p_obs, auth.uid());
  end if;
  return v_saldo;
end $$;

create or replace function public.ajustar_estoque(p_produto uuid, p_novo_saldo numeric, p_motivo text)
returns numeric language plpgsql security definer set search_path = public as $$
declare v_p public.produtos%rowtype;
begin
  select * into v_p from public.produtos where id = p_produto;
  if not found then raise exception 'Produto não encontrado.' using errcode = 'P0002'; end if;
  perform public.exigir_gestao(v_p.academia_id);
  if p_novo_saldo is null or p_novo_saldo < 0 then raise exception 'Saldo inválido.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo do ajuste (contagem, perda, quebra).' using errcode = '22023'; end if;
  if not v_p.controla_estoque then raise exception 'Este produto não controla estoque.' using errcode = '22023'; end if;
  if p_novo_saldo = v_p.estoque then return v_p.estoque; end if;
  return public.mover_estoque(p_produto,
    (case when p_novo_saldo < v_p.estoque then 'perda' else 'ajuste' end)::public.tipo_movimento_estoque,
    p_novo_saldo - v_p.estoque, null, null, btrim(p_motivo));
end $$;

-- ---------------------------------------------------------------------------
-- Venda
-- ---------------------------------------------------------------------------
-- p_itens: [{"produto": uuid, "quantidade": n, "preco": n}]
-- p_forma preenchida = pago na hora (entra no caixa); vazia = lançada na conta do aluno
create or replace function public.registrar_venda(
  p_itens jsonb,
  p_forma public.forma_pagamento default null,
  p_aluno uuid default null,
  p_desconto numeric default 0,
  p_vencimento date default null,
  p_cliente text default null,
  p_unidade uuid default null,
  p_obs text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_acad    uuid;
  v_venda   uuid;
  v_item    jsonb;
  v_p       public.produtos%rowtype;
  v_qtd     numeric;
  v_preco   numeric;
  v_sub     numeric := 0;
  v_custo   numeric := 0;
  v_total   numeric;
  v_desc    numeric := coalesce(p_desconto, 0);
  v_cob     uuid;
  v_fator   numeric;
  v_resto   numeric;
  v_centro  record;
  v_al      public.alunos%rowtype;
begin
  if p_itens is null or jsonb_typeof(p_itens) <> 'array' or jsonb_array_length(p_itens) = 0 then
    raise exception 'A venda está sem itens.' using errcode = '22023';
  end if;
  if p_aluno is not null then
    select * into v_al from public.alunos where id = p_aluno;
    if not found then raise exception 'Aluno não encontrado.' using errcode = 'P0002'; end if;
    v_acad := v_al.academia_id;
  else
    select academia_id into v_acad from public.produtos where id = (p_itens->0->>'produto')::uuid;
    if v_acad is null then raise exception 'Produto não encontrado.' using errcode = 'P0002'; end if;
  end if;
  perform public.exigir_atendimento(v_acad);
  if p_forma is null and p_aluno is null then
    raise exception 'Para lançar na conta, escolha o aluno. Sem aluno, informe a forma de pagamento.' using errcode = '22023';
  end if;
  if v_desc < 0 then raise exception 'Desconto inválido.' using errcode = '22023'; end if;
  if p_unidade is not null and not exists (select 1 from public.unidades where id = p_unidade and academia_id = v_acad) then
    raise exception 'Unidade inválida.' using errcode = '22023';
  end if;

  insert into public.vendas (academia_id, unidade_id, aluno_id, cliente_nome, subtotal, desconto, total, forma, observacao)
  values (v_acad, coalesce(p_unidade, v_al.unidade_id), p_aluno, nullif(btrim(coalesce(p_cliente, '')), ''), 0, 0, 0, p_forma,
    nullif(btrim(coalesce(p_obs, '')), ''))
  returning id into v_venda;

  for v_item in select * from jsonb_array_elements(p_itens) loop
    select * into v_p from public.produtos where id = (v_item->>'produto')::uuid and academia_id = v_acad;
    if not found then raise exception 'Produto não encontrado na venda.' using errcode = 'P0002'; end if;
    if not v_p.ativo then raise exception 'O produto % está inativo.', v_p.nome using errcode = '22023'; end if;
    v_qtd := round((v_item->>'quantidade')::numeric, 3);
    if v_qtd is null or v_qtd <= 0 then raise exception 'Quantidade inválida em %.', v_p.nome using errcode = '22023'; end if;
    v_preco := round(coalesce((v_item->>'preco')::numeric, v_p.preco_venda), 2);
    if v_preco < 0 then raise exception 'Preço inválido em %.', v_p.nome using errcode = '22023'; end if;

    perform public.mover_estoque(v_p.id, 'venda', -v_qtd, null, v_venda, null);
    insert into public.itens_venda (academia_id, venda_id, produto_id, nome, quantidade, preco_unitario, custo_unitario, centro_custo, total)
    values (v_acad, v_venda, v_p.id, v_p.nome, v_qtd, v_preco, v_p.custo_medio, v_p.centro_custo, round(v_qtd * v_preco, 2));
    v_sub := v_sub + round(v_qtd * v_preco, 2);
    v_custo := v_custo + round(v_qtd * v_p.custo_medio, 2);
  end loop;

  if v_desc > v_sub then raise exception 'O desconto é maior que o valor da venda.' using errcode = '22023'; end if;
  v_total := v_sub - v_desc;
  update public.vendas set subtotal = v_sub, desconto = v_desc, total = v_total, custo_total = v_custo where id = v_venda;

  if p_forma is not null then
    if v_total > 0 then
      -- o dinheiro entra no caixa, dividido pelos centros de custo dos itens (o resto fica no maior)
      v_resto := v_total;
      for v_centro in
        select i.centro_custo,
               round(sum(i.total) * v_total / v_sub, 2) as valor,
               string_agg(public.quantidade_texto(i.quantidade) || '× ' || i.nome, ', ' order by i.nome) as descricao,
               row_number() over (order by sum(i.total) desc, i.centro_custo nulls last) as posicao,
               count(*) over () as quantos
        from public.itens_venda i where i.venda_id = v_venda group by i.centro_custo
      loop
        v_fator := case when v_centro.posicao = v_centro.quantos then v_resto else v_centro.valor end;
        v_resto := v_resto - v_fator;
        if v_fator > 0 then
          insert into public.lancamentos (academia_id, unidade_id, data, tipo, valor, forma, centro_custo, categoria, descricao, venda_id, criado_por)
          values (v_acad, coalesce(p_unidade, v_al.unidade_id), current_date, 'entrada', v_fator, p_forma,
            v_centro.centro_custo, 'Loja', v_centro.descricao, v_venda, auth.uid());
        end if;
      end loop;
    end if;
  else
    insert into public.cobrancas (academia_id, unidade_id, aluno_id, tipo, descricao, vencimento, valor, areas, venda_id)
    values (v_acad, coalesce(p_unidade, v_al.unidade_id), p_aluno, 'avulsa',
      'Loja — ' || coalesce((select string_agg(public.quantidade_texto(i.quantidade) || '× ' || i.nome, ', ' order by i.nome) from public.itens_venda i where i.venda_id = v_venda), 'compra'),
      coalesce(p_vencimento, current_date), v_total,
      coalesce((select array_agg(distinct i.centro_custo) filter (where i.centro_custo is not null) from public.itens_venda i where i.venda_id = v_venda), '{}'),
      v_venda)
    returning id into v_cob;
    update public.vendas set cobranca_id = v_cob where id = v_venda;
  end if;
  return v_venda;
end $$;

create or replace function public.cancelar_venda(p_venda uuid, p_motivo text)
returns void language plpgsql security definer set search_path = public as $$
declare
  v_v public.vendas%rowtype;
  v_i public.itens_venda%rowtype;
  v_c public.cobrancas%rowtype;
begin
  select * into v_v from public.vendas where id = p_venda for update;
  if not found then raise exception 'Venda não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_gestao(v_v.academia_id);
  if v_v.status = 'cancelada' then raise exception 'Esta venda já foi cancelada.' using errcode = '22023'; end if;
  if length(btrim(coalesce(p_motivo, ''))) < 3 then raise exception 'Informe o motivo do cancelamento.' using errcode = '22023'; end if;

  if v_v.cobranca_id is not null then
    select * into v_c from public.cobrancas where id = v_v.cobranca_id;
    if v_c.status = 'paga' then
      raise exception 'A cobrança desta venda já foi recebida. Estorne o recebimento antes de cancelar a venda.' using errcode = '22023';
    end if;
    update public.cobrancas set status = 'cancelada', cancelada_em = now(), motivo_cancelamento = 'Venda cancelada'
    where id = v_v.cobranca_id and status = 'aberta';
  else
    update public.lancamentos set estornado_em = now(), estornado_por = auth.uid()
    where venda_id = p_venda and estornado_em is null;
  end if;

  for v_i in select * from public.itens_venda where venda_id = p_venda loop
    if v_i.produto_id is not null then
      perform public.mover_estoque(v_i.produto_id, 'devolucao', v_i.quantidade, null, p_venda, 'Venda cancelada');
    end if;
  end loop;

  update public.vendas set status = 'cancelada', cancelada_em = now(), motivo_cancelamento = btrim(p_motivo) where id = p_venda;
end $$;

-- A baixa de uma cobrança de venda entra no caixa como "Loja"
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
  if v_c.status = 'paga' then return false; end if;
  if p_valor is null or p_valor <= 0 then raise exception 'Valor inválido.' using errcode = '22023'; end if;

  update public.cobrancas set status = 'paga', pago_em = p_data, valor_pago = p_valor, forma = p_forma,
    recebido_por = p_usuario, mp_payment_id = coalesce(p_mp_payment_id, mp_payment_id),
    observacao = coalesce(nullif(btrim(coalesce(p_obs, '')), ''), observacao),
    cancelada_em = null, motivo_cancelamento = null
  where id = p_cobranca;

  v_cat := case when v_c.venda_id is not null then 'Loja'
                else case v_c.tipo when 'mensalidade' then 'Mensalidades' when 'matricula' then 'Matrículas'
                                   when 'multa' then 'Multas' else 'Receitas avulsas' end end;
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

-- ---------------------------------------------------------------------------
-- Relatório da loja
-- ---------------------------------------------------------------------------
create or replace function public.relatorio_loja(p_academia uuid, p_inicio date, p_fim date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.pode_gerir(p_academia) then
    raise exception 'Só o dono ou o coordenador pode ver o relatório da loja.' using errcode = '42501';
  end if;
  with vd as (
    select * from public.vendas where academia_id = p_academia and data between p_inicio and p_fim and status = 'concluida'
  ), it as (
    select i.*, p.categoria from public.itens_venda i
    join vd on vd.id = i.venda_id
    left join public.produtos p on p.id = i.produto_id
  )
  select jsonb_build_object(
    'faturamento', (select coalesce(sum(total), 0) from vd),
    'custo', (select coalesce(sum(custo_total), 0) from vd),
    'lucro', (select coalesce(sum(total - custo_total), 0) from vd),
    'vendas', (select count(*) from vd),
    'ticket_medio', (select case when count(*) > 0 then round(sum(total) / count(*), 2) else 0 end from vd),
    'a_receber', (select coalesce(sum(c.valor), 0) from vd join public.cobrancas c on c.id = vd.cobranca_id where c.status = 'aberta'),
    'itens', coalesce((select jsonb_agg(x order by (x->>'valor')::numeric desc) from (
        select jsonb_build_object('nome', nome, 'quantidade', sum(quantidade), 'valor', sum(total),
          'lucro', round(sum(total - quantidade * custo_unitario), 2)) as x
        from it group by nome) t), '[]'::jsonb),
    'categorias', coalesce((select jsonb_agg(x order by (x->>'valor')::numeric desc) from (
        select jsonb_build_object('categoria', coalesce(categoria, 'Sem categoria'), 'valor', sum(total)) as x
        from it group by categoria) t), '[]'::jsonb),
    'estoque_valor', (select round(coalesce(sum(estoque * custo_medio), 0), 2) from public.produtos where academia_id = p_academia and ativo and controla_estoque),
    'estoque_baixo', (select count(*) from public.produtos where academia_id = p_academia and ativo and controla_estoque and estoque <= estoque_minimo)
  ) into v;
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
revoke execute on function public.mover_estoque(uuid, public.tipo_movimento_estoque, numeric, numeric, uuid, text) from public, anon, authenticated;
revoke execute on function public.proteger_estoque() from public, anon;
revoke execute on function public.entrada_estoque(uuid, numeric, numeric, text, public.forma_pagamento, text, date, text) from public, anon;
revoke execute on function public.ajustar_estoque(uuid, numeric, text) from public, anon;
revoke execute on function public.registrar_venda(jsonb, public.forma_pagamento, uuid, numeric, date, text, uuid, text) from public, anon;
revoke execute on function public.cancelar_venda(uuid, text) from public, anon;
revoke execute on function public.relatorio_loja(uuid, date, date) from public, anon;

grant execute on function public.entrada_estoque(uuid, numeric, numeric, text, public.forma_pagamento, text, date, text) to authenticated;
grant execute on function public.ajustar_estoque(uuid, numeric, text) to authenticated;
grant execute on function public.registrar_venda(jsonb, public.forma_pagamento, uuid, numeric, date, text, uuid, text) to authenticated;
grant execute on function public.cancelar_venda(uuid, text) to authenticated;
grant execute on function public.relatorio_loja(uuid, date, date) to authenticated;

grant select, insert, update on public.produtos to authenticated;
grant select on public.movimentos_estoque, public.vendas, public.itens_venda, public.v_vendas to authenticated;
grant all on public.produtos, public.movimentos_estoque, public.vendas, public.itens_venda to service_role;
