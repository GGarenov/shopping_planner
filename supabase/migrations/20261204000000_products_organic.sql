-- Organic products (agents/plan_update.md, Phase 3: shopping style "Quality / Organic").
--
-- The daily sync (scripts/sync.ts) and the seed set products.organic and products.data->organic: a product is organic
-- when eBag lists it in one of its Bio categories or its name says "Био"/"Bio" (lib/ebag/catalog.ts → isOrganic).
-- The planner reads the flag from `data`; the column is for queries.
-- Run this before deploying the code: the sync writes the column.

alter table public.products
  add column organic boolean not null default false;

-- Rows written before this migration: from the data, if a sync or seed already put the flag there.
update public.products
   set organic = true
 where (data ->> 'organic')::boolean is true;

create index products_organic_idx on public.products (ingredient_id) where organic and available;
