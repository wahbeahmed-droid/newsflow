# Step 3 guide: feeds into the control panel

Until now every development was typed by hand. In step 3 the **Feed** column fills itself with the latest headlines from RSS feeds you choose. You scan the list, click **→ Edit** on the interesting ones, and the Edit column is filled in for you.

## What you get

- A **Sources** list in the Feed column where you add, switch off, or remove feeds.
- A **Refresh** button, plus an automatic refresh every 5 minutes while the control panel is open.
- A list of new items with title, source, time, and a short snippet, plus a search box and a source filter.
- **→ Edit**: copies the item into the Edit column (title, summary, source name, link, and the time the source published it). Pick or create the story and publish as before.
- **Dismiss**: hides an item you do not want. It will not come back at the next refresh.
- Published items leave the Feed list automatically.

## What is RSS?

An RSS (or Atom) feed is a web address that returns a plain text file listing a site's latest articles: title, link, date, short description. News sites publish them so other programs can follow along. Our code downloads that file, picks out the pieces it needs, and saves them in the database.

## Do this first: update the database

Step 3 adds one column to `feed_items` (`published_at`, the time the source published the item).

1. In Supabase open **SQL Editor** and click **New query**.
2. Paste the contents of `supabase/migrations/002_feed_items_published_at.sql` and click **Run**.

A **migration** is a small SQL file that upgrades an existing database. It is safer than re-running the whole `schema.sql`, which would fail because the tables already exist. (New projects can still use `schema.sql`, which now includes the column.)

## Then install and run

    npm install
    npm run dev

`npm install` is needed this time because we added two packages: `fast-xml-parser` (reads feed files) and `tsx` (runs our tests).

## Try it

1. Open http://localhost:3000/admin and sign in.
2. In the Feed column click **Sources** and add a feed. Some common ones to try (I could not test these from my side, and sites sometimes move their feeds):
   - BBC World: `https://feeds.bbci.co.uk/news/world/rss.xml`
   - NPR News: `https://feeds.npr.org/1001/rss.xml`
   - Al Jazeera: `https://www.aljazeera.com/xml/rss/all.xml`
3. Adding a source triggers a refresh. After a few seconds items appear.
4. Click **→ Edit** on one. Look at the Edit column: the title, summary, source, link and time are filled in. Choose a story and click **Publish**.
5. The item disappears from the Feed, and the dot appears on the public chart at `/`.

If a source shows a problem message such as `HTTP 404`, the address is wrong or has moved. Search for "SITE NAME RSS feed" to find the current one.

## How it works

### The flow

    Feed sources (table) -> /api/ingest (server) -> feed_items (table) -> Feed column

### Why a server route?

Browsers refuse to let one website read another website's files, unless that site agrees (the rule is called **CORS**). Most news sites do not agree, so the control panel cannot download feeds itself. Instead it asks **our own server** (`app/api/ingest/route.ts`) to do it. Servers are not bound by that rule. This file is a Next.js **route handler**: a function that runs on the server when someone sends it a request.

### Who is allowed to call it?

Anyone on the internet could try to call `/api/ingest`, so it checks first. The control panel sends your login token with the request (`Authorization: Bearer ...`). The route:

1. Refuses if there is no token (401).
2. Creates a database connection that uses *your* token, so the row level security rules from step 1 apply. Only a signed-in user can write to `feed_items`.
3. Asks Supabase to confirm the token is real and not expired (`auth.getUser`).

This way we never needed the powerful `service_role` key. If we had, one mistake could expose the whole database.

### Safety when fetching web addresses

Our server is about to visit addresses from a list. If an attacker could put `http://localhost/...` or an internal address in that list, they might make our server reveal private services. This is called **SSRF**. `isSafeFeedUrl` in `lib/rss.ts` allows only `http(s)` addresses and blocks localhost and private network ranges. Only a signed-in user can add sources anyway, so this is a second layer of protection. The route also stops after 10 seconds and refuses files over 2 MB, so a broken feed cannot hang the server.

### Parsing: `lib/rss.ts`

Feeds come in three flavors: RSS 2.0, Atom, and the older RSS 1.0. They name things differently (`pubDate` vs `updated`, `<link>` text vs `<link href=...>`). `parseFeed` turns all three into the same simple shape: `{ title, url, text, publishedAt }`. It also strips HTML tags out of descriptions, decodes entities like `&amp;`, shortens long text, drops items without a usable web link, and rejects non-`http` links such as `javascript:` ones.

### No duplicates

`feed_items.url` is `unique` in the database. The route saves with `upsert(..., { ignoreDuplicates: true })`, which means "insert, but quietly skip rows whose url already exists". So refreshing a hundred times never creates copies, and an item you dismissed keeps its `dismissed` status.

### The three item statuses

`new` (shows in the Feed), `used` (you published it), `dismissed` (you hid it). The Feed only asks for `status = 'new'`.

### The admin page got split up

`app/admin/page.tsx` was getting long, so shared styles moved to `components/admin/styles.ts` and the Feed column became its own component, `components/admin/FeedColumn.tsx`. Splitting big files into small ones with one job each is one of the most useful habits in programming. The control panel and the Feed column talk through two **props**: `onPick` (the Feed tells the panel "load this item") and `reloadKey` (the panel tells the Feed "reload your list").

## Tests

The new file `tests/rss.test.ts` checks the parser with small sample feeds, so you can change the code later and quickly see whether anything broke. Run it with:

    npm test

You should see `# pass 7`. A **test** is just code that runs other code and checks the answer. When you fix a bug, adding a test for it stops the bug coming back.

## Troubleshooting

- **"Refresh failed: Not signed in" or "Invalid or expired session"**: sign out and in again.
- **"Server is missing Supabase settings"**: `.env.local` was not read. Restart `npm run dev`.
- **`column feed_items.published_at does not exist`**: you have not run the migration yet.
- **A source shows `HTTP 403`**: some sites refuse requests from servers. Try a different feed.
- **Items never appear but there is no error**: the feed may be empty, or all of its items lack links. Open the address in your browser to see what it contains.

## What the control panel cannot do yet

It only fetches feeds while you have `/admin` open (or when you press Refresh). Always-on fetching comes later, together with the 24/7 stream. Social media accounts also come later, since most need paid API access. Many accounts can be followed as RSS through a bridge service, and you could add those addresses as sources right now.

## Words you learned

RSS, Atom, parsing, CORS, route handler, authorization header, token, SSRF, upsert, unique constraint, migration, props, unit test.
