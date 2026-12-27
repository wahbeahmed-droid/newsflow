import { test } from "node:test";
import assert from "node:assert/strict";
import { parseFeed, cleanText, isSafeFeedUrl, isFresh } from "../lib/rss";

const RSS = `<?xml version="1.0"?>
<rss version="2.0"><channel><title>Demo</title>
  <item>
    <title>Storm hits coast</title>
    <link>https://example.com/storm</link>
    <description><![CDATA[<p>Winds reached <b>120 km/h</b> &amp; roads closed.</p>]]></description>
    <pubDate>Wed, 09 Dec 2026 14:30:00 GMT</pubDate>
  </item>
  <item>
    <title>No link here</title>
    <guid isPermaLink="false">abc123</guid>
  </item>
  <item>
    <title>Link only in guid</title>
    <guid isPermaLink="true">https://example.com/guid-story</guid>
  </item>
  <item>
    <title>Bad scheme</title>
    <link>javascript:alert(1)</link>
  </item>
</channel></rss>`;

const ATOM = `<?xml version="1.0"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <entry>
    <title type="html">Election results in</title>
    <link rel="self" href="https://example.com/self"/>
    <link rel="alternate" href="https://example.com/election"/>
    <updated>2026-12-09T10:00:00Z</updated>
    <summary>Counting finished overnight.</summary>
  </entry>
</feed>`;

const RDF = `<?xml version="1.0"?>
<rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#" xmlns="http://purl.org/rss/1.0/" xmlns:dc="http://purl.org/dc/elements/1.1/">
  <item><title>Old style feed</title><link>https://example.com/rdf</link><dc:date>2026-12-08T08:00:00Z</dc:date></item>
</rdf:RDF>`;

test("RSS 2.0: reads title, link, cleaned text and date", () => {
  const items = parseFeed(RSS);
  assert.equal(items[0].title, "Storm hits coast");
  assert.equal(items[0].url, "https://example.com/storm");
  assert.equal(items[0].text, "Winds reached 120 km/h & roads closed.");
  assert.equal(items[0].publishedAt, "2026-12-09T14:30:00.000Z");
});

test("RSS 2.0: falls back to a permalink guid and drops unusable items", () => {
  const titles = parseFeed(RSS).map((i) => i.title);
  assert.deepEqual(titles, ["Storm hits coast", "Link only in guid"]);
});

test("Atom: picks the alternate link and uses the updated date", () => {
  const [e] = parseFeed(ATOM);
  assert.equal(e.url, "https://example.com/election");
  assert.equal(e.publishedAt, "2026-12-09T10:00:00.000Z");
  assert.equal(e.text, "Counting finished overnight.");
});

test("RSS 1.0 (RDF) feeds work", () => {
  const [e] = parseFeed(RDF);
  assert.equal(e.title, "Old style feed");
  assert.equal(e.publishedAt, "2026-12-08T08:00:00.000Z");
});

test("non-feed text is rejected", () => {
  assert.throws(() => parseFeed("<html><body>hello</body></html>"), /Not an RSS or Atom feed/);
});

test("cleanText shortens long text", () => {
  const out = cleanText("word ".repeat(400), 50);
  assert.ok(out.length <= 50 && out.endsWith("…"));
});

test("isSafeFeedUrl blocks local and private addresses", () => {
  assert.equal(isSafeFeedUrl("https://feeds.example.com/rss.xml"), true);
  for (const bad of [
    "ftp://example.com/x",
    "http://localhost:3000/x",
    "http://127.0.0.1/x",
    "http://10.0.0.5/x",
    "http://192.168.1.1/x",
    "http://172.20.0.1/x",
    "http://169.254.169.254/latest",
    "not a url",
  ]) {
    assert.equal(isSafeFeedUrl(bad), false, bad);
  }
});

test("isFresh keeps items under 24 hours old and drops older ones", () => {
  const now = Date.parse("2026-12-10T12:00:00Z");
  const ago = (h: number) => new Date(now - h * 3600_000).toISOString();
  assert.equal(isFresh(ago(1), now), true);
  assert.equal(isFresh(ago(23.9), now), true);
  assert.equal(isFresh(ago(24.1), now), false);
  assert.equal(isFresh(ago(72), now), false);
  assert.equal(isFresh(ago(-2), now), true); // a slightly future date (clock differences) is fine
  assert.equal(isFresh(null, now), true); // no date: keep
});
