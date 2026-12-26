"use client";

import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  supabase,
  slugify,
  CATEGORIES,
  type Story,
  type Development,
  type FeedItem,
} from "@/lib/supabase";
import { toLocalInput } from "@/lib/time";
import FeedColumn from "@/components/admin/FeedColumn";
import { box, input, btn, btnLight } from "@/components/admin/styles";

function Login() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");

  async function signIn(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.auth.signInWithPassword({ email, password });
    if (error) setError(error.message);
  }

  return (
    <form onSubmit={signIn} style={{ ...box, maxWidth: 320, margin: "80px auto" }}>
      <h2 style={{ marginTop: 0 }}>Control panel</h2>
      <input style={input} type="email" placeholder="Email" value={email}
        onChange={(e) => setEmail(e.target.value)} required />
      <input style={input} type="password" placeholder="Password" value={password}
        onChange={(e) => setPassword(e.target.value)} required />
      {error && <p style={{ color: "#b00020", fontSize: 14 }}>{error}</p>}
      <button style={btn} type="submit">Sign in</button>
    </form>
  );
}

function Panel() {
  const [stories, setStories] = useState<Story[]>([]);
  const [recent, setRecent] = useState<Development[]>([]);
  const [message, setMessage] = useState("");

  const [newStoryTitle, setNewStoryTitle] = useState("");
  const [newStoryCategory, setNewStoryCategory] = useState("general");

  const [storyId, setStoryId] = useState("");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const [breaking, setBreaking] = useState(false);
  const [confidence, setConfidence] = useState<Development["confidence"]>("developing");

  // The feed item currently loaded into the Edit column (null if you typed everything by hand).
  const [feedItem, setFeedItem] = useState<FeedItem | null>(null);
  // Bumped after publishing so the Feed column reloads and the used item disappears.
  const [feedReload, setFeedReload] = useState(0);

  const load = useCallback(async () => {
    const [s, d] = await Promise.all([
      supabase.from("stories").select("*").order("last_updated_at", { ascending: false }),
      supabase.from("developments").select("*").order("published_at", { ascending: false }).limit(20),
    ]);
    if (s.data) setStories(s.data as Story[]);
    if (d.data) setRecent(d.data as Development[]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Copy a feed item into the Edit column's form.
  function pickFeedItem(item: FeedItem) {
    setFeedItem(item);
    setTitle(item.title);
    setSummary((item.raw_text ?? "").slice(0, 280));
    setSourceName(item.feed_sources?.name ?? "");
    setSourceUrl(item.url);
    setOccurredAt(toLocalInput(item.published_at ?? item.fetched_at));
    setBreaking(false);
    setConfidence("developing");
    setMessage("Loaded from feed. Check it, choose a story, then publish.");
  }

  function clearForm() {
    setFeedItem(null);
    setTitle(""); setSummary(""); setSourceUrl(""); setSourceName("");
    setBreaking(false); setOccurredAt("");
  }

  async function createStory(e: React.FormEvent) {
    e.preventDefault();
    const { data, error } = await supabase
      .from("stories")
      .insert({ title: newStoryTitle, slug: slugify(newStoryTitle), category: newStoryCategory })
      .select()
      .single();
    if (error) return setMessage("Error: " + error.message);
    setNewStoryTitle("");
    setStoryId(data.id);
    setMessage("Story created.");
    load();
  }

  async function publish(e: React.FormEvent) {
    e.preventDefault();
    if (!storyId) return setMessage("Pick a story first.");
    const story = stories.find((s) => s.id === storyId);
    const { error } = await supabase.from("developments").insert({
      story_id: storyId,
      title,
      summary: summary || null,
      source_name: sourceName,
      source_url: sourceUrl,
      category: story?.category ?? "general",
      is_breaking: breaking,
      confidence,
      occurred_at: occurredAt ? new Date(occurredAt).toISOString() : new Date().toISOString(),
    });
    if (error) return setMessage("Error: " + error.message);
    if (feedItem) {
      await supabase.from("feed_items").update({ status: "used" }).eq("id", feedItem.id);
      setFeedReload((n) => n + 1);
    }
    clearForm();
    setMessage("Published.");
    load();
  }

  async function setStatus(id: string, status: "active" | "closed") {
    await supabase
      .from("stories")
      .update({ status, closed_at: status === "closed" ? new Date().toISOString() : null })
      .eq("id", id);
    load();
  }

  async function removeDevelopment(id: string) {
    if (!confirm("Delete this development?")) return;
    await supabase.from("developments").delete().eq("id", id);
    load();
  }

  const storyTitle = (id: string) => stories.find((s) => s.id === id)?.title ?? "";

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 16 }}>
        <h1 style={{ margin: 0 }}>Control panel</h1>
        <button style={btnLight} onClick={() => supabase.auth.signOut()}>Sign out</button>
      </div>
      {message && <p style={{ ...box, padding: 10 }}>{message}</p>}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 16, alignItems: "start" }}>
        <FeedColumn onPick={pickFeedItem} reloadKey={feedReload} />

        <section style={box}>
          <h2 style={{ marginTop: 0 }}>Edit</h2>

          <form onSubmit={createStory} style={{ marginBottom: 20 }}>
            <strong>New story</strong>
            <input style={{ ...input, marginTop: 6 }} placeholder="Story title" value={newStoryTitle}
              onChange={(e) => setNewStoryTitle(e.target.value)} required />
            <select style={input} value={newStoryCategory}
              onChange={(e) => setNewStoryCategory(e.target.value)}>
              {CATEGORIES.map((c) => <option key={c}>{c}</option>)}
            </select>
            <button style={btnLight} type="submit">Create story</button>
          </form>

          <form onSubmit={publish}>
            <strong>New development</strong>
            {feedItem && (
              <div style={{ fontSize: 12, background: "#eff6ff", border: "1px solid #bfdbfe", borderRadius: 6, padding: 8, margin: "6px 0" }}>
                From feed: {feedItem.feed_sources?.name ?? "source"}.{" "}
                <button type="button" onClick={clearForm} style={{ border: 0, background: "none", color: "#1d4ed8", cursor: "pointer", padding: 0, font: "inherit" }}>
                  Clear
                </button>
              </div>
            )}
            <select style={{ ...input, marginTop: 6 }} value={storyId}
              onChange={(e) => setStoryId(e.target.value)} required>
              <option value="">Select story…</option>
              {stories.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.title}{s.status === "closed" ? " (closed)" : ""}
                </option>
              ))}
            </select>
            <input style={input} placeholder="Title" value={title}
              onChange={(e) => setTitle(e.target.value)} required />
            <textarea style={{ ...input, minHeight: 70 }} placeholder="Summary (1–2 lines)"
              value={summary} onChange={(e) => setSummary(e.target.value)} />
            <input style={input} placeholder="Source name (e.g. Reuters)" value={sourceName}
              onChange={(e) => setSourceName(e.target.value)} required />
            <input style={input} type="url" placeholder="Link to full story" value={sourceUrl}
              onChange={(e) => setSourceUrl(e.target.value)} required />
            <label style={{ fontSize: 13, color: "#666" }}>When it happened (blank = now)</label>
            <input style={input} type="datetime-local" value={occurredAt}
              onChange={(e) => setOccurredAt(e.target.value)} />
            <select style={input} value={confidence}
              onChange={(e) => setConfidence(e.target.value as Development["confidence"])}>
              <option value="confirmed">Confirmed</option>
              <option value="developing">Developing</option>
              <option value="unverified">Unverified</option>
            </select>
            <label style={{ display: "block", marginBottom: 10 }}>
              <input type="checkbox" checked={breaking}
                onChange={(e) => setBreaking(e.target.checked)} /> Breaking
            </label>
            <button style={btn} type="submit">Publish</button>
          </form>
        </section>

        <section style={box}>
          <h2 style={{ marginTop: 0 }}>Published</h2>
          <strong>Stories</strong>
          <ul style={{ paddingLeft: 18 }}>
            {stories.map((s) => (
              <li key={s.id} style={{ marginBottom: 6 }}>
                {s.title} <em style={{ color: "#888" }}>({s.status})</em>{" "}
                {s.status === "active"
                  ? <button style={{ ...btnLight, padding: "2px 8px" }} onClick={() => setStatus(s.id, "closed")}>Close</button>
                  : <button style={{ ...btnLight, padding: "2px 8px" }} onClick={() => setStatus(s.id, "active")}>Reopen</button>}
              </li>
            ))}
          </ul>
          <strong>Latest developments</strong>
          <ul style={{ paddingLeft: 18 }}>
            {recent.map((d) => (
              <li key={d.id} style={{ marginBottom: 8 }}>
                {d.is_breaking && <b style={{ color: "#b00020" }}>BREAKING </b>}
                <a href={d.source_url} target="_blank" rel="noreferrer">{d.title}</a>
                <div style={{ fontSize: 12, color: "#777" }}>
                  {storyTitle(d.story_id)} · {d.source_name} · {d.confidence}{" "}
                  <button style={{ border: 0, background: "none", color: "#b00020", cursor: "pointer" }}
                    onClick={() => removeDevelopment(d.id)}>delete</button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  );
}

export default function AdminPage() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (!ready) return null;
  return session ? <Panel /> : <Login />;
}
