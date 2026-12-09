-- =============================================================================
-- Gymbra — Fase 10: retenção e comunicação
-- Radar de evasão, plano dos primeiros 90 dias, pesquisa NPS, avisos prontos
-- para o WhatsApp, TV da academia e os anunciantes que pagam por ela.
-- Rode depois de 0001 a 0010.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Conversas com o aluno (retenção): o que foi falado e no que deu
-- ---------------------------------------------------------------------------
-- o canal é o mesmo do CRM (whatsapp, ligação, presencial, e-mail, instagram, outro)
do $$ begin
  create type public.resultado_contato as enum ('falou', 'sem_resposta', 'voltou', 'vai_voltar', 'cancelou', 'outro');
exception when duplicate_object then null; end $$;

create table if not exists public.contatos_aluno (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  aluno_id    uuid not null references public.alunos (id) on delete cascade,
  canal       public.canal_contato not null default 'whatsapp',
  motivo      text not null,
  texto       text,
  resultado   public.resultado_contato,
  feito_por   uuid default auth.uid() references auth.users (id) on delete set null,
  feito_em    timestamptz not null default now()
);
create index if not exists contatos_aluno_idx on public.contatos_aluno (academia_id, feito_em desc);
create index if not exists contatos_aluno_quem_idx on public.contatos_aluno (aluno_id, feito_em desc);

create or replace function public.registrar_contato(
  p_aluno uuid, p_motivo text, p_canal public.canal_contato default 'whatsapp',
  p_texto text default null, p_resultado public.resultado_contato default null
) returns public.contatos_aluno language plpgsql security definer set search_path = public as $$
declare v_al public.alunos; v_c public.contatos_aluno;
begin
  select * into v_al from public.alunos where id = p_aluno;
  if v_al.id is null then
    raise exception 'Aluno não encontrado.' using errcode = 'P0002';
  end if;
  perform public.exigir_atendimento(v_al.academia_id);
  if length(btrim(coalesce(p_motivo, ''))) < 3 then
    raise exception 'Diga o motivo do contato.' using errcode = '22023';
  end if;
  insert into public.contatos_aluno (academia_id, aluno_id, canal, motivo, texto, resultado)
  values (v_al.academia_id, p_aluno, p_canal, btrim(p_motivo),
          nullif(btrim(coalesce(p_texto, '')), ''), p_resultado)
  returning * into v_c;
  return v_c;
end $$;

