"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase, type FeedItem, type FeedSource } from "@/lib/supabase";
import { timeAgo } from "@/lib/time";
import { box, input, btn, btnSmall } from "./styles";

const AUTO_REFRESH_MS = 5 * 60 * 1000; // re-check feeds every 5 minutes while this page is open

type Props = {
  /** Called when you click "→ Edit" on an item. */
  onPick: (item: FeedItem) => void;
  /** Change this number to make the list reload (the parent does so after publishing). */
  reloadKey: number;
};

export default function FeedColumn({ onPick, reloadKey }: Props) {
  const [items, setItems] = useState<FeedItem[]>([]);
  const [sources, setSources] = useState<FeedSource[]>([]);
  const [query, setQuery] = useState("");
  const [sourceFilter, setSourceFilter] = useState("all");
  const [showSources, setShowSources] = useState(false);
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [status, setStatus] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const loadItems = useCallback(async () => {
    const { data } = await supabase
      .from("feed_items")
      .select("*, feed_sources(name)")
      .eq("status", "new")
      .order("published_at", { ascending: false, nullsFirst: false })
      .limit(150);
    if (data) setItems(data as unknown as FeedItem[]);
  }, []);

  const loadSources = useCallback(async () => {
    const { data } = await supabase.from("feed_sources").select("*").order("name");
    if (data) setSources(data as FeedSource[]);
  }, []);

  // Ask the server to fetch all enabled feeds, then reload the list.
  const refresh = useCallback(
    async (quiet = false) => {
      setRefreshing(true);
      if (!quiet) setStatus("Checking feeds…");
      try {
        const { data } = await supabase.auth.getSession();
        const token = data.session?.access_token;
        const res = await fetch("/api/ingest", {
          method: "POST",
          headers: { Authorization: `Bearer ${token}` },
        });
        const body = await res.json();
        if (!res.ok) {
          setStatus("Refresh failed: " + (body.error ?? res.status));
        } else {
          const results = body.results as { name: string; added: number; error?: string }[];
          const added = results.reduce((n, r) => n + r.added, 0);
          const removed: number = body.removed ?? 0;
          const failed = results.filter((r) => r.error);
          if (results.length === 0) setStatus("No sources yet. Add one under Sources.");
          else
            setStatus(
              `${added} new item${added === 1 ? "" : "s"}.` +
                (removed ? ` ${removed} older than 24h removed.` : "") +
                (failed.length ? " Problems: " + failed.map((f) => `${f.name} (${f.error})`).join(", ") : "")
            );
        }
      } catch {
        setStatus("Refresh failed: could not reach the server.");
      }
      await loadItems();
      setRefreshing(false);
    },
    [loadItems]
  );

  // On first load: show what we have, then check the feeds. Then check again every 5 minutes.
  useEffect(() => {
    loadItems();
    loadSources();
    refresh(true);
    const timer = setInterval(() => refresh(true), AUTO_REFRESH_MS);
    return () => clearInterval(timer);
  }, [loadItems, loadSources, refresh]);

  useEffect(() => {
    if (reloadKey > 0) loadItems();
  }, [reloadKey, loadItems]);

  async function dismiss(id: string) {
    setItems((prev) => prev.filter((i) => i.id !== id)); // remove from screen right away
    await supabase.from("feed_items").update({ status: "dismissed" }).eq("id", id);
  }

  async function addSource(e: React.FormEvent) {
    e.preventDefault();
    const { error } = await supabase.from("feed_sources").insert({ name: newName.trim(), url: newUrl.trim() });
    if (error) {
      setStatus(error.message.includes("duplicate") ? "That feed is already added." : "Error: " + error.message);
      return;
    }
    setNewName("");
    setNewUrl("");
    await loadSources();
    refresh();
  }

  async function toggleSource(s: FeedSource) {
    await supabase.from("feed_sources").update({ enabled: !s.enabled }).eq("id", s.id);
    loadSources();
  }

  async function removeSource(s: FeedSource) {
    if (!confirm(`Remove "${s.name}"? Its feed items stay, but no new ones will arrive.`)) return;
    await supabase.from("feed_sources").delete().eq("id", s.id);
    loadSources();
    loadItems();
  }

  const q = query.trim().toLowerCase();
  const shown = items.filter((i) => {
    if (sourceFilter !== "all" && i.source_id !== sourceFilter) return false;
    if (!q) return true;
    return (i.title + " " + (i.raw_text ?? "")).toLowerCase().includes(q);
  });

  return (
    <section style={box}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <h2 style={{ margin: 0 }}>Feed</h2>
        <button style={btn} onClick={() => refresh()} disabled={refreshing}>
          {refreshing ? "Checking…" : "Refresh"}
        </button>
      </div>
      {status && <p style={{ fontSize: 13, color: "var(--muted)", margin: "8px 0 0" }}>{status}</p>}

      <div style={{ margin: "12px 0 4px" }}>
        <button
          style={{ border: 0, background: "none", cursor: "pointer", padding: 0, color: "var(--accent)", font: "inherit", fontSize: 13 }}
          onClick={() => setShowSources((v) => !v)}
        >
          {showSources ? "▾" : "▸"} Sources ({sources.length})
        </button>
      </div>

      {showSources && (
        <div style={{ border: "1px solid var(--border-soft)", borderRadius: 6, padding: 10, marginBottom: 10, background: "var(--panel-2)" }}>
          {sources.map((s) => (
            <div key={s.id} style={{ display: "flex", gap: 6, alignItems: "center", marginBottom: 6, fontSize: 13 }}>
              <input type="checkbox" checked={s.enabled} onChange={() => toggleSource(s)} title="Enabled" />
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", opacity: s.enabled ? 1 : 0.5 }} title={s.url}>
                {s.name}
              </span>
              <button style={btnSmall} onClick={() => removeSource(s)}>
                Remove
              </button>
            </div>
          ))}
          <form onSubmit={addSource} style={{ marginTop: 8 }}>
            <input style={input} placeholder="Name (e.g. BBC World)" value={newName} onChange={(e) => setNewName(e.target.value)} required />
            <input style={input} type="url" placeholder="Feed address (https://…/rss.xml)" value={newUrl} onChange={(e) => setNewUrl(e.target.value)} required />
            <button style={btnSmall} type="submit">
              Add source
            </button>
          </form>
        </div>
      )}

      <input style={{ ...input, marginTop: 8 }} placeholder="Search the feed…" value={query} onChange={(e) => setQuery(e.target.value)} />
      <select style={input} value={sourceFilter} onChange={(e) => setSourceFilter(e.target.value)}>
        <option value="all">All sources</option>
        {sources.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>

      <div style={{ maxHeight: "70vh", overflowY: "auto" }}>
        {shown.length === 0 && (
          <p style={{ color: "var(--muted)", fontSize: 14 }}>
            {sources.length === 0 ? "Add a source above to start receiving items." : "Nothing new. Try Refresh."}
          </p>
        )}
        {shown.map((i) => (
          <div key={i.id} style={{ borderTop: "1px solid var(--border-soft)", padding: "10px 0" }}>
            <a href={i.url} target="_blank" rel="noreferrer" style={{ fontWeight: 500, color: "var(--text)", textDecoration: "none" }}>
              {i.title}
            </a>
            <div style={{ fontSize: 12, color: "var(--muted)", margin: "2px 0 4px" }}>
              {i.feed_sources?.name ?? "Unknown source"} · {timeAgo(i.published_at ?? i.fetched_at)}
            </div>
            {i.raw_text && (
              <div style={{ fontSize: 13, color: "var(--muted)", marginBottom: 6 }}>
                {i.raw_text.length > 160 ? i.raw_text.slice(0, 159) + "…" : i.raw_text}
              </div>
            )}
            <button style={btn} onClick={() => onPick(i)}>
              → Edit
            </button>{" "}
            <button style={btnSmall} onClick={() => dismiss(i.id)}>
              Dismiss
            </button>
          </div>
        ))}
      </div>
    </section>
  );
}
