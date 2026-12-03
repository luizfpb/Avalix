-- 0063 — ativação, eventos de produto, lembretes por e-mail e cor dos relatórios.
-- Aplicar depois da 0062.
--
-- 1. organizations.pdf_accent: cor do estúdio nos PDFs (owner/admin editam,
--    pela policy de update que já existe na tabela).
-- 2. organizations.lifecycle_emails: o dono pode desligar os lembretes do
--    teste grátis.
-- 3. get_org_activation(org): quanto a organização já usou o app (contagens e
--    primeiras datas). Alimenta os "Primeiros passos" do Início e o aviso de
--    fim de teste ("você tem 6 alunos e 14 treinos registrados").
-- 4. product_events + track_event: o pouco que as tabelas do app não contam
--    (copiou o link, abriu os planos). Sem terceiros e sem dado pessoal: só o
--    nome do evento, de uma lista fechada, e propriedades pequenas.
-- 5. app.funil_ativacao: o funil por organização, para o dono do Avalix ler
--    no SQL Editor. Fica no schema app, fora da API.
-- 6. Fila dos lembretes do teste (lifecycle_email_queue / mark_lifecycle_email_sent),
--    só para service_role: quem envia é a Edge Function lifecycle-emails.
begin;

-- 1 e 2 ---------------------------------------------------------------------
alter table public.organizations
  add column if not exists pdf_accent text
    check (pdf_accent is null or pdf_accent ~ '^#[0-9a-fA-F]{6}$');

alter table public.organizations
  add column if not exists lifecycle_emails boolean not null default true;

-- 3 -------------------------------------------------------------------------
-- Interna: sem checagem de acesso. Quem expõe é get_org_activation (membro) e
-- a fila de e-mails (service_role).
create or replace function app.org_activation(p_org uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'subjects', (select count(*) from public.subjects s where s.org_id = p_org and s.is_active),
    'assessments', (select count(*) from public.assessments a where a.org_id = p_org),
    'plans', (select count(*) from public.workout_plans p where p.org_id = p_org),
    'links', (select count(*) from public.workout_links l where l.org_id = p_org),
    'logs', (select count(*) from public.workout_logs w where w.org_id = p_org and not w.in_progress),
    'student_logs', (select count(*) from public.workout_logs w
                      where w.org_id = p_org and not w.in_progress and w.source = 'student'),
    'first_subject_at', (select min(s.created_at) from public.subjects s where s.org_id = p_org),
    'first_assessment_at', (select min(a.created_at) from public.assessments a where a.org_id = p_org),
    'first_plan_at', (select min(p.created_at) from public.workout_plans p where p.org_id = p_org),
    'first_link_at', (select min(l.created_at) from public.workout_links l where l.org_id = p_org),
    'first_student_log_at', (select min(w.created_at) from public.workout_logs w
                              where w.org_id = p_org and not w.in_progress and w.source = 'student')
  )
$$;
revoke all on function app.org_activation(uuid) from public;

