-- =============================================================================
-- Gymbra — a tela de administração da Medeiros Labs
-- Códigos do livro, preço e dias de teste, e o que dá para fazer com cada
-- academia: estender o teste, liberar, bloquear.
-- Rode depois de 0001 a 0014.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- O primeiro administrador
-- ---------------------------------------------------------------------------
-- Enquanto não existe nenhum, a primeira pessoa que pedir vira administradora.
-- Depois disso, só quem já é pode convidar outra.
create or replace function public.assumir_plataforma()
returns public.admins_plataforma language plpgsql security definer set search_path = public as $$
declare v_a public.admins_plataforma; v_nome text;
begin
  if auth.uid() is null then
    raise exception 'Entre na sua conta primeiro.' using errcode = '42501';
  end if;
  if exists (select 1 from public.admins_plataforma) and not public.eh_admin_plataforma() then
    raise exception 'A plataforma já tem administrador. Peça para ele liberar o seu acesso.' using errcode = '42501';
  end if;
  select nome into v_nome from public.perfis where id = auth.uid();
  insert into public.admins_plataforma (usuario_id, nome) values (auth.uid(), v_nome)
  on conflict (usuario_id) do update set nome = coalesce(excluded.nome, public.admins_plataforma.nome)
  returning * into v_a;
  return v_a;
end $$;

create or replace function public.liberar_admin(p_email text)
returns public.admins_plataforma language plpgsql security definer set search_path = public as $$
declare v_id uuid; v_a public.admins_plataforma; v_nome text;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Este painel é da Medeiros Labs.' using errcode = '42501';
  end if;
  select id into v_id from auth.users where lower(email) = lower(btrim(p_email));
  if v_id is null then
    raise exception 'Ninguém com esse e-mail criou conta no Gymbra ainda.' using errcode = 'P0002';
  end if;
  select nome into v_nome from public.perfis where id = v_id;
  insert into public.admins_plataforma (usuario_id, nome) values (v_id, v_nome)
  on conflict (usuario_id) do nothing
  returning * into v_a;
  return v_a;
end $$;

