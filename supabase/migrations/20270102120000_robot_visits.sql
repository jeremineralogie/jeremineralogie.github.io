-- Visites de robots : écartées de toutes les statistiques de l'admin (les données ne sont jamais supprimées).
--
-- Une visite est marquée « robot » quand TOUTES ces conditions sont réunies :
--   1. le navigateur n'est pas en français (langue relevée à l'arrivée : événement « env ») ;
--   2. la visite n'a affiché qu'une page au plus ;
--   3. elle n'a produit aucune interaction (ni temps passé, ni défilement, ni clic, ni réponse à un jeu : aucun événement autre que « env ») ;
--   4. elle ne vient d'aucun site (pas de référent : accès direct).
-- La visite doit avoir au moins 2 heures : un visiteur resté longtemps sur une page n'envoie son temps passé qu'en la quittant.
-- Si une interaction arrive après coup, la marque est retirée automatiquement.
--
-- Fonctionnement : la table robot_visits liste les visites écartées ; les règles de lecture de l'administrateur sur page_views et site_events
-- les masquent. Toutes les statistiques (fonctions « invoker ») lisent ces tables avec les droits de l'administrateur : elles sont donc filtrées d'un coup.
-- Pour tout remettre : delete from public.robot_visits; (ou supprimer la condition « not exists » des deux règles).

create table if not exists public.robot_visits (
  visit_id uuid primary key,
  reason text not null default 'navigateur non français, une page au plus, aucune interaction, sans origine',
  flagged_at timestamptz not null default now()
);
alter table public.robot_visits enable row level security;
revoke all on public.robot_visits from anon, authenticated;
grant select, delete on public.robot_visits to authenticated;
drop policy if exists robot_visits_admin_all on public.robot_visits;
create policy robot_visits_admin_all on public.robot_visits for all to authenticated
  using ((select private.is_admin())) with check ((select private.is_admin()));

-- Marquage (sans contrôle d'identité : réservé à la base elle-même ; les visiteurs ne peuvent pas l'appeler).
create or replace function private.flag_robot_visits_core()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare added integer;
begin
  -- Une visite marquée à tort (interaction arrivée après coup) redevient une visite normale.
  delete from public.robot_visits r
  where exists (select 1 from public.site_events s where s.visit_id = r.visit_id and s.kind <> 'env');

  insert into public.robot_visits (visit_id)
  select env.visit_id
  from (
    select visit_id, min(name) as lang
    from public.site_events
    where kind = 'env'
    group by visit_id
    having max(created_at) < now() - interval '2 hours'
  ) env
  where env.lang is not null and env.lang !~* '^fr'
    and not exists (select 1 from public.site_events s where s.visit_id = env.visit_id and s.kind <> 'env')
    and (select count(*) from public.page_views p where p.visit_id = env.visit_id) <= 1
    and not exists (select 1 from public.page_views p where p.visit_id = env.visit_id and p.referrer_host is not null)
  on conflict (visit_id) do nothing;
  get diagnostics added = row_count;
  return added;
end;
$$;
revoke all on function private.flag_robot_visits_core() from public, anon, authenticated;

-- Appelée par l'admin à l'ouverture des statistiques : marque les nouvelles visites de robots.
create or replace function public.flag_robot_visits()
returns integer
language plpgsql
security definer
set search_path = public
as $$
begin
  if not (select private.is_admin()) then raise exception 'Réservé à l''administrateur'; end if;
  return private.flag_robot_visits_core();
end;
$$;
revoke all on function public.flag_robot_visits() from public, anon;
grant execute on function public.flag_robot_visits() to authenticated;

-- Chiffres affichés dans la page Statistiques : « N visites de robots écartées ».
create or replace function public.admin_robot_summary(p_from timestamptz, p_to timestamptz)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare result jsonb;
begin
  if not (select private.is_admin()) then raise exception 'Réservé à l''administrateur'; end if;
  select jsonb_build_object('visits', count(*), 'pages', coalesce(sum(x.n), 0), 'total', (select count(*) from public.robot_visits))
  into result
  from (
    select (select count(*) from public.page_views p where p.visit_id = r.visit_id) as n,
           coalesce((select min(p.created_at) from public.page_views p where p.visit_id = r.visit_id),
                    (select min(s.created_at) from public.site_events s where s.visit_id = r.visit_id)) as t
    from public.robot_visits r
  ) x
  where x.t >= p_from and x.t < p_to;
  return result;
end;
$$;
revoke all on function public.admin_robot_summary(timestamptz, timestamptz) from public, anon;
grant execute on function public.admin_robot_summary(timestamptz, timestamptz) to authenticated;

-- Règles de lecture de l'administrateur : les visites de robots ne sont plus visibles (donc plus comptées).
drop policy if exists page_views_admin_select on public.page_views;
create policy page_views_admin_select on public.page_views for select to authenticated
  using ((select private.is_admin()) and not exists (select 1 from public.robot_visits r where r.visit_id = page_views.visit_id));
drop policy if exists site_events_admin_select on public.site_events;
create policy site_events_admin_select on public.site_events for select to authenticated
  using ((select private.is_admin()) and not exists (select 1 from public.robot_visits r where r.visit_id = site_events.visit_id));

-- Marquage de l'historique existant.
select private.flag_robot_visits_core();
