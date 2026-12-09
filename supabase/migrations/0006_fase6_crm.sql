-- =============================================================================
-- Gymbra — Fase 6: CRM e vendas
-- Visitantes e oportunidades no funil, follow-up, aula experimental, coach de
-- vendas na tela, indicação de aluno, parcerias e convênios, e o relatório que
-- mostra onde a venda está travando.
-- Rode depois de 0001 a 0005.
-- =============================================================================

do $$ begin
  create type public.etapa_funil as enum
    ('novo_contato', 'visita_agendada', 'visita_feita', 'experimental', 'proposta', 'negociacao', 'ganha', 'perdida');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.canal_contato as enum ('whatsapp', 'ligacao', 'presencial', 'email', 'instagram', 'outro');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.motivo_perda as enum
    ('preco', 'distancia', 'horario', 'foi_concorrente', 'sem_interesse', 'sem_resposta', 'sem_tempo', 'outro');
exception when duplicate_object then null; end $$;
do $$ begin
  create type public.item_roteiro as enum ('pergunta', 'objecao');
exception when duplicate_object then null; end $$;

-- ---------------------------------------------------------------------------
-- Parcerias e convênios
-- ---------------------------------------------------------------------------
create table if not exists public.parcerias (
  id           uuid primary key default gen_random_uuid(),
  academia_id  uuid not null references public.academias (id) on delete cascade,
  nome         text not null check (length(btrim(nome)) >= 2),
  tipo         text not null default 'empresa',
  contato_nome text,
  contato_telefone text,
  desconto_pct numeric(5, 2) not null default 0 check (desconto_pct between 0 and 100),
  validade     date,
  observacao   text,
  ativa        boolean not null default true,
  criada_em    timestamptz not null default now()
);
create index if not exists parcerias_academia_idx on public.parcerias (academia_id, ativa);

alter table public.alunos add column if not exists parceria_id uuid references public.parcerias (id) on delete set null;
alter table public.alunos add column if not exists indicado_por uuid references public.alunos (id) on delete set null;

-- ---------------------------------------------------------------------------
-- Oportunidades (quem ainda não é aluno)
-- ---------------------------------------------------------------------------
create table if not exists public.oportunidades (
  id            uuid primary key default gen_random_uuid(),
  academia_id   uuid not null references public.academias (id) on delete cascade,
  unidade_id    uuid references public.unidades (id) on delete set null,
  nome          text not null check (length(btrim(nome)) >= 2),
  telefone      text,
  email         text,
  etapa         public.etapa_funil not null default 'novo_contato',
  origem        text,
  objetivo      text,                                   -- o que a pessoa quer, nas palavras dela
  areas         public.area_academia[] not null default '{}',
  plano_id      uuid references public.planos (id) on delete set null,
  valor_estimado numeric(10, 2),
  parceria_id   uuid references public.parcerias (id) on delete set null,
  indicado_por  uuid references public.alunos (id) on delete set null,
  responsavel_id uuid references auth.users (id),
  proximo_contato date,
  aluno_id      uuid references public.alunos (id) on delete set null,
  motivo_perda  public.motivo_perda,
  detalhe_perda text,
  fechada_em    timestamptz,
  observacoes   text,
  criada_por    uuid default auth.uid() references auth.users (id),
  criada_em     timestamptz not null default now(),
  atualizada_em timestamptz not null default now()
);
create index if not exists oportunidades_academia_idx on public.oportunidades (academia_id, etapa, proximo_contato);
create index if not exists oportunidades_resp_idx on public.oportunidades (responsavel_id) where etapa not in ('ganha', 'perdida');

create table if not exists public.interacoes (
  id             uuid primary key default gen_random_uuid(),
  academia_id    uuid not null references public.academias (id) on delete cascade,
  oportunidade_id uuid not null references public.oportunidades (id) on delete cascade,
  canal          public.canal_contato not null default 'whatsapp',
  texto          text,
  etapa_depois   public.etapa_funil,
  feito_por      uuid default auth.uid() references auth.users (id),
  feito_em       timestamptz not null default now()
);
create index if not exists interacoes_idx on public.interacoes (oportunidade_id, feito_em desc);