-- ---------------------------------------------------------------------------
-- Radar de evasão: quem está escorregando, por quê, e o que fazer
-- ---------------------------------------------------------------------------
create or replace function public.radar_evasao(p_academia uuid, p_limite integer default 50)
returns table (
  aluno_id uuid, nome text, telefone text, risco integer, nivel text,
  dias_sem_vir integer, media_semanal numeric, faltas_marcadas integer,
  dias_em_atraso integer, ficha_vencida boolean, avaliacao_vencida boolean,
  plano_termina_em integer, nota_nps integer, ultimo_contato date, motivos text[], acao text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pode_atender(p_academia) then
    raise exception 'Você não tem permissão para esta ação.' using errcode = '42501';
  end if;
  return query
  with base as (
    select al.id, al.nome, al.telefone,
      (select max(ac.criado_em)::date from public.acessos ac
        where ac.aluno_id = al.id and ac.liberado) as ultima_vinda,
      (select count(distinct ac.criado_em::date)::numeric / 8
         from public.acessos ac
        where ac.aluno_id = al.id and ac.liberado
          and ac.criado_em >= now() - interval '8 weeks') as media_semanal,
      (select count(*)::integer from public.reservas r
        where r.aluno_id = al.id and r.status = 'falta'
          and r.data >= current_date - 30) as faltas,
      (select max(current_date - c.vencimento)::integer from public.cobrancas c
        where c.aluno_id = al.id and c.status = 'aberta' and c.vencimento < current_date) as atraso,
      (select max(m.data_fim) from public.matriculas m
        where m.aluno_id = al.id and m.status = 'ativa') as plano_ate,
      (select f.validade < current_date from public.fichas f
        where f.aluno_id = al.id and f.ativa order by f.validade desc limit 1) as ficha_venc,
      (select av.proxima_em < current_date from public.avaliacoes av
        where av.aluno_id = al.id order by av.data desc limit 1) as aval_venc,
      (select rn.nota::integer from public.respostas_nps rn
        where rn.aluno_id = al.id and rn.respondida_em is not null
        order by rn.respondida_em desc limit 1) as nps,
      (select max(co.feito_em)::date from public.contatos_aluno co where co.aluno_id = al.id) as contato
      from public.alunos al
     where al.academia_id = p_academia
       and exists (select 1 from public.matriculas m
                    where m.aluno_id = al.id and m.status in ('ativa', 'trancada'))
  ), calc as (
    select b.*,
      coalesce((current_date - b.ultima_vinda)::integer, 999) as sem_vir,
      coalesce((b.plano_ate - current_date)::integer, 999) as termina_em
      from base b
  ), pontos as (
    select c.*,
      -- cada sinal pesa; a soma vira a nota de risco de 0 a 100
      least(100,
        case when c.sem_vir >= 30 then 40 when c.sem_vir >= 15 then 30
             when c.sem_vir >= 10 then 20 when c.sem_vir >= 7 then 10 else 0 end
      + case when c.media_semanal >= 2 and c.sem_vir >= 7 then 10 else 0 end
      + case when c.faltas >= 3 then 10 when c.faltas = 2 then 5 else 0 end
      + case when coalesce(c.atraso, 0) >= 15 then 20 when coalesce(c.atraso, 0) >= 5 then 10 else 0 end
      + case when c.ficha_venc then 10 else 0 end
      + case when c.aval_venc then 5 else 0 end
      + case when c.termina_em <= 30 then 10 else 0 end
      + case when c.nps is not null and c.nps <= 6 then 15 else 0 end
      ) as nota
      from calc c
  )
  select p.id, p.nome, p.telefone, p.nota,
    case when p.nota >= 60 then 'alto' when p.nota >= 30 then 'medio' else 'baixo' end,
    p.sem_vir, round(coalesce(p.media_semanal, 0), 1), p.faltas, p.atraso,
    coalesce(p.ficha_venc, false), coalesce(p.aval_venc, false), p.termina_em, p.nps, p.contato,
    array_remove(array[
      case when p.ultima_vinda is null then 'nunca passou na catraca'
           when p.sem_vir >= 30 then 'não vem há mais de um mês'
           when p.sem_vir >= 15 then 'não vem há ' || p.sem_vir || ' dias'
           when p.sem_vir >= 7 then 'sumiu nesta semana' end,
      case when p.media_semanal >= 2 and p.sem_vir >= 7 then 'vinha direto e parou' end,
      case when p.faltas >= 2 then p.faltas || ' faltas em aulas marcadas' end,
      case when coalesce(p.atraso, 0) >= 5 then 'pagamento atrasado há ' || p.atraso || ' dias' end,
      case when p.ficha_venc then 'treino vencido' end,
      case when p.aval_venc then 'reavaliação atrasada' end,
      case when p.termina_em <= 30 and p.termina_em >= 0 then 'plano termina em ' || p.termina_em || ' dias' end,
      case when p.nps is not null and p.nps <= 6 then 'deu nota ' || p.nps || ' na pesquisa' end
    ], null),
    case
      when p.ultima_vinda is null then 'Nunca veio treinar. Ligue e marque o primeiro treino com hora.'
      when p.nota >= 60 and p.sem_vir >= 15 then 'Ligue hoje. Pergunte o que aconteceu e marque o retorno com hora.'
      when p.nota >= 60 then 'Chame para uma conversa rápida na próxima vinda.'
      when coalesce(p.atraso, 0) >= 5 then 'Resolva o pagamento primeiro; depois fale do treino.'
      when p.ficha_venc then 'Marque a troca de treino — é o motivo mais comum de sumiço.'
      when p.termina_em <= 30 and p.termina_em >= 0 then 'Fale de renovação antes de o plano acabar.'
      when p.nota >= 30 then 'Mande mensagem de olá e convide para uma aula.'
      else 'Tudo certo por aqui.'
    end
    from pontos p
   where p.nota > 0
   order by p.nota desc, p.sem_vir desc
   limit greatest(p_limite, 1);
end $$;

-- ---------------------------------------------------------------------------
-- Plano dos primeiros 90 dias: o que fazer com cada aluno novo
-- ---------------------------------------------------------------------------
create table if not exists public.modelo_90dias (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  dia         integer not null check (dia between 0 and 180),
  titulo      text not null check (length(btrim(titulo)) >= 3),
  descricao   text,
  canal       public.canal_contato not null default 'whatsapp',
  ativo       boolean not null default true,
  unique (academia_id, dia, titulo)
);

create table if not exists public.tarefas_aluno (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  aluno_id      uuid not null references public.alunos (id) on delete cascade,
  titulo        text not null,
  descricao     text,
  canal         public.canal_contato not null default 'whatsapp',
  prevista_para date not null,
  feita_em      timestamptz,
  feita_por     uuid references auth.users (id) on delete set null,
  observacao    text,
  criada_em     timestamptz not null default now()
);
create index if not exists tarefas_aluno_abertas_idx
  on public.tarefas_aluno (academia_id, prevista_para) where feita_em is null;

-- O plano que vem pronto, do método do livro (capítulo 12)
create or replace function public.semear_90dias(p_academia uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  perform public.exigir_gestao(p_academia);
  insert into public.modelo_90dias (academia_id, dia, titulo, descricao, canal) values
    (p_academia, 1,  'Boas-vindas',            'Pergunte como foi o primeiro treino e tire dúvidas.', 'whatsapp'),
    (p_academia, 3,  'Primeira semana',        'Confira se o treino está confortável e se achou tudo na academia.', 'presencial'),
    (p_academia, 7,  'Ajuste do treino',       'Pequenos ajustes de carga e execução; mostre uma evolução.', 'presencial'),
    (p_academia, 15, 'Convite para uma aula',  'Convide para uma aula coletiva — quem faz aula fica mais tempo.', 'whatsapp'),
    (p_academia, 30, 'Primeira reavaliação',   'Mostre os números do primeiro mês, por menor que seja a mudança.', 'presencial'),
    (p_academia, 45, 'Como está indo?',        'Conversa curta: o que está gostando e o que incomoda.', 'whatsapp'),
    (p_academia, 60, 'Troca de treino',        'Treino novo antes de enjoar do antigo.', 'presencial'),
    (p_academia, 75, 'Renovação',              'Fale da renovação antes de o plano acabar; ofereça o próximo passo.', 'whatsapp'),
    (p_academia, 90, 'Fim dos 90 dias',        'Reavaliação completa e meta para os próximos três meses.', 'presencial')
  on conflict (academia_id, dia, titulo) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Ao matricular um aluno novo, as tarefas nascem com data
create or replace function public.abrir_90dias(p_aluno uuid, p_inicio date default current_date)
returns integer language plpgsql security definer set search_path = public as $$
declare v_al public.alunos; v_n integer;
begin
  select * into v_al from public.alunos where id = p_aluno;
  if v_al.id is null then
    raise exception 'Aluno não encontrado.' using errcode = 'P0002';
  end if;
  perform public.exigir_atendimento(v_al.academia_id);
  insert into public.tarefas_aluno (academia_id, aluno_id, titulo, descricao, canal, prevista_para)
  select v_al.academia_id, p_aluno, m.titulo, m.descricao, m.canal, p_inicio + m.dia
    from public.modelo_90dias m
   where m.academia_id = v_al.academia_id and m.ativo
     and not exists (select 1 from public.tarefas_aluno t
                      where t.aluno_id = p_aluno and t.titulo = m.titulo);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Toda primeira matrícula abre o plano sozinha
create or replace function public.ao_matricular_abrir_90dias()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if not exists (select 1 from public.matriculas m
                  where m.aluno_id = new.aluno_id and m.id <> new.id) then
    insert into public.tarefas_aluno (academia_id, aluno_id, titulo, descricao, canal, prevista_para)
    select new.academia_id, new.aluno_id, m.titulo, m.descricao, m.canal, new.data_inicio + m.dia
      from public.modelo_90dias m
     where m.academia_id = new.academia_id and m.ativo;
  end if;
  return new;
end $$;

drop trigger if exists matricula_abre_90dias on public.matriculas;
create trigger matricula_abre_90dias after insert on public.matriculas
for each row execute function public.ao_matricular_abrir_90dias();

create or replace function public.concluir_tarefa(p_tarefa uuid, p_observacao text default null)
returns public.tarefas_aluno language plpgsql security definer set search_path = public as $$
declare v_t public.tarefas_aluno;
begin
  select * into v_t from public.tarefas_aluno where id = p_tarefa;
  if v_t.id is null then
    raise exception 'Tarefa não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_atendimento(v_t.academia_id);
  update public.tarefas_aluno
     set feita_em = now(), feita_por = auth.uid(),
         observacao = nullif(btrim(coalesce(p_observacao, '')), '')
   where id = p_tarefa returning * into v_t;
  return v_t;
end $$;

create or replace view public.v_tarefas with (security_invoker = true) as
select t.*, al.nome as aluno, al.telefone,
       (t.prevista_para < current_date and t.feita_em is null) as atrasada,
       (select min(m.data_inicio) from public.matriculas m where m.aluno_id = t.aluno_id) as entrou_em
  from public.tarefas_aluno t
  join public.alunos al on al.id = t.aluno_id;

-- ---------------------------------------------------------------------------
-- Pesquisa NPS: de 0 a 10, o quanto o aluno indicaria a academia
-- ---------------------------------------------------------------------------
create table if not exists public.pesquisas (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  nome        text not null check (length(btrim(nome)) >= 3),
  pergunta    text not null default 'De 0 a 10, o quanto você indicaria nossa academia para um amigo?',
  inicio      date not null default current_date,
  fim         date,
  ativa       boolean not null default true,
  criada_em   timestamptz not null default now()
);

create table if not exists public.respostas_nps (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  pesquisa_id   uuid not null references public.pesquisas (id) on delete cascade,
  aluno_id      uuid not null references public.alunos (id) on delete cascade,
  nota          smallint check (nota between 0 and 10),
  comentario    text,
  respondida_em timestamptz,
  tratada_em    timestamptz,
  tratada_por   uuid references auth.users (id) on delete set null,
  criada_em     timestamptz not null default now(),
  unique (pesquisa_id, aluno_id)
);
create index if not exists respostas_nps_idx on public.respostas_nps (academia_id, respondida_em desc);

-- Abre a pesquisa para quem está matriculado
create or replace function public.abrir_pesquisa(p_pesquisa uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_p public.pesquisas; v_n integer;
begin
  select * into v_p from public.pesquisas where id = p_pesquisa;
  if v_p.id is null then
    raise exception 'Pesquisa não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_gestao(v_p.academia_id);
  insert into public.respostas_nps (academia_id, pesquisa_id, aluno_id)
  select v_p.academia_id, p_pesquisa, al.id
    from public.alunos al
   where al.academia_id = v_p.academia_id
     and exists (select 1 from public.matriculas m where m.aluno_id = al.id and m.status = 'ativa')
  on conflict (pesquisa_id, aluno_id) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- A pesquisa que está esperando o aluno responder
create or replace function public.minha_pesquisa(p_academia uuid)
returns table (resposta_id uuid, pesquisa text, pergunta text) language plpgsql stable security definer set search_path = public as $$
declare v_aluno uuid;
begin
  v_aluno := public.meu_aluno(p_academia);
  if v_aluno is null then
    raise exception 'Você não é aluno desta academia.' using errcode = '42501';
  end if;
  return query
    select r.id, p.nome, p.pergunta
      from public.respostas_nps r join public.pesquisas p on p.id = r.pesquisa_id
     where r.aluno_id = v_aluno and r.respondida_em is null and p.ativa
       and (p.fim is null or p.fim >= current_date)
     order by p.criada_em desc limit 1;
end $$;

create or replace function public.responder_nps(p_resposta uuid, p_nota smallint, p_comentario text default null)
returns public.respostas_nps language plpgsql security definer set search_path = public as $$
declare v_r public.respostas_nps;
begin
  select * into v_r from public.respostas_nps where id = p_resposta;
  if v_r.id is null or not public.sou_eu(v_r.aluno_id) then
    raise exception 'Pesquisa não encontrada.' using errcode = 'P0002';
  end if;
  if p_nota is null or p_nota < 0 or p_nota > 10 then
    raise exception 'A nota vai de 0 a 10.' using errcode = '22023';
  end if;
  if v_r.respondida_em is not null then
    raise exception 'Você já respondeu esta pesquisa. Obrigado!' using errcode = '23505';
  end if;
  update public.respostas_nps
     set nota = p_nota, comentario = nullif(btrim(coalesce(p_comentario, '')), ''), respondida_em = now()
   where id = p_resposta returning * into v_r;
  return v_r;
end $$;

create or replace function public.marcar_nps_tratado(p_resposta uuid)
returns public.respostas_nps language plpgsql security definer set search_path = public as $$
declare v_r public.respostas_nps;
begin
  select * into v_r from public.respostas_nps where id = p_resposta;
  if v_r.id is null then
    raise exception 'Resposta não encontrada.' using errcode = 'P0002';
  end if;
  perform public.exigir_atendimento(v_r.academia_id);
  update public.respostas_nps set tratada_em = now(), tratada_por = auth.uid()
   where id = p_resposta returning * into v_r;
  return v_r;
end $$;

create or replace function public.resumo_nps(p_academia uuid, p_pesquisa uuid default null)
returns json language plpgsql stable security definer set search_path = public as $$
declare v_json json;
begin
  if not public.pode_atender(p_academia) then
    raise exception 'Você não tem permissão para esta ação.' using errcode = '42501';
  end if;
  select json_build_object(
    'convidados', count(*),
    'responderam', count(*) filter (where r.respondida_em is not null),
    'promotores', count(*) filter (where r.nota >= 9),
    'neutros', count(*) filter (where r.nota between 7 and 8),
    'detratores', count(*) filter (where r.nota <= 6),
    'nps', case when count(*) filter (where r.respondida_em is not null) = 0 then null
                else round(
                  (count(*) filter (where r.nota >= 9) - count(*) filter (where r.nota <= 6))::numeric
                  * 100 / count(*) filter (where r.respondida_em is not null), 0) end,
    'media', round(avg(r.nota), 1),
    'detratores_sem_retorno', count(*) filter (where r.nota <= 6 and r.tratada_em is null)
  ) into v_json
    from public.respostas_nps r
   where r.academia_id = p_academia
     and (p_pesquisa is null or r.pesquisa_id = p_pesquisa);
  return v_json;
end $$;

create or replace view public.v_nps with (security_invoker = true) as
select r.*, al.nome as aluno, al.telefone, p.nome as pesquisa,
       case when r.nota >= 9 then 'promotor' when r.nota >= 7 then 'neutro'
            when r.nota is not null then 'detrator' end as grupo
  from public.respostas_nps r
  join public.alunos al on al.id = r.aluno_id
  join public.pesquisas p on p.id = r.pesquisa_id;

-- ---------------------------------------------------------------------------
-- Mensagens prontas para o WhatsApp
-- ---------------------------------------------------------------------------
create table if not exists public.modelos_mensagem (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  chave       text not null,
  titulo      text not null,
  texto       text not null check (length(btrim(texto)) >= 5),
  ativo       boolean not null default true,
  unique (academia_id, chave)
);

create or replace function public.semear_mensagens(p_academia uuid)
returns integer language plpgsql security definer set search_path = public as $$
declare v_n integer;
begin
  perform public.exigir_gestao(p_academia);
  insert into public.modelos_mensagem (academia_id, chave, titulo, texto) values
    (p_academia, 'boas_vindas', 'Boas-vindas',
     'Oi, {{primeiro_nome}}! Aqui é da {{academia}}. Seja bem-vindo(a)! Qualquer dúvida sobre o treino, é só chamar por aqui.'),
    (p_academia, 'aniversario', 'Aniversário',
     'Feliz aniversário, {{primeiro_nome}}! Todo mundo aqui da {{academia}} te deseja um dia muito bom. Vem treinar que o bolo rende mais.'),
    (p_academia, 'ausencia', 'Sumiu',
     'Oi, {{primeiro_nome}}, tudo bem? Senti sua falta por aqui — faz {{dias_sem_vir}} dias. Aconteceu alguma coisa? Se quiser, ajusto seu treino para ficar mais fácil de encaixar.'),
    (p_academia, 'vencimento', 'Vencimento perto',
     'Oi, {{primeiro_nome}}! Sua {{descricao}} de {{valor}} vence em {{vencimento}}. Qualquer coisa, chama aqui.'),
    (p_academia, 'atraso', 'Pagamento em atraso',
     'Oi, {{primeiro_nome}}! Ficou um pagamento em aberto aqui na {{academia}}: {{descricao}}, {{valor}}, vencido em {{vencimento}}. Dá para resolver pelo aplicativo ou na recepção.'),
    (p_academia, 'renovacao', 'Renovação',
     'Oi, {{primeiro_nome}}! Seu plano na {{academia}} termina em {{plano_vence}}. Quer que eu já deixe a renovação pronta?'),
    (p_academia, 'treino_vencido', 'Treino vencido',
     'Oi, {{primeiro_nome}}! Seu treino já passou da validade. Passa aqui que a gente monta o próximo — treino novo rende mais.'),
    (p_academia, 'reavaliacao', 'Reavaliação',
     'Oi, {{primeiro_nome}}! Está na hora da sua reavaliação. Quer marcar para esta semana?')
  on conflict (academia_id, chave) do nothing;
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- Monta a mensagem com os dados do aluno no lugar das chaves
create or replace function public.mensagem_para(p_aluno uuid, p_chave text)
returns table (texto text, telefone text, aluno text) language plpgsql stable security definer set search_path = public as $$
declare
  v_al public.alunos; v_modelo text; v_acad text; v_t text;
  v_cob record; v_plano date; v_dias integer;
begin
  select * into v_al from public.alunos where id = p_aluno;
  if v_al.id is null then
    raise exception 'Aluno não encontrado.' using errcode = 'P0002';
  end if;
  if not public.pode_atender(v_al.academia_id) then
    raise exception 'Você não tem permissão para esta ação.' using errcode = '42501';
  end if;
  select m.texto into v_modelo from public.modelos_mensagem m
   where m.academia_id = v_al.academia_id and m.chave = p_chave and m.ativo;
  if v_modelo is null then
    raise exception 'Não existe mensagem pronta com a chave %.', p_chave using errcode = 'P0002';
  end if;
  select nome into v_acad from public.academias where id = v_al.academia_id;
  select c.descricao, c.valor, c.vencimento into v_cob
    from public.cobrancas c
   where c.aluno_id = p_aluno and c.status = 'aberta'
   order by c.vencimento limit 1;
  select max(m.data_fim) into v_plano from public.matriculas m
   where m.aluno_id = p_aluno and m.status = 'ativa';
  select coalesce((current_date - max(ac.criado_em)::date)::integer, 0) into v_dias
    from public.acessos ac where ac.aluno_id = p_aluno and ac.liberado;

  v_t := v_modelo;
  v_t := replace(v_t, '{{primeiro_nome}}', split_part(btrim(v_al.nome), ' ', 1));
  v_t := replace(v_t, '{{nome}}', v_al.nome);
  v_t := replace(v_t, '{{academia}}', coalesce(v_acad, ''));
  v_t := replace(v_t, '{{descricao}}', coalesce(v_cob.descricao, 'mensalidade'));
  v_t := replace(v_t, '{{valor}}',
                 coalesce('R$ ' || replace(to_char(v_cob.valor, 'FM999999990.00'), '.', ','), ''));
  v_t := replace(v_t, '{{vencimento}}', coalesce(to_char(v_cob.vencimento, 'DD/MM/YYYY'), ''));
  v_t := replace(v_t, '{{plano_vence}}', coalesce(to_char(v_plano, 'DD/MM/YYYY'), ''));
  v_t := replace(v_t, '{{dias_sem_vir}}', v_dias::text);
  return query select v_t, v_al.telefone, v_al.nome;
end $$;

-- ---------------------------------------------------------------------------
-- Quem avisar hoje
-- ---------------------------------------------------------------------------
create or replace function public.avisos_de_hoje(p_academia uuid)
returns table (
  tipo text, aluno_id uuid, aluno text, telefone text, detalhe text, chave text
) language plpgsql stable security definer set search_path = public as $$
begin
  if not public.pode_atender(p_academia) then
    raise exception 'Você não tem permissão para esta ação.' using errcode = '42501';
  end if;
  return query
  -- aniversariantes do dia
  select 'aniversario', al.id, al.nome, al.telefone,
         'faz aniversário hoje'::text, 'aniversario'::text
    from public.alunos al
   where al.academia_id = p_academia and al.data_nascimento is not null
     and to_char(al.data_nascimento, 'MM-DD') = to_char(current_date, 'MM-DD')
  union all
  -- quem vence hoje ou amanhã
  select 'vencimento', al.id, al.nome, al.telefone,
         c.descricao || ' vence em ' || to_char(c.vencimento, 'DD/MM'), 'vencimento'
    from public.cobrancas c join public.alunos al on al.id = c.aluno_id
   where c.academia_id = p_academia and c.status = 'aberta'
     and c.vencimento between current_date and current_date + 1
  union all
  -- sumidos: mais de 10 dias sem vir, com matrícula ativa
  select 'ausencia', al.id, al.nome, al.telefone,
         'sem vir há ' || (current_date - max(ac.criado_em)::date) || ' dias', 'ausencia'
    from public.alunos al
    join public.acessos ac on ac.aluno_id = al.id and ac.liberado
   where al.academia_id = p_academia
     and exists (select 1 from public.matriculas m where m.aluno_id = al.id and m.status = 'ativa')
   group by al.id, al.nome, al.telefone
  having (current_date - max(ac.criado_em)::date) between 10 and 45
  union all
  -- planos terminando em até 15 dias
  select 'renovacao', al.id, al.nome, al.telefone,
         'plano termina em ' || to_char(max(m.data_fim), 'DD/MM'), 'renovacao'
    from public.matriculas m join public.alunos al on al.id = m.aluno_id
   where m.academia_id = p_academia and m.status = 'ativa'
   group by al.id, al.nome, al.telefone
  having max(m.data_fim) between current_date and current_date + 15
  order by 1, 3;
end $$;

-- ---------------------------------------------------------------------------
-- TV da academia e os anunciantes que pagam por ela
-- ---------------------------------------------------------------------------
create table if not exists public.anunciantes (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  nome          text not null check (length(btrim(nome)) >= 2),
  contato       text,
  telefone      text,
  valor_mensal  numeric(10,2) not null default 0 check (valor_mensal >= 0),
  dia_vencimento smallint check (dia_vencimento is null or dia_vencimento between 1 and 28),
  desde         date not null default current_date,
  ate           date,
  ativo         boolean not null default true,
  observacao    text
);

create table if not exists public.anuncios (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  anunciante_id uuid references public.anunciantes (id) on delete cascade,
  titulo        text not null check (length(btrim(titulo)) >= 2),
  texto         text,
  imagem_path   text,
  inicio        date not null default current_date,
  fim           date,
  segundos      integer not null default 10 check (segundos between 3 and 120),
  ativo         boolean not null default true,
  criado_em     timestamptz not null default now()
);
create index if not exists anuncios_idx on public.anuncios (academia_id) where ativo;

create table if not exists public.telas (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  nome          text not null check (length(btrim(nome)) >= 2),
  token         text not null unique,
  mostrar_grade boolean not null default true,
  mostrar_aniversarios boolean not null default true,
  mostrar_mural boolean not null default true,
  mostrar_ranking boolean not null default true,
  ativa         boolean not null default true,
  ultimo_contato timestamptz,
  criada_em     timestamptz not null default now()
);

create or replace function public.criar_tela(p_academia uuid, p_nome text)
returns table (id uuid, token text) language plpgsql security definer set search_path = public as $$
declare v_token text; v_id uuid;
begin
  perform public.exigir_gestao(p_academia);
  v_token := 'tv_' || replace(gen_random_uuid()::text, '-', '');
  insert into public.telas (academia_id, nome, token) values (p_academia, btrim(p_nome), v_token)
  returning telas.id into v_id;
  return query select v_id, v_token;
end $$;

-- O que a TV mostra. Aberta: a tela da parede não faz login, usa o token.
create or replace function public.tv(p_token text)
returns json language plpgsql security definer set search_path = public as $$
declare v_t public.telas; v_json json;
begin
  select * into v_t from public.telas where token = btrim(p_token) and ativa;
  if v_t.id is null then
    raise exception 'Tela não encontrada.' using errcode = 'P0002';
  end if;
  select json_build_object(
    'academia', (select nome from public.academias where id = v_t.academia_id),
    'tela', v_t.nome,
    'agora', now(),
    'grade', case when v_t.mostrar_grade then coalesce((
      select json_agg(json_build_object('nome', g.nome, 'hora', g.hora, 'sala', g.sala,
                                        'professor', g.professor, 'vagas', g.vagas, 'status', g.status)
                      order by g.hora)
        from public.grade_publica(v_t.academia_id, current_date) g), '[]'::json) else '[]'::json end,
    'aniversarios', case when v_t.mostrar_aniversarios then coalesce((
      select json_agg(split_part(btrim(al.nome), ' ', 1) order by al.nome)
        from public.alunos al
       where al.academia_id = v_t.academia_id and al.data_nascimento is not null
         and to_char(al.data_nascimento, 'MM-DD') = to_char(current_date, 'MM-DD')
         and exists (select 1 from public.matriculas m where m.aluno_id = al.id and m.status = 'ativa')
      ), '[]'::json) else '[]'::json end,
    'mural', case when v_t.mostrar_mural then coalesce((
      select json_agg(json_build_object('titulo', p.titulo, 'texto', p.texto) order by p.fixado desc, p.publicado_em desc)
        from (select * from public.publicacoes p2
               where p2.academia_id = v_t.academia_id and p2.ativo
                 and (p2.ate is null or p2.ate >= current_date)
               order by p2.fixado desc, p2.publicado_em desc limit 5) p
      ), '[]'::json) else '[]'::json end,
    'ranking', case when v_t.mostrar_ranking then coalesce((
      select json_agg(json_build_object('desafio', d.nome, 'lideres', (
        select json_agg(json_build_object('nome', split_part(btrim(al.nome), ' ', 1), 'feito', x.feito)
                        order by x.feito desc)
          from (select i.aluno_id,
                  (select count(distinct ac.criado_em::date)::integer from public.acessos ac
                    where ac.aluno_id = i.aluno_id and ac.liberado
                      and ac.criado_em::date between d.inicio and d.fim) as feito
                  from public.inscricoes_desafio i where i.desafio_id = d.id) x
          join public.alunos al on al.id = x.aluno_id
         where x.feito > 0
         limit 5)))
        from public.desafios d
       where d.academia_id = v_t.academia_id and d.ativo and d.tipo = 'frequencia'
         and current_date between d.inicio and d.fim
      ), '[]'::json) else '[]'::json end,
    'anuncios', coalesce((
      select json_agg(json_build_object('titulo', a.titulo, 'texto', a.texto,
                                        'imagem', a.imagem_path, 'segundos', a.segundos)
                      order by a.criado_em)
        from public.anuncios a
       where a.academia_id = v_t.academia_id and a.ativo
         and a.inicio <= current_date and (a.fim is null or a.fim >= current_date)
      ), '[]'::json)
  ) into v_json;
  update public.telas set ultimo_contato = now() where id = v_t.id;
  return v_json;
end $$;

-- A grade do dia sem precisar ser da equipe (é o que já está na parede)
create or replace function public.grade_publica(p_academia uuid, p_data date)
returns table (nome text, hora time, sala text, professor text, vagas integer, status public.status_ocorrencia)
language sql stable security definer set search_path = public as $$
  select a.nome, a.hora, s.nome, pf.nome,
         greatest(a.capacidade - public.ocupadas(a.id, p_data), 0),
         coalesce(o.status, 'prevista'::public.status_ocorrencia)
    from public.aulas a
    left join public.salas s on s.id = a.sala_id
    left join public.ocorrencias o on o.aula_id = a.id and o.data = p_data
    left join public.perfis pf on pf.id = coalesce(o.professor_id, a.professor_id)
   where a.academia_id = p_academia and a.ativa
     and extract(dow from p_data)::smallint = a.dia_semana
     and p_data >= a.inicio and (a.fim is null or p_data <= a.fim)
   order by a.hora
$$;

create or replace function public.receber_anunciante(
  p_anunciante uuid, p_valor numeric, p_forma public.forma_pagamento, p_competencia text default null
) returns public.lancamentos language plpgsql security definer set search_path = public as $$
declare v_a public.anunciantes; v_l public.lancamentos;
begin
  select * into v_a from public.anunciantes where id = p_anunciante;
  if v_a.id is null then
    raise exception 'Anunciante não encontrado.' using errcode = 'P0002';
  end if;
  perform public.exigir_atendimento(v_a.academia_id);
  if p_valor is null or p_valor <= 0 then
    raise exception 'Informe o valor recebido.' using errcode = '22023';
  end if;
  insert into public.lancamentos (academia_id, tipo, valor, forma, centro_custo, categoria, descricao)
  values (v_a.academia_id, 'entrada', p_valor, p_forma, null, 'Anúncios',
          v_a.nome || coalesce(' · ' || nullif(btrim(coalesce(p_competencia, '')), ''), ''))
  returning * into v_l;
  return v_l;
end $$;

-- ---------------------------------------------------------------------------
-- Segurança
-- ---------------------------------------------------------------------------
alter table public.contatos_aluno    enable row level security;
alter table public.modelo_90dias     enable row level security;
alter table public.tarefas_aluno     enable row level security;
alter table public.pesquisas         enable row level security;
alter table public.respostas_nps     enable row level security;
alter table public.modelos_mensagem  enable row level security;
alter table public.anunciantes       enable row level security;
alter table public.anuncios          enable row level security;
alter table public.telas             enable row level security;

drop policy if exists contatos_aluno_leitura on public.contatos_aluno;
create policy contatos_aluno_leitura on public.contatos_aluno for select to authenticated
  using (public.pode_atender(academia_id));

drop policy if exists modelo90_leitura on public.modelo_90dias;
create policy modelo90_leitura on public.modelo_90dias for select to authenticated
  using (public.eh_membro(academia_id));
drop policy if exists modelo90_escrita on public.modelo_90dias;
create policy modelo90_escrita on public.modelo_90dias for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

drop policy if exists tarefas_leitura on public.tarefas_aluno;
create policy tarefas_leitura on public.tarefas_aluno for select to authenticated
  using (public.pode_atender(academia_id));

drop policy if exists pesquisas_leitura on public.pesquisas;
create policy pesquisas_leitura on public.pesquisas for select to authenticated
  using (public.eh_membro(academia_id) or public.eh_aluno(academia_id));
drop policy if exists pesquisas_escrita on public.pesquisas;
create policy pesquisas_escrita on public.pesquisas for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

-- a resposta é do aluno; a equipe vê para dar retorno a quem reclamou
drop policy if exists nps_leitura on public.respostas_nps;
create policy nps_leitura on public.respostas_nps for select to authenticated
  using (public.pode_atender(academia_id) or public.sou_eu(aluno_id));

drop policy if exists mensagens_leitura on public.modelos_mensagem;
create policy mensagens_leitura on public.modelos_mensagem for select to authenticated
  using (public.eh_membro(academia_id));
drop policy if exists mensagens_escrita on public.modelos_mensagem;
create policy mensagens_escrita on public.modelos_mensagem for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

drop policy if exists anunciantes_leitura on public.anunciantes;
create policy anunciantes_leitura on public.anunciantes for select to authenticated
  using (public.eh_membro(academia_id));
drop policy if exists anunciantes_escrita on public.anunciantes;
create policy anunciantes_escrita on public.anunciantes for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

drop policy if exists anuncios_leitura on public.anuncios;
create policy anuncios_leitura on public.anuncios for select to authenticated
  using (public.eh_membro(academia_id));
drop policy if exists anuncios_escrita on public.anuncios;
create policy anuncios_escrita on public.anuncios for all to authenticated
  using (public.pode_atender(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_atender(academia_id));

drop policy if exists telas_leitura on public.telas;
create policy telas_leitura on public.telas for select to authenticated
  using (public.eh_membro(academia_id));
drop policy if exists telas_escrita on public.telas;
create policy telas_escrita on public.telas for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

grant select, insert, update, delete on
  public.modelo_90dias, public.pesquisas, public.modelos_mensagem,
  public.anunciantes, public.anuncios, public.telas to authenticated;
grant select on
  public.contatos_aluno, public.tarefas_aluno, public.respostas_nps,
  public.v_tarefas, public.v_nps to authenticated;
grant all on
  public.contatos_aluno, public.modelo_90dias, public.tarefas_aluno, public.pesquisas,
  public.respostas_nps, public.modelos_mensagem, public.anunciantes, public.anuncios,
  public.telas to service_role;

grant execute on function
  public.registrar_contato(uuid, text, public.canal_contato, text, public.resultado_contato),
  public.radar_evasao(uuid, integer),
  public.semear_90dias(uuid),
  public.abrir_90dias(uuid, date),
  public.concluir_tarefa(uuid, text),
  public.abrir_pesquisa(uuid),
  public.minha_pesquisa(uuid),
  public.responder_nps(uuid, smallint, text),
  public.marcar_nps_tratado(uuid),
  public.resumo_nps(uuid, uuid),
  public.semear_mensagens(uuid),
  public.mensagem_para(uuid, text),
  public.avisos_de_hoje(uuid),
  public.criar_tela(uuid, text),
  public.grade_publica(uuid, date),
  public.receber_anunciante(uuid, numeric, public.forma_pagamento, text)
to authenticated;

-- a TV da parede não faz login: lê pelo token
grant execute on function public.tv(text) to anon, authenticated;
