-- Usage events + read functions for the owner's admin panel (/admin).
--
-- Why a separate table: guests are deleted after 3 days without activity, and a guest who signs in to an existing
-- account is deleted too (lib/auth/guestMerge.ts). Their profiles and plans go with them, so the per-user tables
-- cannot show how many people came, made a plan, sent it to eBag or came back a week later. Events stay.
--
-- Privacy: no foreign key to auth.users, so an event outlives its user. user_id is then a bare id that points to
-- nobody. "Delete my account" sets user_id = null on that user's events (app/profile/actions.ts). Events hold no
-- body data (sex, age, height, weight): only what the business numbers need.
-- Access: service role only (the server, after the admin check in lib/admin/auth.ts). No client access at all.

create table public.events (
  id         bigserial primary key,
  user_id    uuid,
  type       text not null check (type in ('plan_created', 'plan_failed', 'cart_sent', 'ebag_connected')),
  guest      boolean,
  data       jsonb not null default '{}',
  created_at timestamptz not null default now()
);
create index events_created_at_idx on public.events (created_at desc);
create index events_user_idx on public.events (user_id, created_at);

alter table public.events enable row level security;
revoke all on public.events from anon, authenticated;

-- History from before this table: the plans and eBag connections that still exist.
insert into public.events (user_id, type, guest, data, created_at)
select p.user_id, 'plan_created', u.is_anonymous,
       jsonb_build_object('plan_id', p.id, 'checkout_eur', p.checkout_eur, 'backfill', true), p.created_at
from public.plans p
join auth.users u on u.id = p.user_id;

insert into public.events (user_id, type, guest, data, created_at)
select c.user_id, 'ebag_connected', u.is_anonymous, '{"backfill": true}'::jsonb, c.connected_at
from public.ebag_connections c
join auth.users u on u.id = c.user_id;

-- ---------------------------------------------------------------------------
-- Read functions for /admin. security definer: they read auth.users, which the API does not expose.
-- Weeks start on Monday, Sofia time.
-- ---------------------------------------------------------------------------

-- Everyone with a login (accounts and guests that still exist), newest activity first.
create or replace function public.admin_users()
returns table (
  id              uuid,
  email           text,
  is_guest        boolean,
  provider        text,
  created_at      timestamptz,
  last_sign_in_at timestamptz,
  goal            text,
  nutrition_mode  text,
  budget_eur      numeric,
  plans           bigint,
  last_plan_at    timestamptz,
  last_checkout   numeric,
  carts           bigint,
  cart_value_eur  numeric,
  ebag_status     text
)
language sql
stable
security definer
set search_path = ''
as $$
  select u.id,
         u.email::text,
         coalesce(u.is_anonymous, false),
         u.raw_app_meta_data ->> 'provider',
         u.created_at,
         u.last_sign_in_at,
         pr.goal,
         pr.nutrition_mode,
         pr.budget_eur,
         coalesce(pl.n, 0),
         pl.last_at,
         pl.last_checkout,
         coalesce(ev.carts, 0),
         coalesce(ev.value, 0),
         ec.status
  from auth.users u
  left join public.profiles pr on pr.user_id = u.id
  left join lateral (
    select count(*) as n,
           max(p.created_at) as last_at,
           (array_agg(p.checkout_eur order by p.created_at desc))[1] as last_checkout
    from public.plans p
    where p.user_id = u.id
  ) pl on true
  left join lateral (
    select count(distinct e.data ->> 'plan_id') as carts,
           sum((e.data ->> 'value_eur')::numeric) as value
    from public.events e
    where e.user_id = u.id and e.type = 'cart_sent'
  ) ev on true
  left join public.ebag_connections ec on ec.user_id = u.id
  order by greatest(u.created_at, coalesce(pl.last_at, u.created_at)) desc;
$$;

