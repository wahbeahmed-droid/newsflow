import { XMLParser } from "fast-xml-parser";

export type FeedEntry = {
  title: string;
  url: string;
  text: string;
  publishedAt: string | null; // ISO string, or null if the feed gave no usable date
};

type Obj = Record<string, unknown>;

const parser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: "@_",
  textNodeName: "#text",
});

// XML gives us one thing when a tag appears once and a list when it repeats. This always gives a list.
function asArray(v: unknown): unknown[] {
  if (v === undefined || v === null) return [];
  return Array.isArray(v) ? v : [v];
}

// Feed values can be a plain string, a number, or an object like { "#text": "...", "@_type": "html" }.
function text(v: unknown): string {
  if (v === undefined || v === null) return "";
  if (typeof v === "string" || typeof v === "number") return String(v).trim();
  if (typeof v === "object" && "#text" in (v as Obj)) return String((v as Obj)["#text"]).trim();
  return "";
}

/** Remove HTML tags, decode a few common entities, tidy whitespace, and shorten. */
export function cleanText(html: string, max = 600): string {
  const plain = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  return plain.length > max ? plain.slice(0, max - 1).trimEnd() + "…" : plain;
}

/** Feed items older than this are never kept (and are deleted if they are). */
export const FEED_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** True if an item is recent enough to keep. Items with no date are given the benefit of the doubt. */
export function isFresh(publishedAt: string | null, now: number = Date.now()): boolean {
  if (!publishedAt) return true;
  return now - new Date(publishedAt).getTime() < FEED_MAX_AGE_MS;
}

export function isHttpUrl(u: string): boolean {
  try {
    const p = new URL(u).protocol;
    return p === "http:" || p === "https:";
  } catch {
    return false;
  }
}

/**
 * Basic safety check for feed addresses the server is about to fetch.
 * Allows only http(s) and blocks obvious local/private addresses.
 * (It does not defend against every trick, but only you can add sources.)
 */
export function isSafeFeedUrl(u: string): boolean {
  if (!isHttpUrl(u)) return false;
  const host = new URL(u).hostname.toLowerCase();
  if (host === "localhost" || host.endsWith(".local") || host.endsWith(".internal")) return false;
  if (host === "::1" || host.startsWith("[")) return false;
  const m = host.match(/^(\d+)\.(\d+)\.(\d+)\.(\d+)$/);
  if (m) {
    const [a, b] = [Number(m[1]), Number(m[2])];
    if (a === 10 || a === 127 || a === 0) return false;
    if (a === 169 && b === 254) return false;
    if (a === 192 && b === 168) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
  }
  return true;
}

function toIso(v: unknown): string | null {
  const s = text(v);
  if (!s) return null;
  const d = new Date(s);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

// Atom feeds can have several <link> tags; we want the one pointing at the web page.
function atomLink(link: unknown): string {
  const links = asArray(link);
  for (const l of links) {
    if (typeof l === "string") return l.trim();
    const o = l as Obj;
    const rel = o["@_rel"];
    if (rel === undefined || rel === "alternate") return String(o["@_href"] ?? "").trim();
  }
  const first = links[0];
  return first && typeof first === "object" ? String((first as Obj)["@_href"] ?? "").trim() : "";
}

function fromRssItem(item: Obj): FeedEntry {
  let url = text(item.link);
  if (!url) {
    const guid = text(item.guid);
    if (isHttpUrl(guid)) url = guid;
  }
  const body = text(item.description) || text(item["content:encoded"]);
  return {
    title: cleanText(text(item.title), 300),
    url,
    text: cleanText(body),
    publishedAt: toIso(item.pubDate) ?? toIso(item["dc:date"]),
  };
}

function fromAtomEntry(entry: Obj): FeedEntry {
  return {
    title: cleanText(text(entry.title), 300),
    url: atomLink(entry.link),
    text: cleanText(text(entry.summary) || text(entry.content)),
    publishedAt: toIso(entry.published) ?? toIso(entry.updated),
  };
}

/** Parse the text of an RSS 2.0, RSS 1.0 (RDF) or Atom feed into a simple list. */
export function parseFeed(xml: string): FeedEntry[] {
  const doc = parser.parse(xml) as Obj;
  let entries: FeedEntry[];

  if (doc.rss) {
    const channel = (asArray((doc.rss as Obj).channel)[0] ?? {}) as Obj;
    entries = (asArray(channel.item) as Obj[]).map(fromRssItem);
  } else if (doc.feed) {
    entries = (asArray((doc.feed as Obj).entry) as Obj[]).map(fromAtomEntry);
  } else if (doc["rdf:RDF"]) {
    entries = (asArray((doc["rdf:RDF"] as Obj).item) as Obj[]).map(fromRssItem);
  } else {
    throw new Error("Not an RSS or Atom feed");
  }

  // Keep only entries with a title and a safe web link.
  return entries.filter((e) => e.title && isHttpUrl(e.url));
}
