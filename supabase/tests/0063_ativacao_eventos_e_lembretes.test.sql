-- Somente PostgreSQL/Supabase descartável, com migrations até a 0063.
begin;
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pgtap') then
    execute 'create extension if not exists pgtap with schema extensions';
  end if;
end; $$;
set local search_path = public, extensions, pg_catalog;
select plan(16);

select ok(public.app_schema_version() >= '0063', 'schema inclui ativação, eventos e lembretes');

create function pg_temp.act(p_user uuid, p_aal text) returns void language sql as $$
  select set_config('request.jwt.claim.sub', coalesce(p_user::text, ''), true);
  select set_config('request.jwt.claims', json_build_object(
    'sub', p_user, 'role', 'authenticated', 'aal', p_aal)::text, true);
$$;

insert into auth.users(id, raw_user_meta_data, email) values
 ('63000000-0000-0000-0000-000000000001', '{"full_name":"Dona 0063"}', 'dona0063@exemplo.com'),
 ('63000000-0000-0000-0000-000000000009', '{"full_name":"Intrusa"}', 'intrusa@exemplo.com');
select pg_temp.act('63000000-0000-0000-0000-000000000001', 'aal2');
insert into public.organizations(id, name, created_at)
values ('63000000-0000-0000-0000-000000000002', 'Org pgTAP 0063', now() - interval '2 days');
insert into public.org_members(org_id, user_id, role) values
 ('63000000-0000-0000-0000-000000000002', '63000000-0000-0000-0000-000000000001', 'owner');
insert into public.subjects(id, org_id, full_name, birth_date, sex) values
 ('63000000-0000-0000-0000-000000000003', '63000000-0000-0000-0000-000000000002', 'Aluna 0063', '1990-01-01', 'F');

-- ativação
select is((public.get_org_activation('63000000-0000-0000-0000-000000000002') ->> 'subjects')::int, 1,
  'conta o aluno ativo');
select is((public.get_org_activation('63000000-0000-0000-0000-000000000002') ->> 'student_logs')::int, 0,
  'sem registro do aluno ainda');
select ok(public.get_org_activation('63000000-0000-0000-0000-000000000002') ? 'first_link_at',
  'devolve as primeiras datas do funil');

select pg_temp.act('63000000-0000-0000-0000-000000000009', 'aal2');
select throws_ok(
  $$ select public.get_org_activation('63000000-0000-0000-0000-000000000002') $$,
  'P0001', 'organização inexistente ou sem acesso', 'quem não é membro não lê a ativação');

-- eventos
select lives_ok(
  $$ select public.track_event('63000000-0000-0000-0000-000000000002', 'planos_vistos') $$,
  'não membro chamando track_event não recebe erro');
select is((select count(*)::int from public.product_events), 0, 'e o evento dele não é gravado');

select pg_temp.act('63000000-0000-0000-0000-000000000001', 'aal2');
select public.track_event('63000000-0000-0000-0000-000000000002', 'planos_vistos', '{"origem":"banner"}');
select public.track_event('63000000-0000-0000-0000-000000000002', 'evento_inventado');
select public.track_event('63000000-0000-0000-0000-000000000002', 'checkout_iniciado', '[1,2]');
select is((select count(*)::int from public.product_events), 2, 'grava só eventos da lista');
select is((select props from public.product_events where event = 'checkout_iniciado'), '{}'::jsonb,
  'propriedade que não é objeto vira objeto vazio');

select ok(not has_table_privilege('authenticated', 'public.product_events', 'select'),
  'ninguém lê os eventos pela API');
select ok(not has_function_privilege('authenticated', 'public.lifecycle_email_queue()', 'execute'),
  'a fila de e-mails não é exposta a usuários');
select ok(has_function_privilege('service_role', 'public.lifecycle_email_queue()', 'execute'),
  'a Edge Function (service_role) lê a fila');

-- fila de lembretes
reset role;
select is(
  (select kind from public.lifecycle_email_queue() where org_id = '63000000-0000-0000-0000-000000000002'),
  'boas_vindas', 'dois dias depois do cadastro: boas-vindas');
select public.mark_lifecycle_email_sent('63000000-0000-0000-0000-000000000002', 'boas_vindas');
select is(
  (select count(*)::int from public.lifecycle_email_queue() where org_id = '63000000-0000-0000-0000-000000000002'),
  0, 'lembrete enviado não volta para a fila');

update public.org_subscriptions set trial_ends_at = now() + interval '20 hours'
 where org_id = '63000000-0000-0000-0000-000000000002';
select is(
  (select kind from public.lifecycle_email_queue() where org_id = '63000000-0000-0000-0000-000000000002'),
  'vespera', 'teste acabando em menos de 36 h: véspera');

update public.organizations set lifecycle_emails = false where id = '63000000-0000-0000-0000-000000000002';
select is(
  (select count(*)::int from public.lifecycle_email_queue() where org_id = '63000000-0000-0000-0000-000000000002'),
  0, 'quem desligou os lembretes não recebe');

select * from finish();
rollback;
