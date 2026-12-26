import { createClient } from "@supabase/supabase-js";

export const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL ?? "http://localhost:54321",
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "missing-key"
);

export type Story = {
  id: string;
  title: string;
  slug: string;
  category: string;
  status: "active" | "closed";
  created_at: string;
  last_updated_at: string;
  closed_at: string | null;
};

export type Development = {
  id: string;
  story_id: string;
  occurred_at: string;
  title: string;
  summary: string | null;
  source_name: string;
  source_url: string;
  category: string;
  is_breaking: boolean;
  confidence: "confirmed" | "developing" | "unverified";
  verification_note: string | null;
  published_at: string;
};

export type FeedSource = {
  id: string;
  name: string;
  kind: string;
  url: string;
  enabled: boolean;
};

export type FeedItem = {
  id: string;
  source_id: string | null;
  title: string;
  url: string;
  raw_text: string | null;
  published_at: string | null;
  fetched_at: string;
  status: "new" | "used" | "dismissed";
  feed_sources: { name: string } | null; // filled in when we ask for "*, feed_sources(name)"
};

export const CATEGORIES = [
  "general",
  "world",
  "politics",
  "business",
  "tech",
  "science",
  "sports",
  "culture",
];

export function slugify(s: string) {
  return (
    s
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/(^-|-$)/g, "")
      .slice(0, 60) +
    "-" +
    Math.random().toString(36).slice(2, 6)
  );
}