-- All-time totals.
create or replace function public.admin_totals()
returns table (
  accounts       bigint,
  guests         bigint,
  people         bigint,
  plans          bigint,
  plans_failed   bigint,
  carts          bigint,
  cart_value_eur numeric,
  ebag_connected bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    (select count(*) from auth.users where not coalesce(is_anonymous, false)),
    (select count(*) from auth.users where coalesce(is_anonymous, false)),
    (select count(distinct user_id) from public.events where type = 'plan_created'),
    (select count(*) from public.events where type = 'plan_created'),
    (select count(*) from public.events where type = 'plan_failed'),
    (select count(distinct coalesce(user_id::text, '') || ':' || coalesce(data ->> 'plan_id', ''))
       from public.events where type = 'cart_sent'),
    (select coalesce(sum((data ->> 'value_eur')::numeric), 0) from public.events where type = 'cart_sent'),
    (select count(*) from public.ebag_connections where status = 'connected');
$$;

-- One row per week, newest first. new_users: people whose first plan was that week.
-- active_users: people who made a plan or sent one to eBag that week. carts: distinct plans sent to eBag.
create or replace function public.admin_weekly(n_weeks int default 12)
returns table (
  week           date,
  new_users      bigint,
  active_users   bigint,
  plans          bigint,
  plans_failed   bigint,
  carts          bigint,
  cart_value_eur numeric,
  ebag_connects  bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with ev as (
    select e.user_id, e.type, e.data,
           date_trunc('week', e.created_at at time zone 'Europe/Sofia')::date as wk
    from public.events e
  ),
  firsts as (
    select user_id, min(wk) as wk from ev where user_id is not null and type = 'plan_created' group by user_id
  ),
  this_week as (select date_trunc('week', now() at time zone 'Europe/Sofia')::date as wk),
  series as (
    select (t.wk - 7 * g)::date as wk from this_week t, generate_series(0, greatest(n_weeks, 1) - 1) as g
  )
  select s.wk,
         (select count(*) from firsts f where f.wk = s.wk),
         (select count(distinct ev.user_id) from ev where ev.wk = s.wk and ev.type in ('plan_created', 'cart_sent')),
         (select count(*) from ev where ev.wk = s.wk and ev.type = 'plan_created'),
         (select count(*) from ev where ev.wk = s.wk and ev.type = 'plan_failed'),
         (select count(distinct coalesce(ev.user_id::text, '') || ':' || coalesce(ev.data ->> 'plan_id', ''))
            from ev where ev.wk = s.wk and ev.type = 'cart_sent'),
         (select coalesce(sum((ev.data ->> 'value_eur')::numeric), 0) from ev where ev.wk = s.wk and ev.type = 'cart_sent'),
         (select count(*) from ev where ev.wk = s.wk and ev.type = 'ebag_connected')
  from series s
  order by s.wk desc;
$$;

-- Do people come back? Cohort = the week of a person's first activity (a plan or a cart sent to eBag).
-- week1..week4: how many of them were active again 1..4 weeks later.
create or replace function public.admin_retention(n_weeks int default 8)
returns table (cohort date, users bigint, week1 bigint, week2 bigint, week3 bigint, week4 bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with ev as (
    select user_id, date_trunc('week', created_at at time zone 'Europe/Sofia')::date as wk
    from public.events
    where user_id is not null and type in ('plan_created', 'cart_sent')
  ),
  firsts as (select user_id, min(wk) as cohort from ev group by user_id),
  act as (
    select distinct f.user_id, f.cohort, (e.wk - f.cohort) / 7 as k
    from firsts f
    join ev e on e.user_id = f.user_id
  )
  select cohort,
         count(*) filter (where k = 0),
         count(*) filter (where k = 1),
         count(*) filter (where k = 2),
         count(*) filter (where k = 3),
         count(*) filter (where k = 4)
  from act
  where cohort > date_trunc('week', now() at time zone 'Europe/Sofia')::date - 7 * greatest(n_weeks, 1)
  group by cohort
  order by cohort desc;
$$;

revoke all on function public.admin_users() from public, anon, authenticated;
revoke all on function public.admin_totals() from public, anon, authenticated;
revoke all on function public.admin_weekly(int) from public, anon, authenticated;
revoke all on function public.admin_retention(int) from public, anon, authenticated;
grant execute on function public.admin_users() to service_role;
grant execute on function public.admin_totals() to service_role;
grant execute on function public.admin_weekly(int) to service_role;
grant execute on function public.admin_retention(int) to service_role;
