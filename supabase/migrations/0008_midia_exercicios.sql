-- =============================================================================
-- Gymbra — Vídeo e desenho da execução dos exercícios
-- A academia grava os próprios vídeos (ficam no armazenamento do projeto) e cada
-- exercício ganha um desenho da execução, que aparece inclusive na ficha impressa.
-- Rode depois de 0001 a 0007.
-- =============================================================================

alter table public.exercicios
  add column if not exists ilustracao text,            -- qual desenho da coleção usar
  add column if not exists video_path text,            -- vídeo gravado pela academia
  add column if not exists video_seg int check (video_seg is null or video_seg between 1 and 600),
  add column if not exists foto_path text;

-- ---------------------------------------------------------------------------
-- Armazenamento dos vídeos (bucket do Supabase Storage)
-- Caminho: <academia_id>/<exercicio_id>.<extensão>
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'buckets') then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('exercicios', 'exercicios', true, 52428800,
            array['video/mp4', 'video/quicktime', 'video/webm', 'image/jpeg', 'image/png', 'image/webp'])
    on conflict (id) do update set
      public = true,
      file_size_limit = 52428800,
      allowed_mime_types = array['video/mp4', 'video/quicktime', 'video/webm', 'image/jpeg', 'image/png', 'image/webp'];
  end if;
end $$;

-- A primeira pasta do caminho é o id da academia: só a equipe técnica dela escreve
do $$
begin
  if exists (select 1 from information_schema.tables where table_schema = 'storage' and table_name = 'objects') then
    execute $pol$drop policy if exists "exercicios leitura" on storage.objects$pol$;
    execute $pol$create policy "exercicios leitura" on storage.objects for select
      using (bucket_id = 'exercicios')$pol$;

    execute $pol$drop policy if exists "exercicios escrita" on storage.objects$pol$;
    execute $pol$create policy "exercicios escrita" on storage.objects for insert to authenticated
      with check (bucket_id = 'exercicios' and public.eh_tecnico(((storage.foldername(name))[1])::uuid))$pol$;

    execute $pol$drop policy if exists "exercicios troca" on storage.objects$pol$;
    execute $pol$create policy "exercicios troca" on storage.objects for update to authenticated
      using (bucket_id = 'exercicios' and public.eh_tecnico(((storage.foldername(name))[1])::uuid))$pol$;

    execute $pol$drop policy if exists "exercicios remocao" on storage.objects$pol$;
    execute $pol$create policy "exercicios remocao" on storage.objects for delete to authenticated
      using (bucket_id = 'exercicios' and public.eh_tecnico(((storage.foldername(name))[1])::uuid))$pol$;
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- Desenho padrão para quem já tem a biblioteca criada
-- ---------------------------------------------------------------------------
create or replace function public.desenho_do_exercicio(p_nome text, p_grupo public.grupo_muscular)
returns text language sql immutable as $$
  select case
    when p_nome ilike '%supino%' or p_nome ilike '%crucifixo%' and p_nome not ilike '%inverso%' then 'supino'
    when p_nome ilike '%flexão de braço%' then 'flexao_braco'
    when p_nome ilike '%crossover%' or p_nome ilike '%peck%' then 'crossover'
    when p_nome ilike '%puxada%' or p_nome ilike '%barra fixa%' then 'puxada'
    when p_nome ilike '%remada%' then 'remada'
    when p_nome ilike '%pullover%' then 'pullover'
    when p_nome ilike '%desenvolvimento%' then 'desenvolvimento'
    when p_nome ilike '%elevação lateral%' or p_nome ilike '%crucifixo inverso%' then 'elevacao_lateral'
    when p_nome ilike '%elevação frontal%' then 'elevacao_frontal'
    when p_nome ilike '%encolhimento%' then 'encolhimento'
    when p_nome ilike '%rosca punho%' then 'rosca_punho'
    when p_nome ilike '%rosca%' then 'rosca'
    when p_nome ilike '%tríceps testa%' or p_nome ilike '%francês%' then 'triceps_testa'
    when p_nome ilike '%tríceps%' then 'triceps'
    when p_nome ilike '%agachamento%' then 'agachamento'
    when p_nome ilike '%leg press%' or p_nome ilike '%hack%' then 'leg_press'
    when p_nome ilike '%extensora%' then 'extensora'
    when p_nome ilike '%flexora%' then 'flexora'
    when p_nome ilike '%afundo%' or p_nome ilike '%búlgaro%' then 'afundo'
    when p_nome ilike '%stiff%' or p_nome ilike '%terra%' then 'stiff'
    when p_nome ilike '%elevação pélvica%' or p_nome ilike '%glúteo%' then 'elevacao_pelvica'
    when p_nome ilike '%abdutora%' then 'abdutora'
    when p_nome ilike '%panturrilha%' then 'panturrilha'
    when p_nome ilike '%prancha%' then 'prancha'
    when p_nome ilike '%abdominal%' or p_nome ilike '%elevação de pernas%' then 'abdominal'
    when p_nome ilike '%hiperextensão%' or p_nome ilike '%lombar%' then 'lombar'
    when p_nome ilike '%esteira%' or p_nome ilike '%corrida%' then 'esteira'
    when p_nome ilike '%bicicleta%' or p_nome ilike '%bike%' then 'bicicleta'
    when p_nome ilike '%elíptico%' then 'eliptico'
    when p_nome ilike '%escada%' then 'escada'
    when p_nome ilike '%remo%' then 'remo_ergometro'
    when p_nome ilike '%corda%' then 'corda'
    when p_nome ilike '%burpee%' then 'burpee'
    when p_nome ilike '%kettlebell%' then 'kettlebell'
    when p_nome ilike '%alongamento%' or p_nome ilike '%mobilidade%' then 'alongamento'
    else case p_grupo
      when 'peito' then 'supino' when 'costas' then 'remada' when 'ombros' then 'desenvolvimento'
      when 'biceps' then 'rosca' when 'triceps' then 'triceps' when 'antebraco' then 'rosca_punho'
      when 'abdomen' then 'abdominal' when 'lombar' then 'lombar' when 'quadriceps' then 'agachamento'
      when 'posterior' then 'flexora' when 'gluteos' then 'elevacao_pelvica' when 'panturrilha' then 'panturrilha'
      when 'cardio' then 'esteira' when 'mobilidade' then 'alongamento' else 'agachamento' end
  end
$$;

update public.exercicios set ilustracao = public.desenho_do_exercicio(nome, grupo) where ilustracao is null;

-- Exercícios novos já nascem com o desenho certo
create or replace function public.exercicio_desenho()
returns trigger language plpgsql as $$
begin
  if new.ilustracao is null then
    new.ilustracao := public.desenho_do_exercicio(new.nome, new.grupo);
  end if;
  return new;
end $$;
drop trigger if exists exercicio_desenho_padrao on public.exercicios;
create trigger exercicio_desenho_padrao before insert or update of nome, grupo on public.exercicios
for each row execute function public.exercicio_desenho();

-- A semeadura da biblioteca passa a marcar o desenho de cada exercício
revoke execute on function public.desenho_do_exercicio(text, public.grupo_muscular) from public, anon;
grant execute on function public.desenho_do_exercicio(text, public.grupo_muscular) to authenticated;