create table if not exists public.experimentais (
  id             uuid primary key default gen_random_uuid(),
  academia_id    uuid not null references public.academias (id) on delete cascade,
  oportunidade_id uuid references public.oportunidades (id) on delete cascade,
  aluno_id       uuid references public.alunos (id) on delete cascade,
  nome           text not null,
  telefone       text,
  area           public.area_academia,
  quando         timestamptz not null,
  professor_id   uuid references auth.users (id),
  compareceu     boolean,
  observacao     text,
  criada_por     uuid default auth.uid() references auth.users (id),
  criada_em      timestamptz not null default now()
);
create index if not exists experimentais_idx on public.experimentais (academia_id, quando desc);

-- ---------------------------------------------------------------------------
-- Coach de vendas: o roteiro que aparece na tela durante o atendimento
-- ---------------------------------------------------------------------------
create table if not exists public.roteiro_vendas (
  id          uuid primary key default gen_random_uuid(),
  academia_id uuid not null references public.academias (id) on delete cascade,
  tipo        public.item_roteiro not null,
  titulo      text not null,
  texto       text not null,
  ordem       int not null default 0,
  ativo       boolean not null default true
);
create index if not exists roteiro_idx on public.roteiro_vendas (academia_id, tipo, ordem);

-- Roteiro inicial, baseado no método do livro: perguntar antes de oferecer.
create or replace function public.semear_roteiro(p_academia uuid)
returns int language plpgsql security definer set search_path = public as $$
declare v_n int;
begin
  perform public.exigir_gestao(p_academia);
  if exists (select 1 from public.roteiro_vendas where academia_id = p_academia) then
    raise exception 'Esta academia já tem um roteiro. Edite ou apague os itens antes.' using errcode = '22023';
  end if;
  insert into public.roteiro_vendas (academia_id, tipo, titulo, texto, ordem) values
    (p_academia, 'pergunta', 'O que te trouxe aqui hoje?', 'Deixe a pessoa falar até o fim. Anote as palavras dela, não as suas.', 1),
    (p_academia, 'pergunta', 'Há quanto tempo você quer isso?', 'Mostra o tamanho da dor e quanto tempo ela já adiou a decisão.', 2),
    (p_academia, 'pergunta', 'Já treinou antes? Como foi?', 'A experiência anterior diz o que evitar e o que a fez parar.', 3),
    (p_academia, 'pergunta', 'Como seria sua vida daqui a seis meses com isso resolvido?', 'A pessoa vende para si mesma ao responder.', 4),
    (p_academia, 'pergunta', 'Quais dias e horários você consegue vir, de verdade?', 'Combine a frequência possível, não a ideal. Frequência real é o que segura o aluno.', 5),
    (p_academia, 'pergunta', 'O que precisa acontecer hoje para você começar?', 'Pergunta de fechamento: ela mesma diz a condição.', 6),
    (p_academia, 'objecao', 'Está caro', 'Devolva ao objetivo: "Caro comparado a quê?" Divida por dia e compare com o que ela já gasta. Mostre o que está incluso e o custo de continuar adiando.', 1),
    (p_academia, 'objecao', 'Vou pensar', '"Claro. O que ficou na dúvida: o valor, o horário ou o plano?" Marque dia e hora do retorno antes de ela sair.', 2),
    (p_academia, 'objecao', 'Não tenho tempo', 'Pergunte a rotina e monte um treino do tempo que ela tem. Melhor três dias de 40 minutos cumpridos do que cinco de uma hora abandonados.', 3),
    (p_academia, 'objecao', 'Vou ver com meu marido/esposa', '"Faz sentido. Que tal vocês virem juntos conhecer?" Ofereça a experimental para os dois.', 4),
    (p_academia, 'objecao', 'A academia do lado é mais barata', 'Não fale mal do concorrente. Mostre o que só você tem: professor na sala, aulas exclusivas, avaliação, acompanhamento.', 5),
    (p_academia, 'objecao', 'Vou começar mês que vem', '"O que muda no mês que vem?" Ofereça começar agora com o vencimento no dia que combina com o salário dela.', 6);
  get diagnostics v_n = row_count;
  return v_n;
end $$;

