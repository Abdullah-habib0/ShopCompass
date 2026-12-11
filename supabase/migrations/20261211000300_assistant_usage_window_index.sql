begin;

-- Every chat request deletes usage windows older than two days by bucket. The primary key starts with
-- scope_key, so without this index each cleanup scanned the whole table.
create index usage_windows_bucket_idx on shopcompass_assistant.usage_windows (bucket);

commit;
