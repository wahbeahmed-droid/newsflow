"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  supabase,
  slugify,
  type Story,
  type Development,
  type FeedItem,
  type Genre,
} from "@/lib/supabase";
import { toLocalInput } from "@/lib/time";
import { capitalize } from "@/lib/genres";
import { developmentSearchFilter } from "@/lib/search";
import FeedColumn from "@/components/admin/FeedColumn";
import GenreSelect from "@/components/admin/GenreSelect";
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

// A small on/off switch that looks like the dark mode one.
function Switch({ on, onClick, label }: { on: boolean; onClick: () => void; label: string }) {
  return (
    <button type="button" className={styles.switch} role="switch" aria-checked={on} onClick={onClick}>
      <span className={`${styles.track} ${on ? styles.trackOn : ""}`}>
        <span className={styles.knob} />
      </span>
      {label}
    </button>
  );
}

function Panel({ session, theme, onToggleTheme }: { session: Session; theme: Theme; onToggleTheme: () => void }) {
  const [stories, setStories] = useState<Story[]>([]);
  const [genres, setGenres] = useState<Genre[]>([]);
  const [recent, setRecent] = useState<Development[]>([]);
  const [message, setMessage] = useState("");
  const [tick, setTick] = useState(0); // bump to reload everything
  const refresh = useCallback(() => setTick((t) => t + 1), []);

  // New story form
  const [newStoryTitle, setNewStoryTitle] = useState("");
  const [newStoryGenre, setNewStoryGenre] = useState("");

  // Editing an existing story (inline, in the Published column)
  const [editingStoryId, setEditingStoryId] = useState<string | null>(null);
  const [storyEditTitle, setStoryEditTitle] = useState("");
  const [storyEditGenre, setStoryEditGenre] = useState("");

  // Development form
  const [storyId, setStoryId] = useState("");
  const [title, setTitle] = useState("");
  const [summary, setSummary] = useState("");
  const [sourceName, setSourceName] = useState("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [occurredAt, setOccurredAt] = useState("");
  const [confidence, setConfidence] = useState<Development["confidence"]>("unverified");
  const [announce, setAnnounce] = useState(false); // banner + spoken readout when published

  // The feed item currently loaded into the Edit column (null if you typed everything by hand).
  const [feedItem, setFeedItem] = useState<FeedItem | null>(null);
  // Bumped after publishing so the Feed column reloads and the used item disappears.
  const [feedReload, setFeedReload] = useState(0);
  // The id of the published development you are editing (null when writing a new one).
  const [editingId, setEditingId] = useState<string | null>(null);

  // Search boxes in the Published column
  const [storyQuery, setStoryQuery] = useState("");
  const [devQuery, setDevQuery] = useState("");

  const formRef = useRef<HTMLFormElement>(null);

  // The name shown top right: a display name if you set one, otherwise your email.
  const meta = (session.user.user_metadata ?? {}) as Record<string, unknown>;
  const displayName = String(meta.full_name ?? meta.name ?? session.user.email ?? "Signed in");

  // Stories and genres: reload whenever `tick` changes.
  useEffect(() => {
    (async () => {
      const [s, g] = await Promise.all([
        supabase.from("stories").select("*").order("last_updated_at", { ascending: false }),
        supabase.from("genres").select("*").order("id"),
      ]);
      if (s.data) setStories(s.data as Story[]);
      if (g.data) setGenres(g.data as Genre[]);
    })();
  }, [tick]);

  // Pick the first genre for the new-story form once the list has loaded.
  useEffect(() => {
    if (!newStoryGenre && genres[0]) setNewStoryGenre(genres[0].name);
  }, [genres, newStoryGenre]);

  // Latest developments. With no search text: the 40 newest. With text: anything that matches
  // in the title, the source, or the story's name (this looks through everything, not just 40).
  useEffect(() => {
    const q = devQuery.trim();
    const wait = window.setTimeout(async () => {
      let query = supabase.from("developments").select("*").order("published_at", { ascending: false }).limit(40);
      if (q) {
        const ids = stories.filter((s) => s.title.toLowerCase().includes(q.toLowerCase())).map((s) => s.id);
        query = query.or(developmentSearchFilter(q, ids));
      }
      const { data } = await query;
      if (data) setRecent(data as Development[]);
    }, q ? 250 : 0);
    return () => window.clearTimeout(wait);
  }, [devQuery, stories, tick]);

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
    setConfidence("unverified");
    setAnnounce(false);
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
    setConfidence(d.confidence === "confirmed" ? "confirmed" : "unverified");
    setMessage("Editing a published development. Change what you need, then press Save changes.");
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  function clearForm() {
    setFeedItem(null);
    setEditingId(null);
    setTitle(""); setSummary(""); setSourceUrl(""); setSourceName("");
    setOccurredAt(""); setConfidence("unverified"); setAnnounce(false);
  }

  async function createStory(e: React.FormEvent) {
    e.preventDefault();
    const { data, error } = await supabase
      .from("stories")
      .insert({ title: newStoryTitle, slug: slugify(newStoryTitle), category: newStoryGenre || "general" })
      .select()
      .single();
    if (error) return setMessage("Error: " + error.message);
    setNewStoryTitle("");
    setStoryId(data.id);
    setMessage("Story created.");
    refresh();
  }

  function startStoryEdit(s: Story) {
    setEditingStoryId(s.id);
    setStoryEditTitle(s.title);
    setStoryEditGenre(s.category);
  }

  async function saveStory() {
    if (!editingStoryId || !storyEditTitle.trim()) return setMessage("A story needs a title.");
    const original = stories.find((s) => s.id === editingStoryId);
    const { error } = await supabase
      .from("stories")
      .update({ title: storyEditTitle.trim(), category: storyEditGenre })
      .eq("id", editingStoryId);
    if (error) return setMessage("Error: " + error.message);
    // Each development keeps a copy of its story's genre, so keep those in step.
    if (original && original.category !== storyEditGenre) {
      await supabase.from("developments").update({ category: storyEditGenre }).eq("story_id", editingStoryId);
    }
    setEditingStoryId(null);
    setMessage("Story updated.");
    refresh();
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
      confidence,
      occurred_at: occurredAt ? new Date(occurredAt).toISOString() : new Date().toISOString(),
    };

    if (editingId) {
      // Saving changes to something already published. (The banner only ever plays at first publish.)
      const { error } = await supabase.from("developments").update(fields).eq("id", editingId);
      if (error) return setMessage("Error: " + error.message);
      clearForm();
      setMessage("Changes saved.");
      refresh();
      return;
    }

    const { error } = await supabase.from("developments").insert({ ...fields, announce });
    if (error) return setMessage("Error: " + error.message);
    if (feedItem) {
      await supabase.from("feed_items").update({ status: "used" }).eq("id", feedItem.id);
      setFeedReload((n) => n + 1);
    }
    clearForm();
    setMessage(announce ? "Published with banner and readout." : "Published.");
    refresh();
  }

  async function setStatus(id: string, status: "active" | "closed") {
    await supabase
      .from("stories")
      .update({ status, closed_at: status === "closed" ? new Date().toISOString() : null })
      .eq("id", id);
    refresh();
  }

  async function removeDevelopment(id: string) {
    if (!confirm("Delete this development?")) return;
    await supabase.from("developments").delete().eq("id", id);
    if (editingId === id) clearForm();
    refresh();
  }

  const storyTitle = (id: string) => stories.find((s) => s.id === id)?.title ?? "";

  const sq = storyQuery.trim().toLowerCase();
  const shownStories = stories.filter(
    (s) => !sq || s.title.toLowerCase().includes(sq) || s.category.toLowerCase().includes(sq)
  );

  const linkBtn = (color: string): React.CSSProperties => ({
    border: 0, background: "none", color, cursor: "pointer", font: "inherit", marginLeft: 6, padding: 0,
  });

  return (
    <div style={{ padding: 24 }}>
      <div className={styles.header}>
        <h1 style={{ margin: 0 }}>Control panel</h1>
        <span className={styles.spacer} />
        <button style={btnLight} onClick={() => window.open("/", "_blank")}>
          Open public page ↗
        </button>
        <Switch on={theme === "dark"} onClick={onToggleTheme} label="Dark mode" />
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
            <GenreSelect genres={genres} value={newStoryGenre} onChange={setNewStoryGenre} onCreated={refresh} />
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
              <option value="confirmed">Confirmed (blue)</option>
              <option value="unverified">Unverified (grey)</option>
            </select>
            {!editingId && (
              <div style={{ margin: "4px 0 12px" }}>
                <Switch on={announce} onClick={() => setAnnounce((v) => !v)} label="Banner + voice readout when published" />
              </div>
            )}
            <button style={btn} type="submit">{editingId ? "Save changes" : "Publish"}</button>
          </form>
        </section>

        <section style={box}>
          <h2 style={{ marginTop: 0 }}>Published</h2>

          <strong>Stories</strong>
          <input style={{ ...input, marginTop: 6, marginBottom: 4 }} placeholder="Search stories…" value={storyQuery}
            onChange={(e) => setStoryQuery(e.target.value)} aria-label="Search stories" />
          <ul style={{ paddingLeft: 18, maxHeight: 300, overflowY: "auto" }}>
            {shownStories.length === 0 && <li style={{ color: "var(--muted)", listStyle: "none", marginLeft: -18 }}>No stories match.</li>}
            {shownStories.map((s) =>
              editingStoryId === s.id ? (
                <li key={s.id} style={{ marginBottom: 10, listStyle: "none", marginLeft: -18 }}>
                  <input style={{ ...input, marginBottom: 6 }} value={storyEditTitle} onChange={(e) => setStoryEditTitle(e.target.value)} aria-label="Story title" />
                  <GenreSelect genres={genres} value={storyEditGenre} onChange={setStoryEditGenre} onCreated={refresh} />
                  <button style={btn} onClick={saveStory}>Save</button>{" "}
                  <button style={btnSmall} onClick={() => setEditingStoryId(null)}>Cancel</button>
                </li>
              ) : (
                <li key={s.id} style={{ marginBottom: 6 }}>
                  {s.title}{" "}
                  <em style={{ color: "var(--muted)" }}>({capitalize(s.category)} · {s.status})</em>{" "}
                  <button style={btnSmall} onClick={() => startStoryEdit(s)}>Edit</button>{" "}
                  {s.status === "active"
                    ? <button style={btnSmall} onClick={() => setStatus(s.id, "closed")}>Close</button>
                    : <button style={btnSmall} onClick={() => setStatus(s.id, "active")}>Reopen</button>}
                </li>
              )
            )}
          </ul>

          <strong>Latest developments</strong>
          <input style={{ ...input, marginTop: 6, marginBottom: 4 }} placeholder="Search developments…" value={devQuery}
            onChange={(e) => setDevQuery(e.target.value)} aria-label="Search developments" />
          <ul style={{ paddingLeft: 18 }}>
            {recent.length === 0 && <li style={{ color: "var(--muted)", listStyle: "none", marginLeft: -18 }}>Nothing found.</li>}
            {recent.map((d) => (
              <li key={d.id} style={{ marginBottom: 8 }} className={editingId === d.id ? styles.editing : undefined}>
                <a href={d.source_url} target="_blank" rel="noreferrer">{d.title}</a>
                <div style={{ fontSize: 12, color: "var(--muted)" }}>
                  {storyTitle(d.story_id)} · {d.source_name} · {d.confidence === "confirmed" ? "confirmed" : "unverified"}
                  {d.announce ? " · announced" : ""}{" "}
                  <button style={linkBtn("var(--accent)")} onClick={() => startEdit(d)}>edit</button>
                  <button style={linkBtn("var(--danger)")} onClick={() => removeDevelopment(d.id)}>delete</button>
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
