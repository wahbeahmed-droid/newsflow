# Step 1 guide: database and control panel

This guide assumes you have never built a web app before. Each part says what to do, then why.

## The big picture

A web app like this has three layers:

- **Database**: where information is stored permanently (our stories and developments). We use Supabase, which gives us a Postgres database in the cloud, plus login handling.
- **Backend logic**: rules about who can read and write. Supabase handles this for us using "row level security" rules inside the database.
- **Frontend**: the pages you see in the browser. We use Next.js, a framework built on React.

Step 1 builds the database and one frontend page, the control panel at `/admin`.

## Part A: Install the tools (one time)

1. **Node.js** (runs JavaScript outside a browser). Download the LTS version from nodejs.org and install it. Check it worked by opening a terminal and typing `node --version`. You should see a number like `v22.x.x`.
   - Terminal: on Windows search for "PowerShell", on Mac open the "Terminal" app.
2. **Git** (tracks changes to your code). Download from git-scm.com. Check with `git --version`.
3. **A code editor**. VS Code (code.visualstudio.com) is the standard free choice.

## Part B: Get the code

Once the code is on GitHub, in your terminal run:

    git clone https://github.com/YOUR-USERNAME/newsflow.git
    cd newsflow

`git clone` copies the repository to your computer. `cd newsflow` moves your terminal into that folder.

Then install the libraries the project depends on:

    npm install

npm reads `package.json`, which lists the libraries (Next.js, React, Supabase), and downloads them into a `node_modules` folder. That folder is large and is never committed to git (see `.gitignore`).

## Part C: Create the database

1. Go to supabase.com, sign up (free), and click **New project**. Pick any name and region, and save the database password somewhere.
2. Wait a minute or two for it to set up.
3. In the left sidebar open **SQL Editor** and click **New query**.
4. Open `supabase/schema.sql` from this project, copy everything, paste it into the editor, and click **Run**.

What that file does:

- `create table stories (...)` makes a spreadsheet-like table. Each row is one story, and each line inside the parentheses defines a column.
- `developments` is a second table. Its `story_id` column points to a row in `stories`. This link is called a **foreign key**, and it is how many developments belong to one story.
- `create index` makes lookups faster, like the index at the back of a book.
- The **trigger** (`touch_story`) is a small function the database runs automatically every time a development is added. It updates the story's "last updated" time and reopens the story if it was closed.
- **Row level security** (`enable row level security` plus `create policy`) decides who can do what. Our rules: anyone can read stories and developments, and only a logged-in user can change them. Without these rules, anyone who found your database address could edit it.

To see the result, click **Table Editor** in the sidebar. You should see your tables, empty for now.

## Part D: Create your admin login

1. In Supabase, open **Authentication**, then **Users**, then **Add user**. Enter your email and a password, and tick "Auto confirm user".
2. Open **Authentication**, then **Sign In / Providers** (the wording may differ slightly), and turn **off** "Allow new users to sign up". This stops strangers from creating accounts that could write to your database.

## Part E: Connect the app to the database

1. In Supabase, click the **Connect** button at the top of your project, or open **Project Settings**. Copy the **Project URL** and the **publishable key** (it starts with `sb_publishable_`). Older projects call this the **anon public key**. Either one works. If one gives "Invalid API key", try the other (the legacy tab under Settings, API Keys).
2. In the project folder, copy `.env.local.example` to a new file named `.env.local`.
3. Paste your values in:

        NEXT_PUBLIC_SUPABASE_URL=https://abcd1234.supabase.co
        NEXT_PUBLIC_SUPABASE_ANON_KEY=eyJhbGci...

Why is the anon key okay to expose? It is designed to be public. It identifies your project, and the security rules from Part C do the protecting. **Never** use or share the `service_role` key in the app. That one bypasses the rules.

`.env.local` is listed in `.gitignore`, so it will not be uploaded to GitHub. Keep it that way.

## Part F: Run it

    npm run dev

Open http://localhost:3000/admin in your browser. `localhost` means "this computer". The dev server reloads the page automatically when you edit code.

Sign in with the account from Part D. Then try this:

1. In the **Edit** column, create a story called "Test story".
2. Publish a development under it with any title, a source name, and a real link.
3. Look at the **Published** column. Your item is there.
4. In Supabase's **Table Editor**, open `developments`. Your row is in the database.
5. Click **Close** on the story, then publish another development to it. The story reopens by itself, thanks to the trigger.

## How the code is organized

| File | What it does |
| --- | --- |
| `supabase/schema.sql` | Defines the database. Run once in Supabase. |
| `lib/supabase.ts` | Creates the connection to Supabase and defines the data types. |
| `app/layout.tsx` | The outer shell every page sits inside. |
| `app/page.tsx` | The home page at `/`. A placeholder until step 2. |
| `app/admin/page.tsx` | The control panel at `/admin`. |

Inside `app/admin/page.tsx`:

- `useState` holds values that change on screen, such as what you typed in a box.
- `useEffect` runs code when the page first loads. We use it to fetch the stories.
- `supabase.from("stories").select("*")` asks the database for rows. `.insert(...)`, `.update(...)` and `.delete()` change them. These are the four basic database actions (read, create, update, delete).
- `Login` and `Panel` are **components**, reusable pieces of page. `AdminPage` shows one or the other depending on whether you are signed in.

## Saving your work with git

Git records snapshots of your project called **commits**. After you change something:

    git status                 # see what changed
    git add .                  # choose all changes for the next snapshot
    git commit -m "Describe what you changed"
    git push                   # upload to GitHub

If something breaks, you can always look at or return to an earlier commit.

## Troubleshooting

- **"Error: Invalid API key" or nothing loads**: recheck `.env.local`. Restart `npm run dev` after editing it, because environment files are only read at startup.
- **"new row violates row-level security policy"**: you are not signed in, or the policies from `schema.sql` did not run. Sign in again, or re-run the SQL.
- **`npm` or `node` not found**: close and reopen the terminal after installing Node.
- **Port 3000 in use**: stop the other program, or run `npm run dev -- -p 3001`.

## Words you learned

database, table, row, column, foreign key, index, trigger, row level security, API key, environment variable, component, state, git, commit.
