-- =============================================================================
-- Gymbra — modo suporte, boleto e Pix da assinatura, e o que faltava no painel
-- da Medeiros Labs.
-- Rode depois de 0001 a 0020.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Modo suporte: entrar na academia para ajudar, com hora marcada e registro
-- ---------------------------------------------------------------------------
-- Entrar na conta de um cliente não pode ser silencioso. Cada entrada tem
-- motivo escrito, prazo curto e fica registrada: a academia vê quem entrou,
-- quando e por quê.
create table if not exists public.sessoes_suporte (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  usuario_id  uuid not null references auth.users (id) on delete cascade,
  motivo      text not null check (length(btrim(motivo)) >= 10),
  somente_leitura boolean not null default true,
  inicio      timestamptz not null default now(),
  vale_ate    timestamptz not null default now() + interval '2 hours',
  encerrada_em timestamptz
);
create index if not exists sessoes_suporte_idx
  on public.sessoes_suporte (academia_id, inicio desc);
create index if not exists sessoes_suporte_ativa_idx
  on public.sessoes_suporte (usuario_id, academia_id) where encerrada_em is null;

create or replace function public.suporte_ativo(p_academia uuid)
returns public.sessoes_suporte language sql stable security definer set search_path = public as $$
  select s.* from public.sessoes_suporte s
   where s.academia_id = p_academia and s.usuario_id = auth.uid()
     and s.encerrada_em is null and s.vale_ate > now()
   order by s.inicio desc limit 1
$$;

-- O papel passa a reconhecer a sessão de suporte. Mexer aqui faz todo o resto
-- do sistema reconhecer junto, sem precisar alterar regra por regra.
create or replace function public.papel_em(p_academia uuid)
returns public.papel_membro language sql stable security definer set search_path = public as $$
  select coalesce(
    (select papel from public.membros
      where academia_id = p_academia and usuario_id = auth.uid() and ativo),
    (select 'dono'::public.papel_membro from public.sessoes_suporte s
      where s.academia_id = p_academia and s.usuario_id = auth.uid()
        and s.encerrada_em is null and s.vale_ate > now()
        and public.eh_admin_plataforma()
      limit 1)
  )
$$;

-- Em modo somente leitura o suporte enxerga tudo e não altera nada.
create or replace function public.pode_gravar(p_academia uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.membros m
                  where m.academia_id = p_academia and m.usuario_id = auth.uid() and m.ativo)
      then true
    else coalesce((select not s.somente_leitura from public.suporte_ativo(p_academia) s), false)
  end
$$;

create or replace function public.entrar_no_suporte(
  p_academia uuid, p_motivo text, p_somente_leitura boolean default true,
  p_horas integer default 2
) returns public.sessoes_suporte language plpgsql security definer set search_path = public as $$
declare v_s public.sessoes_suporte;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Só a Medeiros Labs entra em modo suporte.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 10 then
    raise exception 'Escreva o motivo da entrada, com pelo menos 10 letras. Isso fica registrado para a academia ver.'
      using errcode = '22023';
  end if;
  if not exists (select 1 from public.academias where id = p_academia) then
    raise exception 'Academia não encontrada.' using errcode = 'P0002';
  end if;
  -- encerra qualquer sessão anterior aberta
  update public.sessoes_suporte set encerrada_em = now()
   where usuario_id = auth.uid() and encerrada_em is null;
  insert into public.sessoes_suporte (academia_id, usuario_id, motivo, somente_leitura, vale_ate)
  values (p_academia, auth.uid(), btrim(p_motivo), coalesce(p_somente_leitura, true),
          now() + make_interval(hours => least(greatest(coalesce(p_horas, 2), 1), 8)))
  returning * into v_s;
  return v_s;
end $$;

create or replace function public.sair_do_suporte()
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  update public.sessoes_suporte set encerrada_em = now()
   where usuario_id = auth.uid() and encerrada_em is null;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- O que o suporte está vendo agora
