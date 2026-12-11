begin;

-- A conversation is busy while it holds an unexpired lease. The assistant takes the lease for one
-- request and releases it afterwards, so no database connection is held for the length of a turn.
-- An expired lease is free again, which also recovers conversations left busy by a crashed process.
alter table shopcompass_assistant.conversations
  add column lease_id uuid,
  add column lease_expires_at timestamptz;

grant update (lease_id, lease_expires_at) on shopcompass_assistant.conversations
  to shopcompass_assistant_runtime;

commit;
