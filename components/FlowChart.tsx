"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { supabase, CATEGORIES, type Story, type Development } from "@/lib/supabase";
import { makeTicks, formatTick, formatFull, TIME } from "@/lib/time";

const ROW_H = 76;       // height of one story row in pixels
const LABEL_W = 220;    // width of the left column with story titles
const AXIS_H = 32;      // height of the time axis at the top
const PIN_KEY = "newsflow:pinned";
const VISIT_KEY = "newsflow:lastVisit";

// ---------- small helpers for reading/writing localStorage safely ----------
function readPins(): string[] {
  try {
    return JSON.parse(localStorage.getItem(PIN_KEY) ?? "[]");
  } catch {
    return [];
  }
}

export default function FlowChart() {
  // ----- data from the database -----
  const [stories, setStories] = useState<Story[]>([]);
  const [devs, setDevs] = useState<Development[]>([]);
  const [loaded, setLoaded] = useState(false);

  // ----- things saved in this browser only -----
  const [pinned, setPinned] = useState<string[]>([]);
  const [lastVisit, setLastVisit] = useState<number>(0);

  // ----- filters -----
  const [category, setCategory] = useState("all");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [showClosed, setShowClosed] = useState(false);

  // ----- the visible time window -----
  // `right` is the time at the right edge of the chart; `msPerPx` is the zoom level.
  const [width, setWidth] = useState(900);
  const [right, setRight] = useState(() => Date.now() + 2 * TIME.HOUR);
  const [msPerPx, setMsPerPx] = useState((12 * TIME.HOUR) / 900);

  const [selected, setSelected] = useState<Development | null>(null);

  const chartRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; right: number } | null>(null);

  // ---------- load data ----------
  const load = useCallback(async () => {
    const [s, d] = await Promise.all([
      supabase.from("stories").select("*"),
      supabase
        .from("developments")
        .select("*")
        .order("occurred_at", { ascending: true })
        .limit(2000),
    ]);
    if (s.data) setStories(s.data as Story[]);
    if (d.data) setDevs(d.data as Development[]);
    setLoaded(true);
  }, []);

  useEffect(() => {
    load();
    // Realtime: when you publish in the control panel, the chart refreshes by itself.
    const channel = supabase
      .channel("public-chart")
      .on("postgres_changes", { event: "*", schema: "public", table: "developments" }, load)
      .on("postgres_changes", { event: "*", schema: "public", table: "stories" }, load)
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load]);

  // ---------- read saved pins and last visit time (browser only) ----------
  useEffect(() => {
    setPinned(readPins());
    setLastVisit(Number(localStorage.getItem(VISIT_KEY) ?? 0));
    const saveVisit = () => localStorage.setItem(VISIT_KEY, String(Date.now()));
    window.addEventListener("pagehide", saveVisit);
    return () => window.removeEventListener("pagehide", saveVisit);
  }, []);

  function togglePin(id: string) {
    setPinned((prev) => {
      const next = prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id];
      localStorage.setItem(PIN_KEY, JSON.stringify(next));
      return next;
    });
  }

  // ---------- measure the chart width ----------
  useEffect(() => {
    const el = chartRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    setWidth(el.clientWidth);
    return () => ro.disconnect();
  }, []);

  // ---------- first load: frame the view around the data ----------
  const didFit = useRef(false);
  useEffect(() => {
    if (didFit.current || !loaded || devs.length === 0 || width < 200) return;
    didFit.current = true;
    const times = devs.map((d) => +new Date(d.occurred_at));
    const newest = Math.max(Date.now(), ...times);
    // Show at most the last 14 days, and at least 6 hours.
    const oldest = Math.max(Math.min(...times), newest - 14 * TIME.DAY);
    const span = Math.max(newest - oldest, 6 * TIME.HOUR);
    const next = (span * 1.1) / (width - 40);
    setMsPerPx(next);
    setRight(newest + 40 * next);
  }, [loaded, devs, width]);

  // ---------- zoom ----------
  const zoomAt = useCallback(
    (factor: number, anchorX: number) => {
      // Clamp so you can't zoom in to less than 5 seconds per pixel or out past a day per pixel.
      const next = Math.min(Math.max(msPerPx * factor, 5_000), TIME.DAY);
      // Keep the moment under the cursor fixed while zooming.
      const anchorTime = right - (width - anchorX) * msPerPx;
      setMsPerPx(next);
      setRight(anchorTime + (width - anchorX) * next);
    },
    [width, msPerPx, right]
  );

  // Ctrl/Cmd + wheel zooms. A plain wheel scrolls the page as usual.
  // Trackpad sideways scrolling pans. React's onWheel cannot call
  // preventDefault, so we attach a native listener instead.
  useEffect(() => {
    const el = chartRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const rect = el.getBoundingClientRect();
        zoomAt(e.deltaY > 0 ? 1.15 : 1 / 1.15, e.clientX - rect.left);
      } else if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        e.preventDefault();
        setRight((r) => r + e.deltaX * msPerPx);
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt, msPerPx]);

  // ---------- drag to pan ----------
  function onPointerDown(e: React.PointerEvent) {
    drag.current = { x: e.clientX, right };
    (e.currentTarget as Element).setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    if (!drag.current) return;
    setRight(drag.current.right - (e.clientX - drag.current.x) * msPerPx);
  }
  function onPointerUp() {
    drag.current = null;
  }

  function jumpToLatest() {
    setRight(Date.now() + 80 * msPerPx); // leave a little empty space on the right
  }

  // ---------- decide which rows to show ----------
  const devsByStory = useMemo(() => {
    const m = new Map<string, Development[]>();
    for (const d of devs) {
      const list = m.get(d.story_id) ?? [];
      list.push(d);
      m.set(d.story_id, list);
    }
    return m;
  }, [devs]);

  const rows = useMemo(() => {
    const visible = stories.filter((s) => {
      if (!showClosed && s.status === "closed") return false;
      if (category !== "all" && s.category !== category) return false;
      if (pinnedOnly && !pinned.includes(s.id)) return false;
      return true;
    });
    // Pinned stories first, then most recently updated.
    return visible.sort((a, b) => {
      const pa = pinned.includes(a.id) ? 1 : 0;
      const pb = pinned.includes(b.id) ? 1 : 0;
      if (pa !== pb) return pb - pa;
      return +new Date(b.last_updated_at) - +new Date(a.last_updated_at);
    });
  }, [stories, category, pinnedOnly, showClosed, pinned]);

  // ---------- turn times into pixel positions ----------
  const left = right - width * msPerPx;
  const xOf = (t: number) => (t - left) / msPerPx;
  const { ticks, step } = makeTicks(left, right, msPerPx);
  const bodyH = Math.max(rows.length * ROW_H, 120);

  const pill = (active: boolean): React.CSSProperties => ({
    padding: "5px 12px",
    borderRadius: 16,
    border: "1px solid " + (active ? "#1a1a1a" : "#ccc"),
    background: active ? "#1a1a1a" : "#fff",
    color: active ? "#fff" : "#1a1a1a",
    cursor: "pointer",
    font: "inherit",
    fontSize: 13,
  });

  return (
    <div style={{ padding: 20 }}>
      {/* ---------- toolbar ---------- */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginBottom: 12 }}>
        <h1 style={{ margin: "0 12px 0 0", fontSize: 22 }}>NewsFlow</h1>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          style={{ padding: 6, borderRadius: 6, border: "1px solid #ccc", font: "inherit", fontSize: 13 }}
        >
          <option value="all">All categories</option>
          {CATEGORIES.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
        <button style={pill(pinnedOnly)} onClick={() => setPinnedOnly((v) => !v)}>
          Pinned only
        </button>
        <button style={pill(showClosed)} onClick={() => setShowClosed((v) => !v)}>
          Show closed
        </button>
        <span style={{ flex: 1 }} />
        <button style={pill(false)} onClick={() => zoomAt(1.4, width / 2)} aria-label="Zoom out">
          −
        </button>
        <button style={pill(false)} onClick={() => zoomAt(1 / 1.4, width / 2)} aria-label="Zoom in">
          +
        </button>
        <button style={pill(false)} onClick={jumpToLatest}>
          Latest →
        </button>
      </div>

      <p style={{ margin: "0 0 10px", fontSize: 12, color: "#777" }}>
        Drag to move through time. Zoom with the buttons or Ctrl/Cmd + scroll. Click a dot for details.
      </p>

      {!loaded && <p>Loading…</p>}
      {loaded && rows.length === 0 && (
        <p style={{ color: "#666" }}>
          No stories to show. Add some in the <a href="/admin">control panel</a>, or change the filters.
        </p>
      )}

      {/* ---------- the chart ---------- */}
      {rows.length > 0 && (
        <div style={{ display: "flex", border: "1px solid #ddd", borderRadius: 8, background: "#fff", overflow: "hidden" }}>
          {/* left column: story titles and pin buttons */}
          <div style={{ width: LABEL_W, flexShrink: 0, borderRight: "1px solid #eee" }}>
            <div style={{ height: AXIS_H, borderBottom: "1px solid #eee" }} />
            {rows.map((s) => {
              const isPinned = pinned.includes(s.id);
              return (
                <div
                  key={s.id}
                  style={{
                    height: ROW_H,
                    boxSizing: "border-box",
                    padding: "10px 12px",
                    borderBottom: "1px solid #f0f0f0",
                    display: "flex",
                    gap: 8,
                    alignItems: "flex-start",
                    opacity: s.status === "closed" ? 0.55 : 1,
                  }}
                >
                  <button
                    onClick={() => togglePin(s.id)}
                    aria-label={isPinned ? "Unpin story" : "Pin story"}
                    title={isPinned ? "Unpin" : "Pin to top"}
                    style={{
                      border: 0,
                      background: "none",
                      cursor: "pointer",
                      fontSize: 18,
                      lineHeight: 1,
                      color: isPinned ? "#d97706" : "#bbb",
                      padding: 0,
                    }}
                  >
                    {isPinned ? "★" : "☆"}
                  </button>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: 14, fontWeight: 500, lineHeight: 1.25, overflow: "hidden", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>
                      {s.title}
                    </div>
                    <div style={{ fontSize: 11, color: "#888", marginTop: 3 }}>
                      {s.category}
                      {s.status === "closed" ? " · closed" : ""}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* right area: time axis and rows (drag here) */}
          <div
            ref={chartRef}
            style={{ flex: 1, minWidth: 0, touchAction: "pan-y", cursor: drag.current ? "grabbing" : "grab", userSelect: "none" }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <svg width={width} height={AXIS_H + bodyH} style={{ display: "block" }}>
              {/* vertical grid lines and axis labels */}
              {ticks.map((t) => (
                <g key={t}>
                  <line x1={xOf(t)} x2={xOf(t)} y1={AXIS_H - 6} y2={AXIS_H + bodyH} stroke="#eee" />
                  <text x={xOf(t) + 4} y={AXIS_H - 12} fontSize={11} fill="#888">
                    {formatTick(t, step)}
                  </text>
                </g>
              ))}
              <line x1={0} x2={width} y1={AXIS_H} y2={AXIS_H} stroke="#ddd" />

              {/* "now" marker */}
              <line x1={xOf(Date.now())} x2={xOf(Date.now())} y1={AXIS_H} y2={AXIS_H + bodyH} stroke="#e11d48" strokeDasharray="3 3" opacity={0.5} />

              {/* one row per story */}
              {rows.map((s, i) => {
                const y = AXIS_H + i * ROW_H;
                const cy = y + 28;
                const items = devsByStory.get(s.id) ?? [];
                const xs = items.map((d) => xOf(+new Date(d.occurred_at)));
                return (
                  <g key={s.id}>
                    <line x1={0} x2={width} y1={y + ROW_H} y2={y + ROW_H} stroke="#f3f3f3" />
                    {/* the line joining the dots (the "flow") */}
                    {items.length > 1 && (
                      <line
                        x1={Math.max(Math.min(...xs), -50)}
                        x2={Math.min(Math.max(...xs), width + 50)}
                        y1={cy}
                        y2={cy}
                        stroke={s.status === "closed" ? "#ccc" : "#9ca3af"}
                        strokeWidth={2}
                      />
                    )}
                    {items.map((d, k) => {
                      const x = xs[k];
                      if (x < -200 || x > width + 200) return null;
                      const isNew = lastVisit > 0 && +new Date(d.published_at) > lastVisit;
                      const next = xs[k + 1];
                      const showLabel = next === undefined || next - x > 150;
                      const fill = d.is_breaking ? "#e11d48" : d.confidence === "confirmed" ? "#1d4ed8" : "#fff";
                      const stroke = d.is_breaking ? "#e11d48" : "#1d4ed8";
                      const isSel = selected?.id === d.id;
                      return (
                        <g
                          key={d.id}
                          style={{ cursor: "pointer" }}
                          onPointerDown={(e) => e.stopPropagation()}
                          onClick={() => setSelected(d)}
                        >
                          {isNew && <circle cx={x} cy={cy} r={13} fill="none" stroke="#f59e0b" strokeWidth={2} />}
                          {isSel && <circle cx={x} cy={cy} r={11} fill="#dbeafe" />}
                          <circle
                            cx={x}
                            cy={cy}
                            r={7}
                            fill={fill}
                            stroke={stroke}
                            strokeWidth={2}
                            strokeDasharray={d.confidence === "unverified" ? "3 2" : undefined}
                          />
                          {showLabel && (
                            <text x={x} y={cy + 28} fontSize={11} fill="#444" textAnchor="middle">
                              {d.title.length > 26 ? d.title.slice(0, 25) + "…" : d.title}
                            </text>
                          )}
                        </g>
                      );
                    })}
                  </g>
                );
              })}
            </svg>
          </div>
        </div>
      )}

      {/* ---------- legend ---------- */}
      <p style={{ fontSize: 12, color: "#777", margin: "10px 0" }}>
        Red = breaking · Solid blue = confirmed · Hollow = developing · Dashed = unverified · Amber ring = new since your last visit
      </p>

      {/* ---------- detail card for the selected dot ---------- */}
      {selected && (
        <div style={{ background: "#fff", border: "1px solid #ddd", borderRadius: 8, padding: 16, maxWidth: 640 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 12 }}>
            <strong style={{ fontSize: 16 }}>
              {selected.is_breaking && <span style={{ color: "#e11d48" }}>BREAKING · </span>}
              {selected.title}
            </strong>
            <button onClick={() => setSelected(null)} style={{ border: 0, background: "none", cursor: "pointer", fontSize: 18 }} aria-label="Close">
              ×
            </button>
          </div>
          <div style={{ fontSize: 12, color: "#777", margin: "4px 0 10px" }}>
            {stories.find((s) => s.id === selected.story_id)?.title} · {formatFull(selected.occurred_at)} · {selected.confidence}
          </div>
          {selected.summary && <p style={{ margin: "0 0 10px" }}>{selected.summary}</p>}
          <a href={selected.source_url} target="_blank" rel="noreferrer">
            Read the full story at {selected.source_name} →
          </a>
        </div>
      )}
    </div>
  );
}
