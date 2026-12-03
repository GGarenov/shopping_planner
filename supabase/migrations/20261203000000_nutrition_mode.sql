-- Nutrition mode + diet cleanup (agents/plan_update.md, Phase 2).
--
-- 1. profiles.nutrition_mode: balanced (default) / high_protein / mediterranean / vegetarian.
--    The Vegetarian mode replaces the old Diet choice: profiles with a vegetarian or vegan diet get that mode.
--    profiles.diet stays as the planner's ingredient filter and follows the mode (lib/profile/options.ts → dietForMode).
-- 2. "Pescatarian" is removed: those profiles get no diet + the exclusions pork, red meat and poultry, which gives the
--    same recipes. Recipe data keeps "pescatarian" in `diets` (derived, harmless).

alter table public.profiles
  add column nutrition_mode text not null default 'balanced'
    check (nutrition_mode in ('balanced', 'high_protein', 'mediterranean', 'vegetarian'));

update public.profiles
   set nutrition_mode = 'vegetarian'
 where diet in ('vegetarian', 'vegan');

update public.profiles
   set diet = null,
       exclude_tags = array(
         select distinct t from unnest(exclude_tags || array['pork', 'red_meat', 'poultry']) as t order by t
       )
 where diet = 'pescatarian';

alter table public.profiles drop constraint if exists profiles_diet_check;
alter table public.profiles
  add constraint profiles_diet_check check (diet in ('vegetarian', 'vegan', 'low_carb'));
