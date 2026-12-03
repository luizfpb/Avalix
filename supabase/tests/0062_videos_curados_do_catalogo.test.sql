-- Somente PostgreSQL/Supabase descartável, com migrations até a 0062.
-- Só leitura do catálogo semeado pelas migrations; rollback ao fim.
begin;
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pgtap') then
    execute 'create extension if not exists pgtap with schema extensions';
  end if;
end; $$;
set local search_path = public, extensions, pg_catalog;
select plan(5);

select ok(public.app_schema_version() >= '0062', 'schema inclui os vídeos curados do catálogo');

select is(
  (select array_agg(name order by name) from public.exercises
    where org_id is null and catalog_video_url is null),
  null,
  'todo exercício do catálogo global tem vídeo curado (exercício novo no catálogo precisa de um)');

select is(
  (select count(*)::int from public.exercises
    where org_id is null and not app.youtube_url_ok(catalog_video_url)),
  0,
  'todos os links estão na forma canônica que o banco aceita');

select is(
  (select catalog_video_url from public.exercises where org_id is null and name = 'Rosca direta com barra'),
  'https://www.youtube.com/watch?v=s4B8UW3BMqk',
  'o vídeo é o escolhido para aquele exercício, casado pelo nome');

-- Variações diferentes não caem todas no mesmo vídeo genérico: a escolha é
-- por variação (polia x corda x barra, halter x máquina).
select cmp_ok(
  (select count(distinct catalog_video_url)::int from public.exercises where org_id is null),
  '>=',
  (select (count(*) * 9 / 10)::int from public.exercises where org_id is null),
  'quase todo exercício tem um vídeo próprio');

select * from finish();
rollback;
