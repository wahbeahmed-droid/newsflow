-- Step 3.2: editable genres, a per-development "announce" switch, and no more
-- "developing" / "breaking" labels. Safe to run more than once.

-- 1. Genres live in their own table, so you can add new ones and each keeps its colour.
create table if not exists genres (
  id bigint generated always as identity primary key,
  name text not null,
  color text not null default '#cbd5e1',
  created_at timestamptz not null default now()
);
create unique index if not exists genres_name_lower_idx on genres (lower(name));

insert into genres (name, color) values
  ('general',  '#cbd5e1'),
  ('world',    '#fbbf24'),
  ('politics', '#f472b6'),
  ('business', '#34d399'),
  ('tech',     '#a78bfa'),
  ('science',  '#2dd4bf'),
  ('sports',   '#fb923c'),
  ('culture',  '#e879f9')
on conflict do nothing;

-- Any genre already used by a story but missing from the list above.
insert into genres (name)
select distinct category from stories
where lower(category) not in (select lower(name) from genres)
on conflict do nothing;

alter table genres enable row level security;
drop policy if exists "public read genres" on genres;
drop policy if exists "admin write genres" on genres;
create policy "public read genres" on genres for select using (true);
create policy "admin write genres" on genres for all to authenticated using (true) with check (true);

do $$ begin
  alter publication supabase_realtime add table genres;
exception when duplicate_object then null;
end $$;

-- 2. Each development can choose whether it gets a banner and a spoken readout.
alter table developments add column if not exists announce boolean not null default false;

-- 3. Only "confirmed" and "unverified" remain. Existing "developing" rows become "unverified".
update developments set confidence = 'unverified' where confidence = 'developing';
alter table developments alter column confidence set default 'unverified';
-- (The old is_breaking column is no longer used. It is left in place so nothing breaks.)
