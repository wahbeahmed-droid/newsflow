"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { supabase, CATEGORIES, type Story, type Development } from "@/lib/supabase";
import { formatBlockTime, formatFull, TIME } from "@/lib/time";
import { unlockAudio, playChime, playAlert } from "@/lib/sounds";
import styles from "./FlowChart.module.css";

const PIN_KEY = "newsflow:pinned";
const MUTE_KEY = "newsflow:muted";
const BANNER_MS = 8000; // how long the red banner stays on screen

// One colour per genre. Red and blue are left out on purpose:
// on the blocks, red means "last hour" and blue means "confirmed".
const GENRE_COLORS: Record<string, string> = {
  general: "#cbd5e1",
  world: "#fbbf24",
  politics: "#f472b6",
  business: "#34d399",
  tech: "#a78bfa",
  science: "#2dd4bf",
  sports: "#fb923c",
  culture: "#e879f9",
};
const genreColor = (c: string) => GENRE_COLORS[c] ?? "#cbd5e1";
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

type Kind = "fresh" | "confirmed" | "grey";

// The block colour rule: red for the first hour, then blue if confirmed, grey if not.
function kindOf(d: Development, now: number): Kind {
  if (now - new Date(d.occurred_at).getTime() < TIME.HOUR) return "fresh";
  return d.confidence === "confirmed" ? "confirmed" : "grey";
}

type BannerData = { id: number; label: string; headline: string };
type PopupData = { dev: Development; left: number; top?: number; bottom?: number };
type Row = { story: Story; items: Development[]; latest: number };
type Group = { key: string; label: string; color: string; rows: Row[] };

// A horizontal strip of blocks. It is pushed against the right edge, and when
// it is too long to fit it scrolls, starting at the newest (right-hand) end.
function Track({ count, children }: { count: number; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (el) el.scrollLeft = el.scrollWidth;
  }, [count]);
  return (
    <div ref={ref} className={styles.track}>
      <div className={styles.trackInner}>{children}</div>
    </div>
  );
}