-- ---------------------------------------------------------------------------
-- Vista do funil
-- ---------------------------------------------------------------------------
create or replace view public.v_oportunidades with (security_invoker = true) as
select o.*,
  p.nome as plano_nome,
  pa.nome as parceria_nome,
  ind.nome as indicador_nome,
  pf.nome as responsavel_nome,
  (select max(i.feito_em) from public.interacoes i where i.oportunidade_id = o.id) as ultimo_contato,
  (select count(*) from public.interacoes i where i.oportunidade_id = o.id) as contatos,
  (select min(e.quando) from public.experimentais e where e.oportunidade_id = o.id and e.compareceu is null) as experimental_marcada,
  case
    when o.etapa in ('ganha', 'perdida') then 'fechada'
    when o.proximo_contato is null then 'sem_retorno'
    when o.proximo_contato < current_date then 'atrasada'
    when o.proximo_contato = current_date then 'hoje'
    else 'em_dia'
  end as situacao
from public.oportunidades o
left join public.planos p on p.id = o.plano_id
left join public.parcerias pa on pa.id = o.parceria_id
left join public.alunos ind on ind.id = o.indicado_por
left join public.perfis pf on pf.id = o.responsavel_id;

-- ---------------------------------------------------------------------------
-- Regras de segurança
-- ---------------------------------------------------------------------------
alter table public.parcerias      enable row level security;
alter table public.oportunidades  enable row level security;
alter table public.interacoes     enable row level security;
alter table public.experimentais  enable row level security;
alter table public.roteiro_vendas enable row level security;

drop policy if exists parcerias_leitura on public.parcerias;
create policy parcerias_leitura on public.parcerias for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists parcerias_insercao on public.parcerias;
create policy parcerias_insercao on public.parcerias for insert to authenticated
  with check (public.pode_gerir(academia_id) and public.academia_ativa(academia_id));
drop policy if exists parcerias_edicao on public.parcerias;
create policy parcerias_edicao on public.parcerias for update to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

drop policy if exists oportunidades_leitura on public.oportunidades;
create policy oportunidades_leitura on public.oportunidades for select to authenticated using (public.pode_atender(academia_id));
drop policy if exists oportunidades_insercao on public.oportunidades;
create policy oportunidades_insercao on public.oportunidades for insert to authenticated
  with check (public.pode_atender(academia_id) and public.academia_ativa(academia_id)
    and etapa not in ('ganha', 'perdida') and aluno_id is null and fechada_em is null);
drop policy if exists oportunidades_edicao on public.oportunidades;
create policy oportunidades_edicao on public.oportunidades for update to authenticated
  using (public.pode_atender(academia_id) and public.academia_ativa(academia_id) and etapa not in ('ganha', 'perdida'))
  with check (public.pode_atender(academia_id) and etapa not in ('ganha', 'perdida') and aluno_id is null);
drop policy if exists oportunidades_remocao on public.oportunidades;
create policy oportunidades_remocao on public.oportunidades for delete to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id) and etapa not in ('ganha', 'perdida'));

drop policy if exists interacoes_leitura on public.interacoes;
create policy interacoes_leitura on public.interacoes for select to authenticated using (public.pode_atender(academia_id));
drop policy if exists interacoes_insercao on public.interacoes;
create policy interacoes_insercao on public.interacoes for insert to authenticated
  with check (public.pode_atender(academia_id) and public.academia_ativa(academia_id)
    and exists (select 1 from public.oportunidades o where o.id = oportunidade_id and o.academia_id = interacoes.academia_id));

-- professor vê e confirma as experimentais; a recepção agenda
drop policy if exists experimentais_leitura on public.experimentais;
create policy experimentais_leitura on public.experimentais for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists experimentais_insercao on public.experimentais;
create policy experimentais_insercao on public.experimentais for insert to authenticated
  with check (public.pode_atender(academia_id) and public.academia_ativa(academia_id));
drop policy if exists experimentais_edicao on public.experimentais;
create policy experimentais_edicao on public.experimentais for update to authenticated
  using (public.academia_ativa(academia_id) and (public.pode_atender(academia_id) or professor_id = auth.uid()))
  with check (public.eh_membro(academia_id));

