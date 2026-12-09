begin;

create table shopcompass_assistant.proposals (
  id uuid primary key,
  thread_id uuid not null references shopcompass_assistant.conversations (id) on delete cascade,
  customer_id uuid not null,
  idempotency_key uuid not null unique,
  kind text not null check (kind in ('order', 'parcel')),
  payload jsonb not null,
  expires_at timestamptz not null,
  state text not null default 'pending' check (state in ('pending', 'executing', 'finished')),
  result jsonb,
  check ((state = 'finished') = (result is not null))
);
create index assistant_proposals_thread_idx on shopcompass_assistant.proposals (thread_id);
grant select, insert, update on shopcompass_assistant.proposals to shopcompass_assistant_runtime;

commit;