create or replace function public.get_org_activation(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not app.is_member(p_org) then
    raise exception 'organização inexistente ou sem acesso';
  end if;
  return app.org_activation(p_org);
end;
$$;
revoke all on function public.get_org_activation(uuid) from public;
grant execute on function public.get_org_activation(uuid) to authenticated;

-- 4 -------------------------------------------------------------------------
create table if not exists public.product_events (
  id          bigint generated always as identity primary key,
  org_id      uuid not null references public.organizations(id) on delete cascade,
  user_id     uuid references public.profiles(id) on delete set null,
  event       text not null check (event in (
                'onboarding_visto',
                'onboarding_passo_aberto',
                'onboarding_dispensado',
                'link_treino_copiado',
                'link_treino_whatsapp',
                'planos_vistos',
                'checkout_iniciado',
                'relatorio_mensal_gerado')),
  props       jsonb not null default '{}'::jsonb
              check (jsonb_typeof(props) = 'object' and pg_column_size(props) <= 512),
  created_at  timestamptz not null default now()
);
create index if not exists product_events_event_idx on public.product_events (event, created_at desc);
create index if not exists product_events_org_idx on public.product_events (org_id, created_at desc);
create index if not exists product_events_user_idx on public.product_events (user_id, created_at desc);

alter table public.product_events enable row level security;
revoke all on public.product_events from anon, authenticated;
grant select, insert on public.product_events to service_role;
-- sem policy: ninguém lê pela API; escrita só pela RPC abaixo.

-- Telemetria nunca pode quebrar a tela: evento fora da lista, quem não é
-- membro ou excesso de eventos são ignorados em silêncio, sem erro.
create or replace function public.track_event(p_org uuid, p_event text, p_props jsonb default '{}'::jsonb)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
begin
  if v_user is null or p_org is null or not app.is_member(p_org) then
    return;
  end if;
  if p_event not in ('onboarding_visto', 'onboarding_passo_aberto', 'onboarding_dispensado',
                     'link_treino_copiado', 'link_treino_whatsapp', 'planos_vistos',
                     'checkout_iniciado', 'relatorio_mensal_gerado') then
    return;
  end if;
  if p_props is null or jsonb_typeof(p_props) <> 'object' or pg_column_size(p_props) > 512 then
    p_props := '{}'::jsonb;
  end if;
  -- teto por pessoa: 120 eventos por hora
  if (select count(*) from public.product_events e
       where e.user_id = v_user and e.created_at > now() - interval '1 hour') >= 120 then
    return;
  end if;
  insert into public.product_events (org_id, user_id, event, props)
  values (p_org, v_user, p_event, p_props);
end;
$$;
revoke all on function public.track_event(uuid, text, jsonb) from public;
grant execute on function public.track_event(uuid, text, jsonb) to authenticated;

-- 5 -------------------------------------------------------------------------
-- Uma linha por organização, com as datas de cada passo do funil. Consulta
-- típica: select * from app.funil_ativacao order by criada_em desc;
create or replace view app.funil_ativacao as
select
  o.id as org_id,
  o.name as organizacao,
  o.created_at as criada_em,
  sub.status,
  sub.plan_id,
  sub.trial_ends_at,
  (act ->> 'first_subject_at')::timestamptz as primeiro_aluno,
  (act ->> 'first_assessment_at')::timestamptz as primeira_avaliacao,
  (act ->> 'first_plan_at')::timestamptz as primeiro_treino,
  (act ->> 'first_link_at')::timestamptz as primeiro_link,
  (act ->> 'first_student_log_at')::timestamptz as primeiro_registro_do_aluno,
  (act ->> 'subjects')::int as alunos_ativos,
  (act ->> 'logs')::int as sessoes,
  (select count(*) from public.product_events e
    where e.org_id = o.id and e.event = 'planos_vistos') as viu_planos,
  (select count(*) from public.product_events e
    where e.org_id = o.id and e.event = 'checkout_iniciado') as iniciou_checkout
from public.organizations o
left join public.org_subscriptions sub on sub.org_id = o.id
cross join lateral app.org_activation(o.id) as act;
revoke all on app.funil_ativacao from public, anon, authenticated;

-- 6 -------------------------------------------------------------------------
create table if not exists app.lifecycle_emails (
  org_id   uuid not null references public.organizations(id) on delete cascade,
  kind     text not null check (kind in ('boas_vindas', 'dia3', 'vespera')),
  sent_at  timestamptz not null default now(),
  primary key (org_id, kind)
);
revoke all on app.lifecycle_emails from public, anon, authenticated;

-- Quem deve receber qual lembrete agora. Uma linha por organização (o
-- lembrete mais urgente), só em teste, com lembretes ligados, dono com
-- e-mail e lembrete ainda não enviado:
--   boas_vindas: 20 h a 3 dias depois do cadastro;
--   dia3:        3 a 6 dias depois do cadastro;
--   vespera:     o teste termina nas próximas 36 h.
create or replace function public.lifecycle_email_queue()
returns table (
  org_id uuid,
  kind text,
  email text,
  owner_name text,
  org_name text,
  subject_term text,
  trial_ends_at timestamptz,
  activation jsonb
)
language sql stable security definer set search_path = ''
as $$
  with base as (
    select o.id, o.name, o.subject_term, o.created_at, sub.trial_ends_at,
           u.email, coalesce(nullif(p.full_name, ''), '') as owner_name,
           case
             when sub.trial_ends_at > now() and sub.trial_ends_at <= now() + interval '36 hours'
               then 'vespera'
             when o.created_at <= now() - interval '3 days' and o.created_at > now() - interval '6 days'
               then 'dia3'
             when o.created_at <= now() - interval '20 hours' and o.created_at > now() - interval '3 days'
               then 'boas_vindas'
           end as kind
      from public.organizations o
      join public.org_subscriptions sub on sub.org_id = o.id and sub.status = 'trial'
      join lateral (
        select m.user_id from public.org_members m
         where m.org_id = o.id and m.role = 'owner'
         order by m.created_at limit 1
      ) own on true
      join auth.users u on u.id = own.user_id
      left join public.profiles p on p.id = own.user_id
     where o.lifecycle_emails
       and u.email is not null
  )
  select b.id, b.kind, b.email, b.owner_name, b.name, b.subject_term, b.trial_ends_at,
         app.org_activation(b.id)
    from base b
   where b.kind is not null
     and not exists (select 1 from app.lifecycle_emails le where le.org_id = b.id and le.kind = b.kind)
$$;
revoke all on function public.lifecycle_email_queue() from public, anon, authenticated;
grant execute on function public.lifecycle_email_queue() to service_role;

create or replace function public.mark_lifecycle_email_sent(p_org uuid, p_kind text)
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into app.lifecycle_emails (org_id, kind) values (p_org, p_kind)
  on conflict (org_id, kind) do nothing
$$;
revoke all on function public.mark_lifecycle_email_sent(uuid, text) from public, anon, authenticated;
grant execute on function public.mark_lifecycle_email_sent(uuid, text) to service_role;

create or replace function public.app_schema_version()
returns text language sql immutable set search_path = ''
as $$ select '0063'::text $$;
revoke execute on function public.app_schema_version() from public;
grant execute on function public.app_schema_version() to anon, authenticated;
commit;