create or replace function public.meu_suporte()
returns json language plpgsql stable security definer set search_path = public as $$
declare v_s public.sessoes_suporte; v_nome text;
begin
  select * into v_s from public.sessoes_suporte s
   where s.usuario_id = auth.uid() and s.encerrada_em is null and s.vale_ate > now()
   order by s.inicio desc limit 1;
  if v_s.id is null then return null; end if;
  select nome into v_nome from public.academias where id = v_s.academia_id;
  return json_build_object(
    'academia_id', v_s.academia_id, 'academia', v_nome, 'motivo', v_s.motivo,
    'somente_leitura', v_s.somente_leitura, 'vale_ate', v_s.vale_ate);
end $$;

-- A academia vê quem da Medeiros Labs entrou na conta dela
create or replace function public.entradas_do_suporte(p_academia uuid)
returns table (quem text, motivo text, somente_leitura boolean,
               inicio timestamptz, encerrada_em timestamptz)
language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.membros m
                  where m.academia_id = p_academia and m.usuario_id = auth.uid()
                    and m.ativo and m.papel = 'dono') then
    raise exception 'Só o dono da academia vê isso.' using errcode = '42501';
  end if;
  return query
    select coalesce(p.nome, 'Equipe Gymbra'), s.motivo, s.somente_leitura, s.inicio, s.encerrada_em
      from public.sessoes_suporte s
      left join public.perfis p on p.id = s.usuario_id
     where s.academia_id = p_academia
     order by s.inicio desc limit 50;
end $$;

-- ---------------------------------------------------------------------------
-- Faturas da assinatura: a academia paga por boleto, Pix ou cartão
-- ---------------------------------------------------------------------------
-- O débito recorrente no cartão não serve para toda academia: muita delas paga
-- tudo por boleto, e o contador pede o documento. Aqui a Medeiros Labs emite a
-- fatura do mês e a academia escolhe como pagar.
do $$ begin
  create type public.status_fatura as enum ('aberta', 'paga', 'vencida', 'cancelada');
exception when duplicate_object then null; end $$;

create table if not exists public.faturas_gymbra (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references public.academias (id) on delete cascade,
  competencia  date not null,
  descricao    text not null,
  valor        numeric(10,2) not null check (valor > 0),
  vencimento   date not null,
  status       public.status_fatura not null default 'aberta',
  forma        text check (forma in ('boleto', 'pix', 'cartao', 'transferencia', 'outro')),
  -- o que o Mercado Pago devolve
  mp_payment_id    text,
  link_boleto      text,
  linha_digitavel  text,
  pix_copia_cola   text,
  pix_qr           text,
  pago_em      timestamptz,
  valor_pago   numeric(10,2),
  observacao   text,
  criado_em    timestamptz not null default now(),
  unique (academia_id, competencia)
);
create index if not exists faturas_gymbra_idx on public.faturas_gymbra (academia_id, competencia desc);
create index if not exists faturas_gymbra_abertas_idx on public.faturas_gymbra (vencimento)
  where status = 'aberta';

