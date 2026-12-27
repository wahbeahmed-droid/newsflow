-- NewsFlow schema. Run this once in the Supabase SQL editor.

create extension if not exists "pgcrypto";

create type story_status as enum ('active', 'closed');
create type confidence_level as enum ('confirmed', 'developing', 'unverified');
create type feed_item_status as enum ('new', 'used', 'dismissed');

-- A story is one row (flow) on the chart.
create table stories (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  slug text not null unique,
  category text not null default 'general',
  status story_status not null default 'active',
  created_at timestamptz not null default now(),
  last_updated_at timestamptz not null default now(),
  closed_at timestamptz
);

-- A development is one node on a story's flow.
create table developments (
  id uuid primary key default gen_random_uuid(),
  story_id uuid not null references stories(id) on delete cascade,
  occurred_at timestamptz not null default now(),
  title text not null,
  summary text,
  source_name text not null,
  source_url text not null,
  category text not null default 'general',
  is_breaking boolean not null default false,
  confidence confidence_level not null default 'unverified',
  verification_note text,
  anchor_script text,
  anchor_audio_url text,
  announce boolean not null default false,
  published_at timestamptz not null default now()
);

create index developments_story_time_idx on developments (story_id, occurred_at);
create index developments_published_idx on developments (published_at desc);
create index stories_status_updated_idx on stories (status, last_updated_at desc);

-- Raw inbox from RSS and social sources (used from step 3 onward).
create table feed_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  kind text not null default 'rss',
  url text not null unique,
  enabled boolean not null default true
);

create table feed_items (
  id uuid primary key default gen_random_uuid(),
  source_id uuid references feed_sources(id) on delete set null,
  title text not null,
  url text not null unique,
  raw_text text,
  published_at timestamptz,
  fetched_at timestamptz not null default now(),
  status feed_item_status not null default 'new'
);

create index feed_items_status_pub_idx on feed_items (status, published_at desc);

-- Keep a story's last_updated_at fresh and reopen it automatically when a
-- new development is added.
create or replace function touch_story() returns trigger as $$
begin
  update stories
     set last_updated_at = now(),
         status = 'active',
         closed_at = null
   where id = new.story_id;
  return new;
end;
$$ language plpgsql;

create trigger developments_touch_story
after insert on developments
for each row execute function touch_story();

-- Row level security: the public can read, only signed-in users (you) can write.
alter table stories enable row level security;
alter table developments enable row level security;
alter table feed_sources enable row level security;
alter table feed_items enable row level security;

create policy "public read stories" on stories for select using (true);
create policy "public read developments" on developments for select using (true);

create policy "admin write stories" on stories for all
  to authenticated using (true) with check (true);
create policy "admin write developments" on developments for all
  to authenticated using (true) with check (true);
create policy "admin all feed_sources" on feed_sources for all
  to authenticated using (true) with check (true);
create policy "admin all feed_items" on feed_items for all
  to authenticated using (true) with check (true);

-- Realtime for the public chart and the stream renderer.
-- Genres (step 3.2): each story points at one by name, and each has a colour.
create table genres (
  id bigint generated always as identity primary key,
  name text not null,
  color text not null default '#cbd5e1',
  created_at timestamptz not null default now()
);
create unique index genres_name_lower_idx on genres (lower(name));
insert into genres (name, color) values
  ('general',  '#cbd5e1'), ('world', '#fbbf24'), ('politics', '#f472b6'), ('business', '#34d399'),
  ('tech', '#a78bfa'), ('science', '#2dd4bf'), ('sports', '#fb923c'), ('culture', '#e879f9');
alter table genres enable row level security;
create policy "public read genres" on genres for select using (true);
create policy "admin write genres" on genres for all to authenticated using (true) with check (true);

alter publication supabase_realtime add table stories, developments, genres;