export default function FlowChart() {
  // ----- data from the database -----
  const [stories, setStories] = useState<Story[]>([]);
  const [devs, setDevs] = useState<Development[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  // ----- saved in this browser only -----
  const [pinned, setPinned] = useState<string[]>([]);
  const [muted, setMuted] = useState(false);
  const [audioReady, setAudioReady] = useState(false);

  // ----- filters -----
  const [category, setCategory] = useState("all");
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [showClosed, setShowClosed] = useState(false);

  // ----- popup, banner, test mode -----
  const [popup, setPopup] = useState<PopupData | null>(null);
  const [banner, setBanner] = useState<(BannerData & { leaving: boolean }) | null>(null);
  const [testMode, setTestMode] = useState(false);

  // Refs are values that can change without redrawing the page. The realtime
  // callback below is created once, so it reads current values from refs.
  const mutedRef = useRef(false);
  const loadedRef = useRef(false);
  const knownStories = useRef(new Set<string>()); // stories we have already seen
  const seenDevs = useRef(new Set<string>()); // developments we have already announced
  const queue = useRef<BannerData[]>([]);
  const bannerBusy = useRef(false);
  const bannerSeq = useRef(0);
  const timers = useRef<number[]>([]);

  useEffect(() => {
    mutedRef.current = muted;
  }, [muted]);

  // ---------- banner queue: shows one banner at a time ----------
  const showNextBanner = useCallback(() => {
    const next = queue.current.shift();
    if (!next) {
      bannerBusy.current = false;
      return;
    }
    bannerBusy.current = true;
    setBanner({ ...next, leaving: false });
    timers.current.push(
      window.setTimeout(() => setBanner((b) => (b ? { ...b, leaving: true } : b)), BANNER_MS)
    );
    timers.current.push(
      window.setTimeout(() => {
        setBanner(null);
        showNextBanner();
      }, BANNER_MS + 500)
    );
  }, []);

  const pushBanner = useCallback(
    (label: string, headline: string) => {
      if (queue.current.length >= 5) return; // don't build up a huge backlog
      queue.current.push({ id: ++bannerSeq.current, label, headline });
      if (!bannerBusy.current) showNextBanner();
    },
    [showNextBanner]
  );

  useEffect(() => {
    const t = timers.current;
    return () => t.forEach((id) => window.clearTimeout(id));
  }, []);

  // ---------- what happens when something new is published ----------
  const onNewDevelopment = useCallback(
    async (row: Development) => {
      if (!loadedRef.current || seenDevs.current.has(row.id)) return;
      seenDevs.current.add(row.id);

      const isNewStory = !knownStories.current.has(row.story_id);
      knownStories.current.add(row.story_id);

      if (!isNewStory) {
        if (!mutedRef.current) playChime(); // a development on an existing story
        return;
      }
      if (!mutedRef.current) playAlert(); // the first development of a brand new story
      const { data } = await supabase
        .from("stories")
        .select("title, category")
        .eq("id", row.story_id)
        .maybeSingle();
      pushBanner(
        "NEW STORY · " + (data?.category ?? row.category).toUpperCase(),
        (data?.title ?? "Breaking") + ": " + row.title
      );
    },
    [pushBanner]
  );

  // ---------- load data and listen for changes ----------
  const load = useCallback(async () => {
    const [s, d] = await Promise.all([
      supabase.from("stories").select("*"),
      // newest first so the limit trims the oldest, then we flip to oldest-first for display
      supabase.from("developments").select("*").order("occurred_at", { ascending: false }).limit(1500),
    ]);
    if (s.data) setStories(s.data as Story[]);
    if (d.data) {
      const list = (d.data as Development[])
        .slice()
        .sort((a, b) => +new Date(a.occurred_at) - +new Date(b.occurred_at));
      setDevs(list);
      for (const x of list) knownStories.current.add(x.story_id);
    }
    loadedRef.current = true;
    setLoaded(true);
  }, []);

  useEffect(() => {
    load();
    const channel = supabase
      .channel("public-chart")
      .on("postgres_changes", { event: "*", schema: "public", table: "developments" }, (payload) => {
        if (payload.eventType === "INSERT") onNewDevelopment(payload.new as Development);
        load();
      })
      .on("postgres_changes", { event: "*", schema: "public", table: "stories" }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [load, onNewDevelopment]);

  // ---------- things from this browser: pins, mute setting, test mode ----------
  useEffect(() => {
    try {
      setPinned(JSON.parse(localStorage.getItem(PIN_KEY) ?? "[]"));
    } catch {
      setPinned([]);
    }
    setMuted(localStorage.getItem(MUTE_KEY) === "1");
    setTestMode(new URLSearchParams(window.location.search).has("test"));

    // Browsers only allow sound after a click. The first click anywhere unlocks it.
    const unlock = () => unlockAudio().then(setAudioReady);
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  // Re-colour blocks as they age (red turns to blue/grey after an hour).
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(t);
  }, []);

  // Escape closes the popup.
  useEffect(() => {
    if (!popup) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setPopup(null);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [popup]);

  function togglePin(id: string) {
    setPinned((prev) => {
      const next = prev.includes(id) ? prev.filter((p) => p !== id) : [...prev, id];
      localStorage.setItem(PIN_KEY, JSON.stringify(next));
      return next;
    });
  }

  async function onSoundButton() {
    if (muted) {
      // Turn sound back on.
      setMuted(false);
      localStorage.setItem(MUTE_KEY, "0");
      mutedRef.current = false;
      setAudioReady(await unlockAudio());
      playChime();
    } else if (!audioReady) {
      // First time: this click is what the browser needs to allow sound.
      const ok = await unlockAudio();
      setAudioReady(ok);
      if (ok) playChime();
    } else {
      setMuted(true);
      localStorage.setItem(MUTE_KEY, "1");
      mutedRef.current = true;
    }
  }

  function openPopup(dev: Development, rect: DOMRect) {
    const W = 340;
    const left = Math.min(Math.max(8, rect.left + rect.width / 2 - W / 2), window.innerWidth - W - 8);
    // Open below the block, or above it if the block is in the lower half of the screen.
    if (rect.top > window.innerHeight / 2) {
      setPopup({ dev, left, bottom: window.innerHeight - rect.top + 8 });
    } else {
      setPopup({ dev, left, top: rect.bottom + 8 });
    }
  }

  // ---------- turn the raw data into groups of rows ----------
  const groups = useMemo<Group[]>(() => {
    const byStory = new Map<string, Development[]>();
    for (const d of devs) {
      const list = byStory.get(d.story_id);
      if (list) list.push(d);
      else byStory.set(d.story_id, [d]);
    }

    const rows: Row[] = stories
      .filter((s) => {
        if (!showClosed && s.status === "closed") return false;
        if (category !== "all" && s.category !== category) return false;
        if (pinnedOnly && !pinned.includes(s.id)) return false;
        return true;
      })
      .map((s) => {
        const items = byStory.get(s.id) ?? [];
        const latest = items.length ? +new Date(items[items.length - 1].occurred_at) : 0;
        return { story: s, items, latest };
      })
      .filter((r) => r.items.length > 0); // stories with nothing published yet stay hidden

    const newestFirst = (a: Row, b: Row) => b.latest - a.latest;
    const pinnedRows = rows.filter((r) => pinned.includes(r.story.id)).sort(newestFirst);
    const rest = rows.filter((r) => !pinned.includes(r.story.id));

    const known: string[] = CATEGORIES;
    const extra = Array.from(new Set(rest.map((r) => r.story.category))).filter((c) => !known.includes(c));
    const genreGroups: Group[] = [...CATEGORIES, ...extra]
      .map((c) => ({
        key: c,
        label: cap(c),
        color: genreColor(c),
        rows: rest.filter((r) => r.story.category === c).sort(newestFirst),
      }))
      .filter((g) => g.rows.length > 0);

    return pinnedRows.length
      ? [{ key: "pinned", label: "Pinned", color: "#fbbf24", rows: pinnedRows }, ...genreGroups]
      : genreGroups;
  }, [stories, devs, category, pinnedOnly, showClosed, pinned]);

  // ---------- ticker: every headline from the last hour ----------
  const storyTitle = useMemo(() => new Map(stories.map((s) => [s.id, s])), [stories]);
  const tickerItems = useMemo(
    () =>
      devs
        .filter((d) => now - new Date(d.occurred_at).getTime() < TIME.HOUR)
        .sort((a, b) => +new Date(b.occurred_at) - +new Date(a.occurred_at)),
    [devs, now]
  );
  // Changing the key restarts the scrolling only when the set of headlines changes.
  const tickerKey = tickerItems.map((d) => d.id).join(",");
  const tickerSeconds = Math.max(25, tickerItems.reduce((n, d) => n + d.title.length + 20, 0) * 0.16);

  const soundLabel = muted ? "🔇 Muted" : audioReady ? "🔊 Sound on" : "🔈 Enable sound";

  function renderTicker() {
    const group = (suffix: string) => (
      <div className={styles.tickerGroup} key={suffix} aria-hidden={suffix === "b"}>
        {tickerItems.length === 0 ? (
          <span className={styles.tickerItem}>No new headlines in the last hour.</span>
        ) : (
          tickerItems.map((d) => (
            <span className={styles.tickerItem} key={d.id + suffix}>
              <span className={styles.tickerGenre} style={{ color: genreColor(d.category) }}>
                {d.category.toUpperCase()}
              </span>
              {d.title}
              <span className={styles.tickerSource}>{d.source_name}</span>
              <span className={styles.tickerSep}> ◆</span>
            </span>
          ))
        )}
      </div>
    );
    return (
      <div className={styles.tickerTrack} style={{ ["--dur" as string]: tickerSeconds + "s" }} key={tickerKey}>
        {group("a")}
        {group("b")}
      </div>
    );
  }

  return (
    <div className={styles.page}>
      {/* animated navy glass background */}
      <div className={styles.bg} aria-hidden="true">
        <div className={`${styles.blob} ${styles.blob1}`} />
        <div className={`${styles.blob} ${styles.blob2}`} />
        <div className={`${styles.blob} ${styles.blob3}`} />
        <div className={`${styles.blob} ${styles.blob4}`} />
        <div className={styles.sheen} />
      </div>

      {/* top bar */}
      <header className={styles.topbar}>
        <h1 className={styles.brand}>NewsFlow</h1>
        <span className={styles.live}>
          <span className={styles.liveDot} /> LIVE
        </span>
        <select className={styles.select} value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Filter by genre">
          <option value="all">All genres</option>
          {CATEGORIES.map((c) => (
            <option key={c} value={c}>
              {cap(c)}
            </option>
          ))}
        </select>
        <button className={`${styles.chip} ${pinnedOnly ? styles.chipOn : ""}`} onClick={() => setPinnedOnly((v) => !v)}>
          Pinned only
        </button>
        <button className={`${styles.chip} ${showClosed ? styles.chipOn : ""}`} onClick={() => setShowClosed((v) => !v)}>
          Show closed
        </button>
        {testMode && (
          <>
            <button
              className={styles.chip}
              onClick={() => {
                if (!muted) playChime();
              }}
            >
              Test development
            </button>
            <button
              className={styles.chip}
              onClick={() => {
                if (!muted) playAlert();
                pushBanner("NEW STORY · TEST", "This is how a new story announcement looks");
              }}
            >
              Test new story
            </button>
          </>
        )}
        <span className={styles.spacer} />
        <button
          className={`${styles.chip} ${styles.soundBtn} ${!audioReady && !muted ? styles.soundPulse : ""}`}
          onClick={onSoundButton}
          aria-pressed={!muted && audioReady}
        >
          {soundLabel}
        </button>
      </header>

      <div className={styles.legend}>
        <span className={styles.legendItem}>
          <span className={styles.swatch} style={{ background: "#ef4444" }} /> Last hour
        </span>
        <span className={styles.legendItem}>
          <span className={styles.swatch} style={{ background: "#3b82f6" }} /> Confirmed
        </span>
        <span className={styles.legendItem}>
          <span className={styles.swatch} style={{ background: "#64748b", border: "1px dashed #cbd5e1" }} /> Not yet confirmed
        </span>
        <span className={styles.legendItem}>Newest is always on the right</span>
      </div>

      {!loaded && <p className={styles.empty}>Loading…</p>}
      {loaded && groups.length === 0 && (
        <p className={styles.empty}>
          No stories to show. Add some in the <a href="/admin">control panel</a>, or change the filters.
        </p>
      )}

      {/* genre groups */}
      {groups.map((g) => (
        <section key={g.key} className={`${styles.group} ${styles.glass}`} style={{ ["--genre" as string]: g.color }}>
          <div className={styles.groupHeader}>
            <span className={styles.groupDot} />
            {g.key === "pinned" ? "★ " : ""}
            {g.label}
            <span className={styles.groupCount}>
              {g.rows.length} {g.rows.length === 1 ? "story" : "stories"}
            </span>
          </div>

          {g.rows.map((r) => {
            const isPinned = pinned.includes(r.story.id);
            return (
              <div
                key={r.story.id}
                className={`${styles.storyRow} ${r.story.status === "closed" ? styles.closed : ""}`}
                style={{ ["--genre" as string]: genreColor(r.story.category) }}
              >
                <div className={styles.storyLabel}>
                  <button
                    className={`${styles.pin} ${isPinned ? styles.pinOn : ""}`}
                    onClick={() => togglePin(r.story.id)}
                    aria-label={isPinned ? "Unpin story" : "Pin story"}
                    title={isPinned ? "Unpin" : "Pin to top"}
                  >
                    {isPinned ? "★" : "☆"}
                  </button>
                  <div>
                    <div className={styles.storyTitle}>{r.story.title}</div>
                    <div className={styles.storyMeta}>
                      {cap(r.story.category)}
                      {r.story.status === "closed" ? " · closed" : ""}
                    </div>
                  </div>
                </div>

                <Track count={r.items.length}>
                  {r.items.map((d) => {
                    const kind = kindOf(d, now);
                    return (
                      <button
                        key={d.id}
                        className={`${styles.block} ${styles[kind]}`}
                        onClick={(e) => openPopup(d, e.currentTarget.getBoundingClientRect())}
                      >
                        <div className={styles.blockTop}>
                          <span>{formatBlockTime(d.occurred_at)}</span>
                          {d.is_breaking ? (
                            <span className={styles.tag}>BREAKING</span>
                          ) : d.confidence !== "confirmed" ? (
                            <span className={styles.tag}>{d.confidence === "unverified" ? "UNVERIFIED" : "DEVELOPING"}</span>
                          ) : null}
                        </div>
                        <div className={styles.blockTitle}>{d.title}</div>
                        <div className={styles.blockSource}>{d.source_name}</div>
                      </button>
                    );
                  })}
                </Track>
              </div>
            );
          })}
        </section>
      ))}

      {/* popup for a clicked block */}
      {popup && (
        <>
          <div className={styles.backdrop} onClick={() => setPopup(null)} />
          <div
            className={styles.popup}
            style={{ left: popup.left, top: popup.top, bottom: popup.bottom }}
            role="dialog"
            aria-label="Story details"
          >
            <div className={styles.popupHead}>
              <div className={styles.popupTitle}>{popup.dev.title}</div>
              <button className={styles.popupClose} onClick={() => setPopup(null)} aria-label="Close">
                ×
              </button>
            </div>
            <div className={styles.popupMeta}>
              {storyTitle.get(popup.dev.story_id)?.title} · {formatFull(popup.dev.occurred_at)} ·{" "}
              {popup.dev.confidence}
              {popup.dev.is_breaking ? " · breaking" : ""}
            </div>
            {popup.dev.summary && <p className={styles.popupBody}>{popup.dev.summary}</p>}
            <a className={styles.popupLink} href={popup.dev.source_url} target="_blank" rel="noreferrer">
              Read the full story at {popup.dev.source_name} →
            </a>
          </div>
        </>
      )}

      {/* red pulsating banner that rolls up from the bottom */}
      {banner && (
        <div className={`${styles.banner} ${banner.leaving ? styles.bannerLeaving : ""}`} role="alert">
          <span className={styles.bannerLabel}>{banner.label}</span>
          <span className={styles.bannerText}>{banner.headline}</span>
        </div>
      )}

      {/* ticker with every headline from the last hour */}
      <div className={styles.ticker}>
        <div className={styles.tickerLabel}>LAST HOUR</div>
        <div className={styles.tickerView}>{renderTicker()}</div>
      </div>
    </div>
  );
}
