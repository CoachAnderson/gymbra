-- =============================================================================
-- Gymbra — papel timbrado e documentos
-- A academia envia a própria logo e os dados que saem no cabeçalho dos
-- documentos: contrato, ficha de treino, avaliação, recibo e relatórios.
-- Rode depois de 0001 a 0012.
-- =============================================================================

alter table public.academias
  add column if not exists logo_path text,
  add column if not exists endereco text,
  add column if not exists bairro text,
  add column if not exists cep text,
  add column if not exists site text,
  add column if not exists rodape_documentos text;

-- Espaço para a logo. Leitura aberta: a logo aparece em contrato e carteirinha,
-- que o aluno abre sem login.
do $$ begin
  if exists (select 1 from information_schema.tables
              where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('marca', 'marca', true, 2097152,
            array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'])
    on conflict (id) do update
      set public = true, file_size_limit = 2097152,
          allowed_mime_types = array['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
  end if;
  if exists (select 1 from information_schema.tables
              where table_schema = 'storage' and table_name = 'objects') then
    execute $pol$drop policy if exists "marca leitura" on storage.objects$pol$;
    execute $pol$create policy "marca leitura" on storage.objects for select
      using (bucket_id = 'marca')$pol$;
    execute $pol$drop policy if exists "marca escrita" on storage.objects$pol$;
    execute $pol$create policy "marca escrita" on storage.objects for insert to authenticated
      with check (bucket_id = 'marca'
                  and public.pode_gerir(((storage.foldername(name))[1])::uuid))$pol$;
    execute $pol$drop policy if exists "marca troca" on storage.objects$pol$;
    execute $pol$create policy "marca troca" on storage.objects for update to authenticated
      using (bucket_id = 'marca'
             and public.pode_gerir(((storage.foldername(name))[1])::uuid))$pol$;
    execute $pol$drop policy if exists "marca remocao" on storage.objects$pol$;
    execute $pol$create policy "marca remocao" on storage.objects for delete to authenticated
      using (bucket_id = 'marca'
             and public.pode_gerir(((storage.foldername(name))[1])::uuid))$pol$;
  end if;
end $$;

-- O cabeçalho dos documentos, pronto para usar em qualquer tela
create or replace function public.timbre(p_academia uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_json json;
begin
  if not (public.eh_membro(p_academia) or public.eh_aluno(p_academia)) then
    raise exception 'Academia não encontrada.' using errcode = 'P0002';
  end if;
  select json_build_object(
    'nome', a.nome, 'cnpj', a.cnpj, 'telefone', a.telefone, 'email', a.email,
    'endereco', a.endereco, 'bairro', a.bairro, 'cidade', a.cidade, 'uf', a.uf, 'cep', a.cep,
    'site', a.site, 'logo_path', a.logo_path, 'rodape', a.rodape_documentos
  ) into v_json from public.academias a where a.id = p_academia;
  return v_json;
end $$;

-- Recibo de um pagamento, com tudo que precisa sair no papel
create or replace function public.recibo(p_cobranca uuid)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_c record; v_json json;
begin
  select c.*, al.nome as aluno_nome, al.cpf as aluno_cpf, a.nome as academia_nome,
         a.cnpj as academia_cnpj, a.endereco, a.bairro, a.cidade, a.uf, a.cep,
         a.telefone, a.email, a.logo_path, a.rodape_documentos
    into v_c
    from public.cobrancas c
    join public.alunos al on al.id = c.aluno_id
    join public.academias a on a.id = c.academia_id
   where c.id = p_cobranca;
  if v_c.id is null then
    raise exception 'Cobrança não encontrada.' using errcode = 'P0002';
  end if;
  if not (public.pode_atender(v_c.academia_id) or public.sou_eu(v_c.aluno_id)) then
    raise exception 'Você não tem acesso a este recibo.' using errcode = '42501';
  end if;
  if v_c.status <> 'paga' then
    raise exception 'O recibo só sai depois do pagamento.' using errcode = '22023';
  end if;
  select json_build_object(
    'numero', upper(substr(replace(v_c.id::text, '-', ''), 1, 8)),
    'aluno', v_c.aluno_nome, 'aluno_cpf', v_c.aluno_cpf,
    'descricao', v_c.descricao, 'valor', coalesce(v_c.valor_pago, v_c.valor),
    'pago_em', v_c.pago_em, 'forma', v_c.forma,
    'vencimento', v_c.vencimento,
    'academia', json_build_object('nome', v_c.academia_nome, 'cnpj', v_c.academia_cnpj,
      'endereco', v_c.endereco, 'bairro', v_c.bairro, 'cidade', v_c.cidade, 'uf', v_c.uf,
      'cep', v_c.cep, 'telefone', v_c.telefone, 'email', v_c.email,
      'logo_path', v_c.logo_path, 'rodape', v_c.rodape_documentos)
  ) into v_json;
  return v_json;
end $$;

grant execute on function public.timbre(uuid), public.recibo(uuid) to authenticated;

-- O contrato que o aluno abre pelo link agora vem com o timbre da academia
drop function if exists public.ver_contrato(text);
create or replace function public.ver_contrato(p_token text)
returns table (
  academia_nome text, aluno_nome text, texto text, assinado_em timestamptz,
  assinatura_nome text, exige_cpf_responsavel boolean,
  academia_cnpj text, academia_endereco text, academia_bairro text,
  academia_cidade text, academia_uf text, academia_cep text,
  academia_telefone text, academia_email text, academia_site text,
  academia_logo text, academia_rodape text
) language sql stable security definer set search_path = public as $$
  select ac.nome, al.nome, m.contrato_texto, m.contrato_assinado_em, m.assinatura_nome,
         al.responsavel_cpf is not null,
         ac.cnpj, ac.endereco, ac.bairro, ac.cidade, ac.uf::text, ac.cep,
         ac.telefone, ac.email, ac.site, ac.logo_path, ac.rodape_documentos
  from public.matriculas m
  join public.alunos al on al.id = m.aluno_id
  join public.academias ac on ac.id = m.academia_id
  where m.contrato_token = p_token and m.status <> 'cancelada'
$$;
revoke execute on function public.ver_contrato(text) from public;
grant execute on function public.ver_contrato(text) to anon, authenticated;
