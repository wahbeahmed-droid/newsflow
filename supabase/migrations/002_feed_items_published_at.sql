-- Step 3: remember when the source itself published each feed item.
-- Run this once in the Supabase SQL editor if you already ran schema.sql in step 1.
alter table feed_items add column if not exists published_at timestamptz;
create index if not exists feed_items_status_pub_idx on feed_items (status, published_at desc);