create or replace function public.gerar_fatura(
  p_academia uuid, p_competencia date default null, p_vencimento date default null,
  p_valor numeric default null
) returns public.faturas_gymbra language plpgsql security definer set search_path = public as $$
declare v_f public.faturas_gymbra; v_comp date; v_valor numeric; v_faixa json; v_nome text;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Só a Medeiros Labs emite fatura.' using errcode = '42501';
  end if;
  select nome into v_nome from public.academias where id = p_academia;
  if v_nome is null then
    raise exception 'Academia não encontrada.' using errcode = 'P0002';
  end if;
  v_comp := date_trunc('month', coalesce(p_competencia, current_date))::date;

  if p_valor is not null then
    v_valor := p_valor;
  else
    v_faixa := public.faixa_da_academia(p_academia);
    if (v_faixa ->> 'sob_consulta')::boolean then
      raise exception 'Esta academia está na faixa sob consulta: informe o valor combinado.'
        using errcode = '22023';
    end if;
    v_valor := (v_faixa ->> 'preco_com_desconto')::numeric;
  end if;
  if coalesce(v_valor, 0) <= 0 then
    raise exception 'O valor da fatura precisa ser maior que zero.' using errcode = '22023';
  end if;

  insert into public.faturas_gymbra (academia_id, competencia, descricao, valor, vencimento)
  values (p_academia, v_comp,
          'Gymbra — assinatura de ' || to_char(v_comp, 'MM/YYYY'),
          round(v_valor, 2),
          coalesce(p_vencimento, (v_comp + interval '1 month' + interval '9 days')::date))
  on conflict (academia_id, competencia) do update
     set valor = excluded.valor, vencimento = excluded.vencimento
   where public.faturas_gymbra.status = 'aberta'
  returning * into v_f;
  if v_f.id is null then
    raise exception 'Já existe fatura paga ou cancelada nesta competência.' using errcode = '23505';
  end if;
  return v_f;
end $$;

-- Emite a fatura do mês para todas as academias que estão pagando
create or replace function public.gerar_faturas_do_mes(p_competencia date default null)
returns json language plpgsql security definer set search_path = public as $$
declare v_r record; v_feitas integer := 0; v_pulei integer := 0; v_motivos text[] := '{}';
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Só a Medeiros Labs emite fatura.' using errcode = '42501';
  end if;
  for v_r in
    select a.id, a.nome from public.academias a
     where a.status = 'ativa'
     order by a.nome
  loop
    begin
      perform public.gerar_fatura(v_r.id, p_competencia);
      v_feitas := v_feitas + 1;
    exception when others then
      v_pulei := v_pulei + 1;
      if coalesce(array_length(v_motivos, 1), 0) < 20 then
        v_motivos := v_motivos || (v_r.nome || ': ' || SQLERRM);
      end if;
    end;
  end loop;
  return json_build_object('geradas', v_feitas, 'puladas', v_pulei, 'motivos', to_json(v_motivos));
end $$;

create or replace function public.guardar_pagamento_fatura(
  p_fatura uuid, p_payment text, p_forma text,
  p_boleto text default null, p_linha text default null,
  p_pix text default null, p_qr text default null
) returns public.faturas_gymbra language plpgsql security definer set search_path = public as $$
declare v_f public.faturas_gymbra;
begin
  update public.faturas_gymbra
     set mp_payment_id = p_payment, forma = p_forma,
         link_boleto = coalesce(p_boleto, link_boleto),
         linha_digitavel = coalesce(p_linha, linha_digitavel),
         pix_copia_cola = coalesce(p_pix, pix_copia_cola),
         pix_qr = coalesce(p_qr, pix_qr)
   where id = p_fatura returning * into v_f;
  if v_f.id is null then
    raise exception 'Fatura não encontrada.' using errcode = 'P0002';
  end if;
  return v_f;
end $$;