create or replace function public.tirar_admin(p_usuario uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Este painel é da Medeiros Labs.' using errcode = '42501';
  end if;
  if p_usuario = auth.uid() then
    raise exception 'Você não pode tirar o próprio acesso.' using errcode = '22023';
  end if;
  delete from public.admins_plataforma where usuario_id = p_usuario;
end $$;

create or replace function public.admins_da_plataforma()
returns table (usuario_id uuid, nome text, email text, criado_em date)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Este painel é da Medeiros Labs.' using errcode = '42501';
  end if;
  return query
    select a.usuario_id, coalesce(a.nome, p.nome), u.email::text, a.criado_em::date
      from public.admins_plataforma a
      left join public.perfis p on p.id = a.usuario_id
      left join auth.users u on u.id = a.usuario_id
     order by a.criado_em;
end $$;

-- ---------------------------------------------------------------------------
-- Códigos do livro
-- ---------------------------------------------------------------------------
create or replace function public.listar_codigos_livro()
returns table (codigo text, descricao text, dias_teste integer, usos_max integer,
               usos integer, ativo boolean, criado_em date, academias integer)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Este painel é da Medeiros Labs.' using errcode = '42501';
  end if;
  return query
    select c.codigo, c.descricao, c.dias_teste, c.usos_max, c.usos, c.ativo, c.criado_em::date,
           (select count(*)::integer from public.academias a where a.codigo_livro = c.codigo)
      from public.codigos_livro c
     order by c.criado_em desc;
end $$;

create or replace function public.criar_codigo_livro(
  p_codigo text, p_descricao text default null,
  p_dias integer default null, p_usos_max integer default null
) returns public.codigos_livro language plpgsql security definer set search_path = public as $$
declare v_c public.codigos_livro; v_cod text;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Este painel é da Medeiros Labs.' using errcode = '42501';
  end if;
  v_cod := upper(btrim(coalesce(p_codigo, '')));
  if length(v_cod) < 4 then
    raise exception 'O código precisa de pelo menos 4 letras.' using errcode = '22023';
  end if;
  if exists (select 1 from public.codigos_livro c where c.codigo = v_cod) then
    raise exception 'Esse código já existe.' using errcode = '23505';
  end if;
  insert into public.codigos_livro (codigo, descricao, dias_teste, usos_max)
  values (v_cod, nullif(btrim(coalesce(p_descricao, '')), ''), p_dias, p_usos_max)
  returning * into v_c;
  return v_c;
end $$;

create or replace function public.mudar_codigo_livro(
  p_codigo text, p_ativo boolean default null,
  p_dias integer default null, p_usos_max integer default null, p_descricao text default null
) returns public.codigos_livro language plpgsql security definer set search_path = public as $$
declare v_c public.codigos_livro;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Este painel é da Medeiros Labs.' using errcode = '42501';
  end if;
  update public.codigos_livro set
    ativo = coalesce(p_ativo, ativo),
    dias_teste = coalesce(p_dias, dias_teste),
    usos_max = coalesce(p_usos_max, usos_max),
    descricao = coalesce(nullif(btrim(coalesce(p_descricao, '')), ''), descricao)
  where codigo = upper(btrim(p_codigo))
  returning * into v_c;
  if v_c.codigo is null then
    raise exception 'Código não encontrado.' using errcode = 'P0002';
  end if;
  return v_c;
end $$;

-- ---------------------------------------------------------------------------
-- Preço e dias de teste
-- ---------------------------------------------------------------------------
create or replace function public.ver_configuracoes_plataforma()
returns public.configuracoes_plataforma language plpgsql stable security definer set search_path = public as $$
declare v_c public.configuracoes_plataforma;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Este painel é da Medeiros Labs.' using errcode = '42501';
  end if;
  select * into v_c from public.configuracoes_plataforma limit 1;
  return v_c;
end $$;

create or replace function public.salvar_configuracoes_plataforma(
  p_dias_padrao integer default null, p_dias_livro integer default null, p_preco numeric default null
) returns public.configuracoes_plataforma language plpgsql security definer set search_path = public as $$
declare v_c public.configuracoes_plataforma;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Este painel é da Medeiros Labs.' using errcode = '42501';
  end if;
  if p_preco is not null and p_preco < 0 then
    raise exception 'O preço não pode ser negativo.' using errcode = '22023';
  end if;
  update public.configuracoes_plataforma set
    dias_teste_padrao = coalesce(p_dias_padrao, dias_teste_padrao),
    dias_teste_livro  = coalesce(p_dias_livro, dias_teste_livro),
    preco_assinatura  = coalesce(p_preco, preco_assinatura),
    atualizado_em = now()
  where id = true
  returning * into v_c;
  return v_c;
end $$;

-- ---------------------------------------------------------------------------
-- O que dá para fazer com uma academia
-- ---------------------------------------------------------------------------
create or replace function public.estender_teste(p_academia uuid, p_dias integer)
returns public.academias language plpgsql security definer set search_path = public as $$
declare v_a public.academias;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Este painel é da Medeiros Labs.' using errcode = '42501';
  end if;
  if p_dias is null or p_dias < 1 or p_dias > 365 then
    raise exception 'Informe de 1 a 365 dias.' using errcode = '22023';
  end if;
  update public.academias
     set teste_ate = greatest(coalesce(teste_ate, now()), now()) + make_interval(days => p_dias),
         status = case when status = 'cancelada' then 'teste'::public.status_assinatura else status end
   where id = p_academia returning * into v_a;
  if v_a.id is null then
    raise exception 'Academia não encontrada.' using errcode = 'P0002';
  end if;
  return v_a;
end $$;

create or replace function public.mudar_status_academia(p_academia uuid, p_status public.status_assinatura, p_motivo text default null)
returns public.academias language plpgsql security definer set search_path = public as $$
declare v_a public.academias;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Este painel é da Medeiros Labs.' using errcode = '42501';
  end if;
  update public.academias set status = p_status where id = p_academia returning * into v_a;
  if v_a.id is null then
    raise exception 'Academia não encontrada.' using errcode = 'P0002';
  end if;
  return v_a;
end $$;

-- A ficha de uma academia, para a Medeiros Labs acompanhar
create or replace function public.academia_na_plataforma(p_academia uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_json json;
begin
  if not public.eh_admin_plataforma() then
    raise exception 'Este painel é da Medeiros Labs.' using errcode = '42501';
  end if;
  select json_build_object(
    'id', a.id, 'nome', a.nome, 'cnpj', a.cnpj, 'cidade', a.cidade, 'uf', a.uf,
    'telefone', a.telefone, 'email', a.email, 'status', a.status,
    'criado_em', a.criado_em, 'teste_ate', a.teste_ate, 'pago_ate', a.pago_ate,
    'codigo_livro', a.codigo_livro, 'areas', a.areas,
    'equipe', (select count(*) from public.membros m where m.academia_id = a.id and m.ativo),
    'alunos', (select count(*) from public.alunos al where al.academia_id = a.id),
    'alunos_ativos', (select count(distinct m.aluno_id) from public.matriculas m
                       where m.academia_id = a.id and m.status = 'ativa'
                         and current_date between m.data_inicio and m.data_fim),
    'acessos_30d', (select count(*) from public.acessos ac
                     where ac.academia_id = a.id and ac.criado_em >= now() - interval '30 days'),
    'ultimo_acesso', (select max(ac.criado_em) from public.acessos ac where ac.academia_id = a.id),
    'recebido_30d', (select coalesce(sum(l.valor), 0) from public.lancamentos l
                      where l.academia_id = a.id and l.tipo = 'entrada'
                        and l.data >= current_date - 30),
    'usa', json_build_object(
      'aulas', (select count(*) from public.aulas x where x.academia_id = a.id and x.ativa),
      'fichas', (select count(*) from public.fichas x where x.academia_id = a.id and x.ativa),
      'produtos', (select count(*) from public.produtos x where x.academia_id = a.id and x.ativo),
      'catracas', (select count(*) from public.dispositivos x where x.academia_id = a.id and x.ativo),
      'alunos_no_app', (select count(*) from public.alunos x where x.academia_id = a.id and x.usuario_id is not null)
    ),
    'donos', (select json_agg(json_build_object('nome', p.nome, 'email', u.email))
                from public.membros m
                join public.perfis p on p.id = m.usuario_id
                left join auth.users u on u.id = m.usuario_id
               where m.academia_id = a.id and m.papel = 'dono')
  ) into v_json from public.academias a where a.id = p_academia;
  if v_json is null then
    raise exception 'Academia não encontrada.' using errcode = 'P0002';
  end if;
  return v_json;
end $$;

grant execute on function
  public.assumir_plataforma(),
  public.liberar_admin(text),
  public.tirar_admin(uuid),
  public.admins_da_plataforma(),
  public.listar_codigos_livro(),
  public.criar_codigo_livro(text, text, integer, integer),
  public.mudar_codigo_livro(text, boolean, integer, integer, text),
  public.ver_configuracoes_plataforma(),
  public.salvar_configuracoes_plataforma(integer, integer, numeric),
  public.estender_teste(uuid, integer),
  public.mudar_status_academia(uuid, public.status_assinatura, text),
  public.academia_na_plataforma(uuid)
to authenticated;
