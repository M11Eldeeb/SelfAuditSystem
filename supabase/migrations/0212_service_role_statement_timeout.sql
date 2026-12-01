-- The portal's server (service role) may run a statement for up to 2 minutes and wait up to 1 minute for a lock.
-- It inherited the API's 8 s limits: on this project's small disk a busy moment pushed a claims-upload chunk past 8 s,
-- the database cancelled it (throwing away the work already done) and every retry did the same work again - the
-- December 2026 claims upload failed three times that way. Signed-in users (authenticated) keep their 8 s limit.
alter role service_role set statement_timeout = '120s';
alter role service_role set lock_timeout = '60s';
notify pgrst, 'reload config';