create or replace function public.baixar_fatura(
  p_payment text, p_valor numeric, p_quando timestamptz default now()
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_f public.faturas_gymbra;
begin
  update public.faturas_gymbra
     set status = 'paga', pago_em = p_quando, valor_pago = p_valor
   where mp_payment_id = p_payment and status = 'aberta'
  returning * into v_f;
  if v_f.id is null then return null; end if;
  -- pagamento em dia devolve a academia ao ar
  update public.academias set status = 'ativa' where id = v_f.academia_id and status <> 'ativa';
  return v_f.id;
end $$;

create or replace function public.baixar_fatura_na_mao(
  p_fatura uuid, p_forma text, p_valor numeric default null
) returns public.faturas_gymbra language plpgsql security definer set search_path = public as $$
declare v_f public.faturas_gymbra;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Só a Medeiros Labs dá baixa em fatura.' using errcode = '42501';
  end if;
  select * into v_f from public.faturas_gymbra where id = p_fatura;
  if v_f.id is null then
    raise exception 'Fatura não encontrada.' using errcode = 'P0002';
  end if;
  if v_f.status = 'paga' then
    raise exception 'Esta fatura já está paga.' using errcode = '22023';
  end if;
  update public.faturas_gymbra
     set status = 'paga', pago_em = now(), valor_pago = coalesce(p_valor, v_f.valor),
         forma = coalesce(p_forma, 'outro')
   where id = p_fatura returning * into v_f;
  update public.academias set status = 'ativa' where id = v_f.academia_id and status <> 'ativa';
  return v_f;
end $$;

create or replace function public.cancelar_fatura(p_fatura uuid, p_motivo text)
returns public.faturas_gymbra language plpgsql security definer set search_path = public as $$
declare v_f public.faturas_gymbra;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Só a Medeiros Labs cancela fatura.' using errcode = '42501';
  end if;
  if length(btrim(coalesce(p_motivo, ''))) < 5 then
    raise exception 'Diga o motivo do cancelamento.' using errcode = '22023';
  end if;
  update public.faturas_gymbra
     set status = 'cancelada', observacao = btrim(p_motivo)
   where id = p_fatura and status <> 'paga' returning * into v_f;
  if v_f.id is null then
    raise exception 'Fatura não encontrada, ou já está paga.' using errcode = 'P0002';
  end if;
  return v_f;
end $$;

-- Marca como vencida o que passou do prazo
create or replace function public.vencer_faturas()
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  update public.faturas_gymbra set status = 'vencida'
   where status = 'aberta' and vencimento < current_date;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

create or replace function public.faturas_da_plataforma(
  p_status public.status_fatura default null, p_limite integer default 100
) returns table (
  id uuid, academia_id uuid, academia text, competencia date, descricao text,
  valor numeric, vencimento date, status public.status_fatura, forma text,
  link_boleto text, pago_em timestamptz
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Só a Medeiros Labs vê as faturas.' using errcode = '42501';
  end if;
  return query
    select f.id, f.academia_id, a.nome, f.competencia, f.descricao, f.valor, f.vencimento,
           f.status, f.forma, f.link_boleto, f.pago_em
      from public.faturas_gymbra f join public.academias a on a.id = f.academia_id
     where p_status is null or f.status = p_status
     order by f.vencimento desc, a.nome
     limit least(coalesce(p_limite, 100), 500);
end $$;

-- As faturas da própria academia, para o dono pagar e dar ao contador
create or replace function public.minhas_faturas(p_academia uuid)
returns table (
  id uuid, competencia date, descricao text, valor numeric, vencimento date,
  status public.status_fatura, forma text, link_boleto text, linha_digitavel text,
  pix_copia_cola text, pago_em timestamptz
) language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.membros m
                  where m.academia_id = p_academia and m.usuario_id = auth.uid()
                    and m.ativo and m.papel = 'dono') then
    raise exception 'Só o dono da academia vê as faturas.' using errcode = '42501';
  end if;
  return query
    select f.id, f.competencia, f.descricao, f.valor, f.vencimento, f.status, f.forma,
           f.link_boleto, f.linha_digitavel, f.pix_copia_cola, f.pago_em
      from public.faturas_gymbra f
     where f.academia_id = p_academia
     order by f.competencia desc limit 24;
end $$;

-- ---------------------------------------------------------------------------
-- Ver o aplicativo do aluno sem ser o aluno
-- ---------------------------------------------------------------------------
-- O dono precisa ver o que o aluno vê, para treinar a equipe e conferir o que
-- foi montado. Isso é só leitura: nada é alterado pelo espelho.
create or replace function public.espelho_do_aluno(p_aluno uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_a public.alunos; v_json json;
begin
  select * into v_a from public.alunos where id = p_aluno;
  if v_a.id is null then
    raise exception 'Aluno não encontrado.' using errcode = 'P0002';
  end if;
  perform public.exigir_atendimento(v_a.academia_id);
  select json_build_object(
    'aluno_id', v_a.id,
    'nome', v_a.nome,
    'academia_id', v_a.academia_id,
    'tem_conta', v_a.usuario_id is not null,
    'matricula', (select json_build_object('plano', m.plano_nome, 'ate', m.data_fim, 'status', m.status)
                    from public.matriculas m
                   where m.aluno_id = v_a.id and m.status = 'ativa'
                   order by m.data_fim desc limit 1),
    'ficha', (select json_build_object('nome', f.nome, 'ate', f.validade)
                from public.fichas f where f.aluno_id = v_a.id and f.ativa
                order by f.criada_em desc limit 1),
    'cobrancas_abertas', (select count(*) from public.cobrancas c
                           where c.aluno_id = v_a.id and c.status = 'aberta'),
    'proximas_aulas', coalesce((select json_agg(x) from (
        select r.data, a.nome, a.hora from public.reservas r
          join public.aulas a on a.id = r.aula_id
         where r.aluno_id = v_a.id and r.data >= current_date and r.status = 'reservada'
         order by r.data, a.hora limit 5) x), '[]'::json),
    'saldo_credito', public.saldo_credito(v_a.id)
  ) into v_json;
  return v_json;
end $$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.sessoes_suporte enable row level security;
alter table public.faturas_gymbra  enable row level security;

drop policy if exists faturas_leitura_dono on public.faturas_gymbra;
create policy faturas_leitura_dono on public.faturas_gymbra for select to authenticated
  using (exists (select 1 from public.membros m
                  where m.academia_id = faturas_gymbra.academia_id
                    and m.usuario_id = auth.uid() and m.ativo and m.papel = 'dono'));

grant select on public.faturas_gymbra to authenticated;
grant all on public.sessoes_suporte, public.faturas_gymbra to service_role;

-- O Postgres concede execução a public por padrão: as funções de servidor e as
-- da plataforma precisam ser tiradas de lá, não só de authenticated.
revoke execute on function public.baixar_fatura(text, numeric, timestamptz) from public, anon, authenticated;
revoke execute on function public.guardar_pagamento_fatura(uuid, text, text, text, text, text, text)
  from public, anon, authenticated;
revoke execute on function public.vencer_faturas() from public, anon, authenticated;
revoke execute on function public.suporte_ativo(uuid) from public, anon;
revoke execute on function public.entrar_no_suporte(uuid, text, boolean, integer) from public, anon;
revoke execute on function public.sair_do_suporte() from public, anon;
revoke execute on function public.meu_suporte() from public, anon;
revoke execute on function public.entradas_do_suporte(uuid) from public, anon;
revoke execute on function public.gerar_fatura(uuid, date, date, numeric) from public, anon;
revoke execute on function public.gerar_faturas_do_mes(date) from public, anon;
revoke execute on function public.baixar_fatura_na_mao(uuid, text, numeric) from public, anon;
revoke execute on function public.cancelar_fatura(uuid, text) from public, anon;
revoke execute on function public.faturas_da_plataforma(public.status_fatura, integer) from public, anon;
revoke execute on function public.minhas_faturas(uuid) from public, anon;
revoke execute on function public.espelho_do_aluno(uuid) from public, anon;
revoke execute on function public.pode_gravar(uuid) from public, anon;

grant execute on function
  public.entrar_no_suporte(uuid, text, boolean, integer),
  public.sair_do_suporte(),
  public.meu_suporte(),
  public.entradas_do_suporte(uuid),
  public.gerar_fatura(uuid, date, date, numeric),
  public.gerar_faturas_do_mes(date),
  public.baixar_fatura_na_mao(uuid, text, numeric),
  public.cancelar_fatura(uuid, text),
  public.faturas_da_plataforma(public.status_fatura, integer),
  public.minhas_faturas(uuid),
  public.espelho_do_aluno(uuid),
  public.pode_gravar(uuid)
to authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('gymbra-vencer-faturas', '20 4 * * *', 'select public.vencer_faturas()');
  end if;
exception when others then null; end $$;
