-- FamiVoz: persistent Web Push subscriptions.
-- Applied to the hosted Supabase project as migration 20261129234425.

create table if not exists public.push_subscriptions (
  id bigint generated always as identity primary key,
  code text not null check (code ~ '^[A-Z0-9]{6}$'),
  endpoint text not null,
  subscription jsonb not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint push_subscriptions_code_endpoint_key unique (code, endpoint)
);

alter table public.push_subscriptions enable row level security;
revoke all on table public.push_subscriptions from public, anon, authenticated;
grant select, insert, update, delete on table public.push_subscriptions to service_role;
grant usage, select on sequence public.push_subscriptions_id_seq to service_role;

-- Event-trigger execution is owned by the database and does not need public RPC grants.
revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
