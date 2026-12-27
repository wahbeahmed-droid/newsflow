"use client";

import { useCallback, useEffect, useRef, useState } from "react";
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
import { box, input, btn, btnLight, btnSmall } from "@/components/admin/styles";
import styles from "@/components/admin/admin.module.css";

const THEME_KEY = "newsflow:adminTheme";
type Theme = "light" | "dark";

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
    <form onSubmit={signIn} style={{ ...box, maxWidth: 320, margin: "0 auto", position: "relative", top: 80 }}>
      <h2 style={{ marginTop: 0 }}>Control panel</h2>
      <input style={input} type="email" placeholder="Email" value={email}
        onChange={(e) => setEmail(e.target.value)} required />
      <input style={input} type="password" placeholder="Password" value={password}
        onChange={(e) => setPassword(e.target.value)} required />
      {error && <p style={{ color: "var(--danger)", fontSize: 14 }}>{error}</p>}
      <button style={btn} type="submit">Sign in</button>
    </form>
  );
}

function Panel({ session, theme, onToggleTheme }: { session: Session; theme: Theme; onToggleTheme: () => void }) {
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
  // The id of the published development you are editing (null when writing a new one).
  const [editingId, setEditingId] = useState<string | null>(null);

  const formRef = useRef<HTMLFormElement>(null);

  // The name shown top right: a display name if you set one, otherwise your email.
  const meta = (session.user.user_metadata ?? {}) as Record<string, unknown>;
  const displayName = String(meta.full_name ?? meta.name ?? session.user.email ?? "Signed in");

  const load = useCallback(async () => {
    const [s, d] = await Promise.all([
      supabase.from("stories").select("*").order("last_updated_at", { ascending: false }),
      supabase.from("developments").select("*").order("published_at", { ascending: false }).limit(40),
    ]);
    if (s.data) setStories(s.data as Story[]);
    if (d.data) setRecent(d.data as Development[]);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function changeDisplayName() {
    const v = window.prompt("Display name (shown top right)", displayName);
    if (v === null) return;
    const { error } = await supabase.auth.updateUser({ data: { full_name: v.trim() || null } });
    setMessage(error ? "Error: " + error.message : "Name updated.");
  }

  // Copy a feed item into the Edit column's form.
  function pickFeedItem(item: FeedItem) {
    setEditingId(null);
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

  // Load an already published development back into the form so it can be changed.
  function startEdit(d: Development) {
    setFeedItem(null);
    setEditingId(d.id);
    setStoryId(d.story_id);
    setTitle(d.title);
    setSummary(d.summary ?? "");
    setSourceName(d.source_name);
    setSourceUrl(d.source_url);
    setOccurredAt(toLocalInput(d.occurred_at));
    setBreaking(d.is_breaking);
    setConfidence(d.confidence);
    setMessage("Editing a published development. Change what you need, then press Save changes.");
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function clearForm() {
    setFeedItem(null);
    setEditingId(null);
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

    const fields = {
      story_id: storyId,
      title,
      summary: summary || null,
      source_name: sourceName,
      source_url: sourceUrl,
      category: story?.category ?? "general",
      is_breaking: breaking,
      confidence,
      occurred_at: occurredAt ? new Date(occurredAt).toISOString() : new Date().toISOString(),
    };

    if (editingId) {
      // Saving changes to something already published.
      const { error } = await supabase.from("developments").update(fields).eq("id", editingId);
      if (error) return setMessage("Error: " + error.message);
      clearForm();
      setMessage("Changes saved.");
      load();
      return;
    }

    const { error } = await supabase.from("developments").insert(fields);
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
    if (editingId === id) clearForm();
    load();
  }

  const storyTitle = (id: string) => stories.find((s) => s.id === id)?.title ?? "";

  return (
    <div style={{ padding: 24 }}>
      <div className={styles.header}>
        <h1 style={{ margin: 0 }}>Control panel</h1>
        <span className={styles.spacer} />
        <button style={btnLight} onClick={() => window.open("/", "_blank")}>
          Open public page ↗
        </button>
        <button
          className={styles.switch}
          role="switch"
          aria-checked={theme === "dark"}
          onClick={onToggleTheme}
        >
          <span className={`${styles.track} ${theme === "dark" ? styles.trackOn : ""}`}>
            <span className={styles.knob} />
          </span>
          Dark mode
        </button>
        <button className={styles.nameBtn} onClick={changeDisplayName} title="Click to change your display name">
          👤 {displayName}
        </button>
        <button style={btnLight} onClick={() => supabase.auth.signOut()}>
          Sign out
        </button>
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

          <form onSubmit={publish} ref={formRef}>
            <strong>{editingId ? "Edit development" : "New development"}</strong>
            {(feedItem || editingId) && (
              <div style={{ fontSize: 12, background: "var(--info-bg)", border: "1px solid var(--info-border)", borderRadius: 6, padding: 8, margin: "6px 0" }}>
                {editingId ? "Editing a published development." : `From feed: ${feedItem?.feed_sources?.name ?? "source"}.`}{" "}
                <button type="button" onClick={clearForm} style={{ border: 0, background: "none", color: "var(--accent)", cursor: "pointer", padding: 0, font: "inherit" }}>
                  {editingId ? "Cancel" : "Clear"}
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
            <label style={{ fontSize: 13, color: "var(--muted)" }}>When it happened (blank = now)</label>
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
            <button style={btn} type="submit">{editingId ? "Save changes" : "Publish"}</button>
          </form>
        </section>

        <section style={box}>
          <h2 style={{ marginTop: 0 }}>Published</h2>
          <strong>Stories</strong>
          <ul style={{ paddingLeft: 18 }}>
            {stories.map((s) => (
              <li key={s.id} style={{ marginBottom: 6 }}>
                {s.title} <em style={{ color: "var(--muted)" }}>({s.status})</em>{" "}
                {s.status === "active"
                  ? <button style={btnSmall} onClick={() => setStatus(s.id, "closed")}>Close</button>
                  : <button style={btnSmall} onClick={() => setStatus(s.id, "active")}>Reopen</button>}
              </li>
            ))}
          </ul>
          <strong>Latest developments</strong>
          <ul style={{ paddingLeft: 18 }}>
            {recent.map((d) => (
              <li key={d.id} style={{ marginBottom: 8 }} className={editingId === d.id ? styles.editing : undefined}>
                {d.is_breaking && <b style={{ color: "var(--danger)" }}>BREAKING </b>}
                <a href={d.source_url} target="_blank" rel="noreferrer">{d.title}</a>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  {storyTitle(d.story_id)} · {d.source_name} · {d.confidence}{" "}
                  <button style={{ border: 0, background: "none", color: "var(--accent)", cursor: "pointer", font: "inherit" }}
                    onClick={() => startEdit(d)}>edit</button>
                  <button style={{ border: 0, background: "none", color: "var(--danger)", cursor: "pointer", font: "inherit", marginLeft: 6 }}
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
  const [theme, setTheme] = useState<Theme>("light");

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => {
      setSession(data.session);
      setReady(true);
    });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  // Start with the saved theme, or else your computer's own light/dark setting.
  useEffect(() => {
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark") setTheme(saved);
    else if (window.matchMedia("(prefers-color-scheme: dark)").matches) setTheme("dark");
  }, []);

  function toggleTheme() {
    setTheme((t) => {
      const next: Theme = t === "dark" ? "light" : "dark";
      localStorage.setItem(THEME_KEY, next);
      return next;
    });
  }

  return (
    <div className={styles.admin} data-theme={theme}>
      {ready && (session ? <Panel session={session} theme={theme} onToggleTheme={toggleTheme} /> : <Login />)}
    </div>
  );
}