drop policy if exists roteiro_leitura on public.roteiro_vendas;
create policy roteiro_leitura on public.roteiro_vendas for select to authenticated using (public.eh_membro(academia_id));
drop policy if exists roteiro_escrita on public.roteiro_vendas;
create policy roteiro_escrita on public.roteiro_vendas for all to authenticated
  using (public.pode_gerir(academia_id) and public.academia_ativa(academia_id))
  with check (public.pode_gerir(academia_id));

create or replace function public.tocar_oportunidade()
returns trigger language plpgsql as $$
begin
  new.atualizada_em := now();
  return new;
end $$;
drop trigger if exists oportunidade_atualizada on public.oportunidades;
create trigger oportunidade_atualizada before update on public.oportunidades
for each row execute function public.tocar_oportunidade();

-- ---------------------------------------------------------------------------
-- Andar com a oportunidade
-- ---------------------------------------------------------------------------
create or replace function public.registrar_interacao(
  p_oportunidade uuid, p_canal public.canal_contato, p_texto text default null,
  p_etapa public.etapa_funil default null, p_proximo_contato date default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_o public.oportunidades%rowtype; v_id uuid;
begin
  select * into v_o from public.oportunidades where id = p_oportunidade;
  if not found then raise exception 'Oportunidade não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_o.academia_id);
  if v_o.etapa in ('ganha', 'perdida') then raise exception 'Esta oportunidade já está fechada.' using errcode = '22023'; end if;
  if p_etapa in ('ganha', 'perdida') then
    raise exception 'Use o botão de fechar a venda ou o de marcar como perdida.' using errcode = '22023';
  end if;

  insert into public.interacoes (academia_id, oportunidade_id, canal, texto, etapa_depois)
  values (v_o.academia_id, p_oportunidade, p_canal, nullif(btrim(coalesce(p_texto, '')), ''), p_etapa)
  returning id into v_id;

  update public.oportunidades set
    etapa = coalesce(p_etapa, etapa),
    proximo_contato = coalesce(p_proximo_contato, proximo_contato)
  where id = p_oportunidade;
  return v_id;
end $$;

create or replace function public.agendar_experimental(
  p_oportunidade uuid, p_quando timestamptz, p_area public.area_academia default null,
  p_professor uuid default null, p_observacao text default null
) returns uuid language plpgsql security definer set search_path = public as $$
declare v_o public.oportunidades%rowtype; v_id uuid;
begin
  select * into v_o from public.oportunidades where id = p_oportunidade;
  if not found then raise exception 'Oportunidade não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_o.academia_id);
  if p_quando < now() - interval '1 day' then raise exception 'A aula experimental não pode ficar no passado.' using errcode = '22023'; end if;
  if p_professor is not null and not exists (select 1 from public.membros m where m.academia_id = v_o.academia_id and m.usuario_id = p_professor and m.ativo) then
    raise exception 'Professor não faz parte da equipe.' using errcode = '22023';
  end if;
  insert into public.experimentais (academia_id, oportunidade_id, nome, telefone, area, quando, professor_id, observacao)
  values (v_o.academia_id, p_oportunidade, v_o.nome, v_o.telefone, coalesce(p_area, v_o.areas[1]), p_quando, p_professor, p_observacao)
  returning id into v_id;
  update public.oportunidades set etapa = 'experimental', proximo_contato = (p_quando at time zone 'America/Sao_Paulo')::date
  where id = p_oportunidade and etapa in ('novo_contato', 'visita_agendada', 'visita_feita');
  return v_id;
end $$;

-- Fechou: vira aluno (novo ou já existente) e sai do funil
create or replace function public.ganhar_oportunidade(p_oportunidade uuid, p_aluno uuid default null)
returns uuid language plpgsql security definer set search_path = public as $$
declare v_o public.oportunidades%rowtype; v_aluno uuid;
begin
  select * into v_o from public.oportunidades where id = p_oportunidade for update;
  if not found then raise exception 'Oportunidade não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_o.academia_id);
  if v_o.etapa in ('ganha', 'perdida') then raise exception 'Esta oportunidade já está fechada.' using errcode = '22023'; end if;

  if p_aluno is not null then
    if not exists (select 1 from public.alunos a where a.id = p_aluno and a.academia_id = v_o.academia_id) then
      raise exception 'Aluno não encontrado.' using errcode = 'P0002';
    end if;
    v_aluno := p_aluno;
    update public.alunos set
      parceria_id = coalesce(parceria_id, v_o.parceria_id),
      indicado_por = coalesce(indicado_por, v_o.indicado_por),
      como_conheceu = coalesce(como_conheceu, v_o.origem),
      objetivo = coalesce(objetivo, v_o.objetivo)
    where id = p_aluno;
  else
    insert into public.alunos (academia_id, unidade_id, nome, telefone, email, objetivo, como_conheceu,
      parceria_id, indicado_por, consentimento_lgpd_em)
    values (v_o.academia_id, v_o.unidade_id, v_o.nome, v_o.telefone, v_o.email, v_o.objetivo, v_o.origem,
      v_o.parceria_id, v_o.indicado_por, now())
    returning id into v_aluno;
  end if;

  update public.oportunidades set etapa = 'ganha', aluno_id = v_aluno, fechada_em = now(), proximo_contato = null
  where id = p_oportunidade;
  update public.experimentais set aluno_id = v_aluno where oportunidade_id = p_oportunidade;
  return v_aluno;
end $$;

create or replace function public.perder_oportunidade(p_oportunidade uuid, p_motivo public.motivo_perda, p_detalhe text default null)
returns void language plpgsql security definer set search_path = public as $$
declare v_o public.oportunidades%rowtype;
begin
  select * into v_o from public.oportunidades where id = p_oportunidade for update;
  if not found then raise exception 'Oportunidade não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_atendimento(v_o.academia_id);
  if v_o.etapa in ('ganha', 'perdida') then raise exception 'Esta oportunidade já está fechada.' using errcode = '22023'; end if;
  update public.oportunidades set etapa = 'perdida', motivo_perda = p_motivo, detalhe_perda = nullif(btrim(coalesce(p_detalhe, '')), ''),
    fechada_em = now(), proximo_contato = null
  where id = p_oportunidade;
end $$;

-- Voltar uma oportunidade fechada para o funil (erro de clique, ou o cliente voltou)
create or replace function public.reabrir_oportunidade(p_oportunidade uuid, p_etapa public.etapa_funil default 'negociacao')
returns void language plpgsql security definer set search_path = public as $$
declare v_o public.oportunidades%rowtype;
begin
  select * into v_o from public.oportunidades where id = p_oportunidade for update;
  if not found then raise exception 'Oportunidade não encontrada.' using errcode = 'P0002'; end if;
  perform public.exigir_gestao(v_o.academia_id);
  if p_etapa in ('ganha', 'perdida') then raise exception 'Escolha uma etapa do funil.' using errcode = '22023'; end if;
  update public.oportunidades set etapa = p_etapa, motivo_perda = null, detalhe_perda = null, fechada_em = null,
    aluno_id = null, proximo_contato = current_date
  where id = p_oportunidade;
end $$;

-- ---------------------------------------------------------------------------
-- Relatório de vendas
-- ---------------------------------------------------------------------------
create or replace function public.relatorio_vendas(p_academia uuid, p_inicio date, p_fim date)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v jsonb;
begin
  if not public.pode_atender(p_academia) then
    raise exception 'Sem acesso ao funil desta academia.' using errcode = '42501';
  end if;
  with op as (
    select * from public.oportunidades where academia_id = p_academia and criada_em::date between p_inicio and p_fim
  ), fechadas as (
    select * from public.oportunidades where academia_id = p_academia and fechada_em::date between p_inicio and p_fim
  )
  select jsonb_build_object(
    'novas', (select count(*) from op),
    'ganhas', (select count(*) from fechadas where etapa = 'ganha'),
    'perdidas', (select count(*) from fechadas where etapa = 'perdida'),
    'conversao', (select case when count(*) > 0 then round(100.0 * count(*) filter (where etapa = 'ganha') / count(*), 1) else 0 end from fechadas),
    'abertas', (select count(*) from public.oportunidades where academia_id = p_academia and etapa not in ('ganha', 'perdida')),
    'atrasadas', (select count(*) from public.oportunidades where academia_id = p_academia and etapa not in ('ganha', 'perdida') and proximo_contato < current_date),
    'valor_ganho', (select coalesce(sum(valor_estimado), 0) from fechadas where etapa = 'ganha'),
    'dias_para_fechar', (select coalesce(round(avg(extract(epoch from (fechada_em - criada_em)) / 86400)::numeric, 1), 0) from fechadas where etapa = 'ganha'),
    'por_etapa', coalesce((select jsonb_agg(jsonb_build_object('etapa', e, 'quantas', q)) from (
        select etapa as e, count(*) as q from public.oportunidades
        where academia_id = p_academia and etapa not in ('ganha', 'perdida') group by etapa) t), '[]'::jsonb),
    'por_origem', coalesce((select jsonb_agg(jsonb_build_object('origem', o, 'novas', n, 'ganhas', g) order by n desc) from (
        select coalesce(origem, 'Não informado') as o, count(*) as n, count(*) filter (where etapa = 'ganha') as g
        from op group by 1) t), '[]'::jsonb),
    'por_responsavel', coalesce((select jsonb_agg(jsonb_build_object('nome', nm, 'ganhas', g, 'perdidas', pd) order by g desc) from (
        select coalesce(pf.nome, 'Sem responsável') as nm,
          count(*) filter (where f.etapa = 'ganha') as g, count(*) filter (where f.etapa = 'perdida') as pd
        from fechadas f left join public.perfis pf on pf.id = f.responsavel_id group by 1) t), '[]'::jsonb),
    'motivos_perda', coalesce((select jsonb_agg(jsonb_build_object('motivo', m, 'quantas', q) order by q desc) from (
        select motivo_perda as m, count(*) as q from fechadas where etapa = 'perdida' group by 1) t), '[]'::jsonb),
    'experimentais', (select count(*) from public.experimentais where academia_id = p_academia and quando::date between p_inicio and p_fim),
    'experimentais_compareceu', (select count(*) from public.experimentais where academia_id = p_academia and quando::date between p_inicio and p_fim and compareceu),
    'indicacoes', (select count(*) from op where indicado_por is not null),
    'indicacoes_ganhas', (select count(*) from fechadas where indicado_por is not null and etapa = 'ganha')
  ) into v;
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- Permissões
-- ---------------------------------------------------------------------------
revoke execute on function public.semear_roteiro(uuid) from public, anon;
revoke execute on function public.registrar_interacao(uuid, public.canal_contato, text, public.etapa_funil, date) from public, anon;
revoke execute on function public.agendar_experimental(uuid, timestamptz, public.area_academia, uuid, text) from public, anon;
revoke execute on function public.ganhar_oportunidade(uuid, uuid) from public, anon;
revoke execute on function public.perder_oportunidade(uuid, public.motivo_perda, text) from public, anon;
revoke execute on function public.reabrir_oportunidade(uuid, public.etapa_funil) from public, anon;
revoke execute on function public.relatorio_vendas(uuid, date, date) from public, anon;

grant execute on function public.semear_roteiro(uuid) to authenticated;
grant execute on function public.registrar_interacao(uuid, public.canal_contato, text, public.etapa_funil, date) to authenticated;
grant execute on function public.agendar_experimental(uuid, timestamptz, public.area_academia, uuid, text) to authenticated;
grant execute on function public.ganhar_oportunidade(uuid, uuid) to authenticated;
grant execute on function public.perder_oportunidade(uuid, public.motivo_perda, text) to authenticated;
grant execute on function public.reabrir_oportunidade(uuid, public.etapa_funil) to authenticated;
grant execute on function public.relatorio_vendas(uuid, date, date) to authenticated;

grant select, insert, update on public.parcerias to authenticated;
grant select, insert, update, delete on public.oportunidades to authenticated;
grant select, insert on public.interacoes to authenticated;
grant select, insert, update on public.experimentais to authenticated;
grant select, insert, update, delete on public.roteiro_vendas to authenticated;
grant select on public.v_oportunidades to authenticated;
grant all on public.oportunidades, public.interacoes, public.experimentais, public.parcerias, public.roteiro_vendas to service_role;
