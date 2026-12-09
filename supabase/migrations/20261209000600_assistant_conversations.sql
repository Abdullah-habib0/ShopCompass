begin;

create schema shopcompass_assistant;
revoke all on schema shopcompass_assistant from public, anon, authenticated;
create role shopcompass_assistant_runtime nologin;
grant usage, create on schema shopcompass_assistant to shopcompass_assistant_runtime;

create table shopcompass_assistant.conversations (
  id uuid primary key,
  owner_kind text not null check (owner_kind in ('customer', 'guest')),
  owner_id uuid not null,
  created_at timestamptz not null default now()
);

create table shopcompass_assistant.usage_windows (
  scope_key text not null,
  bucket bigint not null,
  consumed bigint not null check (consumed > 0),
  primary key (scope_key, bucket)
);

grant select, insert, delete on shopcompass_assistant.conversations to shopcompass_assistant_runtime;
grant select, insert, update, delete on shopcompass_assistant.usage_windows to shopcompass_assistant_runtime;
commit;
