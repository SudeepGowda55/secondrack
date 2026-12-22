-- Only the app's server reaches these tables, signed with its own IAM role (service_role).
-- Row level security is on with no policies, and anon and authenticated get no grants, so the public key opens nothing.

create table public.checks (
  id uuid primary key default gen_random_uuid(),
  key text not null unique,
  number text not null,
  says text not null,
  decision jsonb not null,
  created_at timestamptz not null default now()
);

create table public.shelves (
  code text primary key,
  created_at timestamptz not null default now()
);

create table public.shelf_items (
  id bigint generated always as identity primary key,
  shelf text not null references public.shelves (code) on delete cascade,
  item text not null check (length(item) <= 120),
  number text not null,
  verdict text not null check (verdict in ('match', 'unknown', 'unchecked')),
  field text,
  value text,
  passage text,
  put_by text check (length(put_by) <= 40),
  visitor text not null,
  created_at timestamptz not null default now(),
  gone_at timestamptz,
  gone_by text check (length(gone_by) <= 40),
  outcome text check (outcome in ('maker', 'binned', 'cleared'))
);
create index shelf_items_shelf_idx on public.shelf_items (shelf, created_at desc);
create index shelf_items_visitor_idx on public.shelf_items (visitor, created_at);

-- One row per model call. micros is millionths of a dollar: the worst case when reserved, the real cost once settled.
create table public.model_calls (
  id bigint generated always as identity primary key,
  visitor text not null,
  micros integer not null check (micros >= 0),
  settled boolean not null default false,
  created_at timestamptz not null default now()
);
create index model_calls_created_idx on public.model_calls (created_at);

alter table public.checks enable row level security;
alter table public.shelves enable row level security;
alter table public.shelf_items enable row level security;
alter table public.model_calls enable row level security;

grant select, insert, update on public.checks, public.shelves, public.shelf_items, public.model_calls to service_role;

-- Reserve before calling, so parallel requests can't slip past a cap. A call that dies keeps its worst-case cost.
create function public.reserve_call(p_visitor text, p_worst integer, p_day integer, p_person integer, p_life integer)
returns jsonb language plpgsql set search_path = '' as $$
declare
  new_id bigint;
begin
  perform pg_advisory_xact_lock(7301);
  if (select coalesce(sum(micros), 0) from public.model_calls) + p_worst > p_life then
    return jsonb_build_object('refused', 'life');
  end if;
  if (select count(*) from public.model_calls where created_at > now() - interval '1 day') >= p_day then
    return jsonb_build_object('refused', 'day');
  end if;
  if (select count(*) from public.model_calls where visitor = p_visitor and created_at > now() - interval '1 day') >= p_person then
    return jsonb_build_object('refused', 'person');
  end if;
  insert into public.model_calls (visitor, micros) values (p_visitor, p_worst) returning id into new_id;
  return jsonb_build_object('id', new_id);
end $$;
revoke execute on function public.reserve_call(text, integer, integer, integer, integer) from public;
grant execute on function public.reserve_call(text, integer, integer, integer, integer) to service_role;
