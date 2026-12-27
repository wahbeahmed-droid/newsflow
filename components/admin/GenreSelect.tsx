"use client";

import { useEffect, useRef, useState } from "react";
import { supabase, type Genre } from "@/lib/supabase";
import { capitalize, genreColor, nextPaletteColor } from "@/lib/genres";
import { input, btn, btnSmall } from "./styles";

type Props = {
  genres: Genre[];
  value: string; // the chosen genre's name ("" = nothing chosen yet)
  onChange: (name: string) => void;
  /** Called after a new genre has been saved, so the parent can reload its list. */
  onCreated: () => void | Promise<void>;
};

// A drop-down with a search box. The first choice, "Add new genre", lets you type a new one.
export default function GenreSelect({ genres, value, onChange, onCreated }: Props) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [adding, setAdding] = useState(false);
  const [newName, setNewName] = useState("");
  const [newColor, setNewColor] = useState("#a3e635");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const root = useRef<HTMLDivElement>(null);

  function close() {
    setOpen(false);
    setAdding(false);
    setQuery("");
    setError("");
  }

  // Close when you click elsewhere or press Escape.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const q = query.trim().toLowerCase();
  const shown = genres.filter((g) => g.name.toLowerCase().includes(q));
  const current = genres.find((g) => g.name.toLowerCase() === value.toLowerCase());

  function choose(name: string) {
    onChange(name);
    close();
  }

  function startAdding() {
    setNewName(query.trim()); // carry over whatever was typed in the search box
    setNewColor(nextPaletteColor(genres.map((g) => g.color)));
    setError("");
    setAdding(true);
  }

  async function createGenre() {
    const name = newName.trim();
    if (!name) return setError("Type a name first.");
    const existing = genres.find((g) => g.name.toLowerCase() === name.toLowerCase());
    if (existing) return choose(existing.name); // already there, so just use it
    setSaving(true);
    const { error } = await supabase.from("genres").insert({ name, color: newColor });
    setSaving(false);
    if (error) return setError(error.message);
    await onCreated();
    choose(name);
  }

  const row: React.CSSProperties = {
    display: "flex",
    alignItems: "center",
    gap: 8,
    width: "100%",
    padding: "7px 10px",
    border: 0,
    background: "none",
    color: "var(--text)",
    font: "inherit",
    textAlign: "left",
    cursor: "pointer",
  };

  return (
    <div ref={root} style={{ position: "relative", marginBottom: 8 }}>
      <button
        type="button"
        onClick={() => (open ? close() : setOpen(true))}
        aria-haspopup="listbox"
        aria-expanded={open}
        style={{ ...input, marginBottom: 0, display: "flex", alignItems: "center", gap: 8, cursor: "pointer", textAlign: "left" }}
      >
        <span style={{ width: 10, height: 10, borderRadius: "50%", background: current?.color ?? "var(--border-strong)", flexShrink: 0 }} />
        <span style={{ flex: 1 }}>{value ? capitalize(value) : "Select genre…"}</span>
        <span style={{ color: "var(--muted)" }}>▾</span>
      </button>

      {open && (
        <div
          style={{
            position: "absolute",
            zIndex: 30,
            left: 0,
            right: 0,
            top: "100%",
            marginTop: 4,
            background: "var(--panel)",
            border: "1px solid var(--border-strong)",
            borderRadius: 8,
            boxShadow: "0 8px 24px rgba(0,0,0,0.25)",
            padding: 6,
          }}
        >
          {adding ? (
            <div style={{ padding: 6 }}>
              <strong style={{ fontSize: 13 }}>New genre</strong>
              <input
                autoFocus
                style={{ ...input, marginTop: 6 }}
                placeholder="Genre name (e.g. Health)"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    createGenre();
                  }
                }}
              />
              <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--muted)", marginBottom: 8 }}>
                Colour
                <input type="color" value={newColor} onChange={(e) => setNewColor(e.target.value)} style={{ width: 40, height: 26, padding: 0, border: 0, background: "none" }} />
              </label>
              {error && <p style={{ color: "var(--danger)", fontSize: 12, margin: "0 0 8px" }}>{error}</p>}
              <button type="button" style={btn} onClick={createGenre} disabled={saving}>
                {saving ? "Saving…" : "Add genre"}
              </button>{" "}
              <button type="button" style={btnSmall} onClick={() => setAdding(false)}>
                Back
              </button>
            </div>
          ) : (
            <>
              <input
                autoFocus
                style={{ ...input, marginBottom: 4 }}
                placeholder="Search genres…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    if (shown[0]) choose(shown[0].name);
                  }
                }}
              />
              <div role="listbox" style={{ maxHeight: 220, overflowY: "auto" }}>
                <button type="button" style={{ ...row, color: "var(--accent)", fontWeight: 600 }} onClick={startAdding}>
                  + Add new genre{query.trim() ? ` “${query.trim()}”` : ""}
                </button>
                {shown.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    role="option"
                    aria-selected={g.name.toLowerCase() === value.toLowerCase()}
                    style={{ ...row, background: g.name.toLowerCase() === value.toLowerCase() ? "var(--panel-2)" : "none" }}
                    onClick={() => choose(g.name)}
                  >
                    <span style={{ width: 10, height: 10, borderRadius: "50%", background: genreColor(g.name, genres), flexShrink: 0 }} />
                    {capitalize(g.name)}
                  </button>
                ))}
                {shown.length === 0 && <div style={{ padding: "7px 10px", color: "var(--muted)", fontSize: 13 }}>No genre matches.</div>}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
