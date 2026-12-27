-- Step 3.1: automatically delete feed items older than 24 hours.
-- Run this once in the Supabase SQL editor.

-- 1. Clean up right now.
delete from public.feed_items
where coalesce(published_at, fetched_at) < now() - interval '24 hours';

-- 2. Repeat the cleanup every 30 minutes, even when nobody has the control panel open.
--    pg_cron is Supabase's built-in scheduler. (You can also switch it on under
--    Database -> Extensions if this line complains about permissions.)
create extension if not exists pg_cron with schema pg_catalog;

select cron.schedule(
  'delete-old-feed-items',
  '*/30 * * * *',
  $$ delete from public.feed_items where coalesce(published_at, fetched_at) < now() - interval '24 hours' $$
);

-- To check that the job exists:      select jobid, jobname, schedule from cron.job;
-- To see whether it has been running: select * from cron.job_run_details order by start_time desc limit 5;
-- To stop it:                         select cron.unschedule('delete-old-feed-items');
