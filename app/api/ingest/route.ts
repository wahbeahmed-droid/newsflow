import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";
import { parseFeed, isSafeFeedUrl, isFresh, FEED_MAX_AGE_MS } from "@/lib/rss";

// Always run fresh on the server; never cache this route.
export const dynamic = "force-dynamic";

const MAX_BYTES = 2_000_000; // refuse feeds larger than ~2 MB
const PER_FEED = 30; // newest items kept from each feed per refresh

type SourceResult = { name: string; added: number; error?: string };

export async function POST(req: Request) {
  // 1. Who is calling? The control panel sends the signed-in user's token.
  const token = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) {
    return NextResponse.json({ error: "Server is missing Supabase settings (.env.local)" }, { status: 500 });
  }

  // 2. Make a database client that acts *as that user*. Because of the
  //    row level security rules from step 1, it can only write if the token is valid.
  const supabase = createClient(
    url,
    key,
    {
      global: { headers: { Authorization: `Bearer ${token}` } },
      auth: { persistSession: false },
    }
  );
  const { data: userData, error: userError } = await supabase.auth.getUser(token);
  if (userError || !userData.user) {
    return NextResponse.json({ error: "Invalid or expired session" }, { status: 401 });
  }

  // 3. Which feeds should we read?
  const { data: sources, error: srcError } = await supabase
    .from("feed_sources")
    .select("id, name, url")
    .eq("enabled", true);
  if (srcError) return NextResponse.json({ error: srcError.message }, { status: 500 });

  // 4. Fetch every feed at the same time. One failing feed must not stop the others.
  const results: SourceResult[] = await Promise.all(
    (sources ?? []).map(async (src): Promise<SourceResult> => {
      try {
        if (!isSafeFeedUrl(src.url)) throw new Error("Address not allowed");

        const res = await fetch(src.url, {
          signal: AbortSignal.timeout(10_000),
          headers: {
            "User-Agent": "NewsFlow/0.1 (personal news aggregator)",
            Accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
          },
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const xml = await res.text();
        if (xml.length > MAX_BYTES) throw new Error("Feed too large");

        // Skip anything older than 24 hours so it is not added only to be deleted again.
        const nowIso = new Date().toISOString();
        const entries = parseFeed(xml)
          .filter((e) => isFresh(e.publishedAt))
          .sort((a, b) => (b.publishedAt ?? "").localeCompare(a.publishedAt ?? ""))
          .slice(0, PER_FEED);

        if (entries.length === 0) return { name: src.name, added: 0 };

        // 5. Save new items. `url` is unique, so items we already have are skipped
        //    (and keep their status, so dismissed items do not come back).
        const { data, error } = await supabase
          .from("feed_items")
          .upsert(
            entries.map((e) => ({
              source_id: src.id,
              title: e.title,
              url: e.url,
              raw_text: e.text || null,
              published_at: e.publishedAt ?? nowIso, // undated items count from the moment we first saw them
            })),
            { onConflict: "url", ignoreDuplicates: true }
          )
          .select("id");
        if (error) throw new Error(error.message);

        return { name: src.name, added: data?.length ?? 0 };
      } catch (e) {
        const msg = e instanceof Error ? e.message : "Unknown error";
        return { name: src.name, added: 0, error: msg === "The operation was aborted due to timeout" ? "Timed out" : msg };
      }
    })
  );

  // 6. Housekeeping: delete feed items older than 24 hours (published_at is the source's own
  //    time; items from before step 3.1 might have none, so fall back to fetched_at).
  const cutoff = new Date(Date.now() - FEED_MAX_AGE_MS).toISOString();
  const { data: removedRows } = await supabase
    .from("feed_items")
    .delete()
    .or(`published_at.lt.${cutoff},and(published_at.is.null,fetched_at.lt.${cutoff})`)
    .select("id");

  return NextResponse.json({ results, removed: removedRows?.length ?? 0 });
}
