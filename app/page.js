"use client";
import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import {
  AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer,
  BarChart, Bar, Cell,
} from "recharts";

/* ═══ Constants ═══ */
const WALLET = "6tZT9AUcQn4iHMH79YZEXSy55kDLQ4VbA3PMtfLVNsFX";
const SOLSCAN = `https://solscan.io/account/${WALLET}`;
const POLL = 600000; // 10 minutes

/* ═══ Formatters ═══ */
const fmt = (n) => Math.round(n).toLocaleString("en-US");
const fmtM = (n) => {
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toFixed(2) + "M";
  if (a >= 1e3) return (n / 1e3).toFixed(1) + "K";
  return Math.round(n).toString();
};
const ago = (t) => {
  const s = Math.floor((Date.now() - t) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

/* ═══ Axis labels — format based on selected filter range, not data span.
   24h → "3 PM" / "11 AM"  (time only)
   7d  → "Feb 15, 3 PM"     (short date + time, dedup same date)
   30d → "Feb 15"           (date only, dedup consecutive same-day) */
const MONTHS = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"];

function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString("en-US", { hour: "numeric", hour12: true });
}
function fmtDate(ts) {
  const d = new Date(ts);
  return MONTHS[d.getMonth()] + " " + d.getDate();
}

const makeAxisLabels = (times, filter) => {
  if (!times || times.length === 0) return [];

  if (filter === "24h") {
    // Always show times, dedup consecutive same-hour
    const labels = [];
    let prev = "";
    for (const ts of times) {
      const lbl = fmtTime(ts);
      labels.push(lbl === prev ? "" : lbl);
      prev = lbl;
    }
    if (labels.length > 0) labels[labels.length - 1] = fmtTime(times[times.length - 1]);
    return labels;
  }

  if (filter === "7d") {
    // Show "Feb 15, 3 PM" — dedup consecutive same date+hour
    const labels = [];
    let prev = "";
    for (const ts of times) {
      const d = new Date(ts);
      const key = fmtDate(ts) + "|" + d.getHours();
      if (key === prev) {
        labels.push("");
      } else {
        // On first point of a new day, show full; otherwise just time
        const prevDate = prev ? prev.split("|")[0] : "";
        const thisDate = fmtDate(ts);
        labels.push(thisDate === prevDate ? fmtTime(ts) : thisDate);
        prev = key;
      }
    }
    if (labels.length > 0) labels[labels.length - 1] = fmtDate(times[times.length - 1]);
    return labels;
  }

  // 30d — "Feb 15" style, dedup consecutive same-day
  const labels = [];
  let prev = "";
  for (const ts of times) {
    const lbl = fmtDate(ts);
    labels.push(lbl === prev ? "" : lbl);
    prev = lbl;
  }
  if (labels.length > 0) labels[labels.length - 1] = fmtDate(times[times.length - 1]);
  return labels;
};

const fullFmt = (ts) => new Date(ts).toLocaleString("en-US", { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
const shortSig = (s) => s.slice(0, 6) + "\u2026" + s.slice(-4);
const fmtCountdown = (s) => {
  const m = Math.floor(s / 60);
  const sec = s % 60;
  return m > 0 ? `${m}:${sec.toString().padStart(2, "0")}` : `${s}s`;
};

const FILTERS = { "24h": 24 * 60 * 60 * 1000, "7d": 7 * 24 * 60 * 60 * 1000, "30d": 30 * 24 * 60 * 60 * 1000 };

/* ═══ Sound ═══ */
function playChime() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    [800, 1200, 1600].forEach((f, i) => {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f;
      g.gain.setValueAtTime(0.08, ctx.currentTime + i * 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + i * 0.12 + 0.3);
      o.connect(g).connect(ctx.destination);
      o.start(ctx.currentTime + i * 0.12);
      o.stop(ctx.currentTime + i * 0.12 + 0.3);
    });
    setTimeout(() => ctx.close(), 2000);
  } catch {}
}

/* ═══ Small UI components ═══ */
function Logo({ size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" fill="none">
      <defs>
        <linearGradient id="b" x1=".5" y1="1" x2=".5" y2="0">
          <stop offset="0%" stopColor="#00d4ff" />
          <stop offset="50%" stopColor="#2ee8a5" />
          <stop offset="100%" stopColor="#a8f06a" />
        </linearGradient>
      </defs>
      <rect x="5" y="72" width="18" height="23" rx="5" fill="url(#b)" opacity=".55" />
      <rect x="28" y="50" width="18" height="45" rx="5" fill="url(#b)" opacity=".7" />
      <rect x="51" y="28" width="18" height="67" rx="5" fill="url(#b)" opacity=".85" />
      <rect x="74" y="5" width="18" height="90" rx="5" fill="url(#b)" />
    </svg>
  );
}

function Dot({ on }) {
  return (
    <span style={{ position: "relative", display: "inline-flex", width: 7, height: 7, marginRight: 4 }}>
      <span style={{ width: 7, height: 7, borderRadius: "50%", background: on ? "#4ade80" : "#f59e0b" }} />
      {on && <span style={{ position: "absolute", inset: 0, borderRadius: "50%", background: "#4ade80", animation: "pulse-dot 1.5s infinite" }} />}
    </span>
  );
}

function RefreshIcon({ spinning }) {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"
      style={{ animation: spinning ? "spin .6s linear infinite" : "none", transition: "transform .15s" }}>
      <path d="M23 4v6h-6" /><path d="M1 20v-6h6" />
      <path d="M3.51 9a9 9 0 0114.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0020.49 15" />
    </svg>
  );
}

function Counter({ value }) {
  const ref = useRef(null);
  const prev = useRef(value);
  useEffect(() => {
    if (!ref.current) return;
    const from = prev.current ?? value;
    const to = value;
    prev.current = to;
    if (from === to) { ref.current.textContent = fmt(to); return; }
    const start = performance.now();
    const dur = 800;
    let raf;
    const tick = (now) => {
      const p = Math.min((now - start) / dur, 1);
      const ease = 1 - Math.pow(1 - p, 3);
      ref.current.textContent = fmt(from + (to - from) * ease);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    if (to > from) ref.current.style.animation = "count-glow .6s ease-out";
    const t = setTimeout(() => { if (ref.current) ref.current.style.animation = ""; }, 700);
    return () => { cancelAnimationFrame(raf); clearTimeout(t); };
  }, [value]);
  return <span ref={ref}>{fmt(value)}</span>;
}

function FilterPills({ value, onChange }) {
  return (
    <div style={{ display: "flex", gap: 3 }}>
      {Object.keys(FILTERS).map((f) => (
        <button key={f} onClick={() => onChange(f)}
          style={{
            fontSize: 8, fontWeight: 600, padding: "2px 8px", borderRadius: 5, cursor: "pointer",
            border: "1px solid " + (value === f ? "rgba(74,222,128,.3)" : "rgba(255,255,255,.06)"),
            background: value === f ? "rgba(74,222,128,.1)" : "transparent",
            color: value === f ? "#4ade80" : "#64748b",
            transition: "all .12s",
          }}>{f}</button>
      ))}
    </div>
  );
}

function ChartTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div style={{ background: "rgba(6,10,16,.92)", border: "1px solid rgba(74,222,128,.15)", borderRadius: 6, padding: "4px 8px", fontSize: 9, lineHeight: 1.4, backdropFilter: "blur(8px)" }}>
      <div style={{ color: "#94a3b8" }}>{fullFmt(d.time)}</div>
      <div style={{ color: "#4ade80", fontWeight: 700, fontFamily: "JetBrains Mono" }}>{fmt(d.balance)} JUP</div>
      {d.amount > 0 && <div style={{ color: "#475569" }}>+{fmtM(d.amount)}</div>}
    </div>
  );
}

function BarTip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div style={{ background: "rgba(6,10,16,.92)", border: "1px solid rgba(74,222,128,.15)", borderRadius: 6, padding: "4px 8px", fontSize: 9, lineHeight: 1.4, backdropFilter: "blur(8px)" }}>
      <div style={{ color: "#94a3b8" }}>{fullFmt(d.time)}</div>
      <div style={{ color: d.amount > 0 ? "#4ade80" : "#f87171", fontWeight: 700, fontFamily: "JetBrains Mono" }}>
        {d.amount > 0 ? "+" : ""}{fmtM(d.amount)} JUP
      </div>
    </div>
  );
}

function ToastStack({ toasts, onDismiss }) {
  return (
    <div style={{ position: "fixed", top: 12, right: 12, zIndex: 999, display: "flex", flexDirection: "column", gap: 6, maxWidth: 280 }}>
      {toasts.map((t) => (
        <div key={t.id} onClick={() => onDismiss(t.id)}
          style={{
            padding: "8px 14px", borderRadius: 10, cursor: "pointer",
            background: "linear-gradient(135deg, rgba(74,222,128,.12), rgba(0,212,255,.06))",
            border: "1px solid rgba(74,222,128,.2)",
            animation: t.removing ? "toast-slide-out .3s ease-in forwards" : "toast-slide-in .3s ease-out, ring-pulse 1s ease-out",
            backdropFilter: "blur(12px)",
          }}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <span style={{ fontSize: 12 }}>&#x1F331;</span>
            <span style={{ fontSize: 10, fontWeight: 600, color: "#4ade80" }}>New Deposit!</span>
          </div>
          <div style={{ fontSize: 13, fontWeight: 700, fontFamily: "JetBrains Mono", color: "#e2e8f0", marginTop: 2 }}>
            +{fmtM(t.amount)} JUP
          </div>
        </div>
      ))}
    </div>
  );
}

/* ═══════════════════════════════════════════════════════════════════ */
export default function Home() {
  const [balance, setBalance] = useState(null);
  const [transfers, setTransfers] = useState([]);
  const [live, setLive] = useState(false);
  const [txReady, setTxReady] = useState(false);
  const [err, setErr] = useState(null);
  const [tick, setTick] = useState(POLL / 1000);
  const [lastUpdate, setLastUpdate] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [toasts, setToasts] = useState([]);
  const [chartFilter, setChartFilter] = useState("30d");
  const [barFilter, setBarFilter] = useState("24h");
  const [historyData, setHistoryData] = useState({}); // keyed by range: { "7d": {...}, "30d": {...} }
  const retries = useRef(0);
  const knownSigs = useRef(new Set());
  const firstLoad = useRef(true);
  const toastId = useRef(0);

  /* Add toast */
  const addToast = useCallback((amount) => {
    const id = ++toastId.current;
    setToasts((prev) => [...prev, { id, amount, removing: false }]);
    // Auto-dismiss after 6s
    setTimeout(() => {
      setToasts((prev) => prev.map((t) => t.id === id ? { ...t, removing: true } : t));
      setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 350);
    }, 6000);
  }, []);

  const dismissToast = useCallback((id) => {
    setToasts((prev) => prev.map((t) => t.id === id ? { ...t, removing: true } : t));
    setTimeout(() => setToasts((prev) => prev.filter((t) => t.id !== id)), 350);
  }, []);

  /* Fetch */
  const loadBal = useCallback(async () => {
    try {
      const r = await fetch(`/api/balance?_=${Date.now()}`);
      const j = await r.json();
      if (!r.ok || j.error) throw new Error(j.error || `HTTP ${r.status}`);
      setBalance((prev) => {
        if (prev !== null && j.balance > prev && !firstLoad.current) {
          const diff = j.balance - prev;
          playChime();
          addToast(diff);
        }
        return j.balance;
      });
      setLive(true);
      setErr(null);
      setLastUpdate(Date.now());
      retries.current = 0;
      firstLoad.current = false;
    } catch (e) {
      setErr(e.message);
      setLive(false);
      retries.current++;
      setTimeout(loadBal, Math.min(10000 * Math.pow(2, retries.current - 1), 120000));
    }
  }, [addToast]);

  const loadTx = useCallback(async () => {
    try {
      const r = await fetch(`/api/transfers?_=${Date.now()}`);
      const j = await r.json();
      if (j.transfers?.length) {
        knownSigs.current = new Set(j.transfers.map((t) => t.signature));
        setTransfers(j.transfers);
      }
    } catch (_) {}
    setTxReady(true);
  }, []);

  /* Manual refresh — bypasses server cache */
  const manualRefresh = useCallback(async () => {
    setRefreshing(true);
    setTick(POLL / 1000);
    await Promise.all([
      fetch(`/api/balance?_=${Date.now()}&force=1`).then(r => r.json()).then(j => {
        if (j.balance != null) {
          setBalance(prev => {
            if (prev !== null && j.balance > prev) { playChime(); addToast(j.balance - prev); }
            return j.balance;
          });
          setLive(true); setErr(null); setLastUpdate(Date.now());
        }
      }).catch(() => {}),
      fetch(`/api/transfers?_=${Date.now()}&force=1`).then(r => r.json()).then(j => {
        if (j.transfers?.length) {
          knownSigs.current = new Set(j.transfers.map(t => t.signature));
          setTransfers(j.transfers);
        }
      }).catch(() => {}),
    ]);
    setRefreshing(false);
  }, [addToast]);

  const historyFetched = useRef(new Set());

  /* Load historical data from KV for 7d/30d */
  const loadHistory = useCallback(async (range) => {
    if (historyFetched.current.has(range)) return; // already fetched
    historyFetched.current.add(range);
    try {
      const r = await fetch(`/api/history?range=${range}&_=${Date.now()}`);
      const j = await r.json();
      if (j.transfers?.length || j.balances?.length) {
        setHistoryData((prev) => ({ ...prev, [range]: j }));
      }
    } catch (_) {}
  }, []);

  /* Fetch history when filter changes to 7d or 30d */
  useEffect(() => {
    if (chartFilter !== "24h") loadHistory(chartFilter);
  }, [chartFilter, loadHistory]);
  useEffect(() => {
    if (barFilter !== "24h") loadHistory(barFilter);
  }, [barFilter, loadHistory]);

  useEffect(() => {
    loadBal();
    loadTx();
    const iv = setInterval(() => {
      loadBal();
      loadTx();
      setTick(POLL / 1000);
    }, POLL);
    return () => clearInterval(iv);
  }, [loadBal, loadTx]);

  useEffect(() => {
    const iv = setInterval(() => setTick((t) => Math.max(0, t - 1)), 1000);
    return () => clearInterval(iv);
  }, []);

  /* Derived */
  const deps = transfers.filter((t) => t.type === "IN");
  const totalIn = deps.reduce((s, t) => s + t.amount, 0);
  const last = transfers.length ? transfers[transfers.length - 1] : null;

  /* Get the best available transfer data for a given filter range.
     For 24h: use live RPC transfers. For 7d/30d: merge KV history + RPC. */
  const getTransfersForRange = useCallback((range) => {
    const cutoff = Date.now() - FILTERS[range];
    const rpcFiltered = transfers.filter((t) => t.time >= cutoff);

    if (range === "24h") return rpcFiltered;

    // Merge KV history with RPC data (dedup by signature)
    const hist = historyData[range];
    if (!hist?.transfers?.length) return rpcFiltered;

    const sigSet = new Set(rpcFiltered.map((t) => t.signature));
    const merged = [...rpcFiltered];
    for (const tx of hist.transfers) {
      if (tx.signature && !sigSet.has(tx.signature)) {
        merged.push(tx);
        sigSet.add(tx.signature);
      }
    }
    return merged.filter((t) => t.time >= cutoff).sort((a, b) => a.time - b.time);
  }, [transfers, historyData]);

  /* Chart: balance growth — reconstructed from current balance minus cumulative */
  const chartTransfers = useMemo(() => getTransfersForRange(chartFilter), [getTransfersForRange, chartFilter]);
  const chartData = useMemo(() => {
    if (balance == null || chartTransfers.length === 0) return [];
    const sorted = [...chartTransfers].sort((a, b) => a.time - b.time);
    const totalChange = sorted.reduce((s, t) => s + t.amount, 0);
    const startBal = balance - totalChange;

    // Build data points from actual transfers
    let running = startBal;
    const points = sorted.map((t) => {
      running += t.amount;
      return { time: t.time, balance: running, amount: t.amount };
    });

    // Add boundary points so area chart spans the full filter range
    const rangeStart = Date.now() - FILTERS[chartFilter];
    const rangeEnd = Date.now();
    if (points.length > 0 && points[0].time > rangeStart + 60000) {
      points.unshift({ time: rangeStart, balance: startBal, amount: 0 });
    }
    if (points.length > 0 && points[points.length - 1].time < rangeEnd - 60000) {
      points.push({ time: rangeEnd, balance: balance, amount: 0 });
    }

    // Generate labels
    const times = points.map(p => p.time);
    const labels = makeAxisLabels(times, chartFilter);
    return points.map((p, i) => ({ ...p, label: labels[i] }));
  }, [chartTransfers, balance, chartFilter]);

  const yDomain = useMemo(() => {
    if (chartData.length < 2) return ["auto", "auto"];
    const bals = chartData.map((d) => d.balance);
    const min = Math.min(...bals), max = Math.max(...bals);
    const pad = Math.max((max - min) * 0.15, max * 0.001);
    return [Math.floor(min - pad), Math.ceil(max + pad)];
  }, [chartData]);

  /* Bar chart: transfer amounts (NO boundary points — empty bars look wrong) */
  const barTransfers = useMemo(() => getTransfersForRange(barFilter), [getTransfersForRange, barFilter]);
  const barData = useMemo(() => {
    const sorted = [...barTransfers].sort((a, b) => a.time - b.time);
    const times = sorted.map(t => t.time);
    const labels = makeAxisLabels(times, barFilter);
    return sorted.map((t, i) => ({ time: t.time, amount: t.amount, label: labels[i] }));
  }, [barTransfers, barFilter]);

  const loading = balance === null && !err;

  /* ═══════════════════════════════════════════════════════════════════ */
  return (
    <main style={{ minHeight: "100vh", display: "flex", flexDirection: "column", position: "relative", overflow: "hidden" }}>

      <ToastStack toasts={toasts} onDismiss={dismissToast} />

      {/* BG */}
      <div style={{
        position: "fixed", inset: 0, pointerEvents: "none",
        background: `radial-gradient(ellipse 80% 50% at 50% -8%, rgba(0,212,255,.07), transparent 60%),
                     radial-gradient(ellipse 50% 40% at 90% 100%, rgba(74,222,128,.04), transparent)`,
      }} />

      <div style={{ position: "relative", zIndex: 10, flex: 1, display: "flex", flexDirection: "column", maxWidth: 860, width: "100%", margin: "0 auto", padding: "16px 20px 24px" }}>

        {/* Header */}
        <header className="animate-fade-in" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
            <Logo />
            <div>
              <h1 style={{
                fontSize: 16, fontWeight: 700, lineHeight: 1.2, letterSpacing: "-.01em", margin: 0,
                background: "linear-gradient(135deg, #e2e8f0, #4ade80 70%, #00d4ff)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
              }}>Litterbox Trust</h1>
              <p style={{ fontSize: 8, color: "#64748b", letterSpacing: ".12em", textTransform: "uppercase", fontWeight: 500, margin: 0 }}>Jupiter Ecosystem Treasury</p>
            </div>
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 7, fontSize: 10, color: "#64748b" }}>
            <span style={{ display: "flex", alignItems: "center" }}><Dot on={live} />{live ? "Live" : "\u2026"}</span>
            <span style={{ opacity: .2 }}>{"\u00b7"}</span>
            <span style={{ fontVariantNumeric: "tabular-nums" }}>{fmtCountdown(tick)}</span>
            <button onClick={manualRefresh} disabled={refreshing} title="Refresh now"
              style={{
                display: "flex", alignItems: "center", justifyContent: "center",
                width: 26, height: 26, borderRadius: 7,
                border: "1px solid rgba(74,222,128,.15)", background: "rgba(74,222,128,.05)",
                color: "#4ade80", cursor: "pointer", transition: "all .15s",
              }}>
              <RefreshIcon spinning={refreshing} />
            </button>
            <a href={SOLSCAN} target="_blank" rel="noopener noreferrer"
              style={{ color: "rgba(74,222,128,.55)", fontSize: 9, border: "1px solid rgba(74,222,128,.12)", borderRadius: 6, padding: "2px 7px", textDecoration: "none", transition: "all .15s" }}>
              Solscan {"\u2197"}
            </a>
          </div>
        </header>

        {/* Loading */}
        {loading && (
          <div className="animate-fade-in" style={{ flex: 1, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 12 }}>
            <div style={{ width: 32, height: 32, border: "3px solid rgba(74,222,128,.1)", borderTopColor: "#4ade80", borderRadius: "50%" }} className="animate-spin" />
            <p style={{ color: "#64748b", fontSize: 12 }}>Fetching on-chain data{"\u2026"}</p>
          </div>
        )}

        {/* Error */}
        {err && balance === null && (
          <div className="animate-fade-in" style={{ borderRadius: 12, background: "rgba(239,68,68,.05)", border: "1px solid rgba(239,68,68,.15)", padding: "12px 16px", marginBottom: 14 }}>
            <p style={{ color: "rgba(252,165,165,.8)", fontSize: 12, margin: 0 }}>Could not reach Solana RPC</p>
            <p style={{ color: "rgba(248,113,113,.45)", fontSize: 10, margin: "4px 0 10px" }}>{err}</p>
            <button onClick={() => { setErr(null); retries.current = 0; loadBal(); loadTx(); }}
              style={{ fontSize: 10, color: "#fca5a5", border: "1px solid rgba(248,113,113,.25)", borderRadius: 8, padding: "4px 14px", background: "none", cursor: "pointer" }}>
              Retry
            </button>
          </div>
        )}

        {/* Main content */}
        {balance !== null && (
          <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: 10 }}>

            {/* Balance */}
            <div className="animate-fade-in" style={{
              borderRadius: 16, border: "1px solid rgba(74,222,128,.1)", padding: "20px 24px", position: "relative", overflow: "hidden",
              background: "linear-gradient(145deg, rgba(8,16,26,.95), rgba(10,20,30,.95))",
            }}>
              <div style={{ position: "absolute", inset: 0, pointerEvents: "none", background: "radial-gradient(ellipse 55% 70% at 80% 20%, rgba(74,222,128,.035), transparent)" }} />
              <div style={{ position: "relative", zIndex: 1 }}>
                <p style={{ fontSize: 9, color: "#64748b", textTransform: "uppercase", letterSpacing: ".12em", fontWeight: 500, margin: "0 0 4px" }}>Total JUP Accumulated</p>
                <div style={{ display: "flex", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
                  <span style={{
                    fontSize: "clamp(1.6rem, 5.5vw, 2.2rem)", fontWeight: 800, fontFamily: "JetBrains Mono, monospace", lineHeight: 1, letterSpacing: "-.02em",
                    background: "linear-gradient(135deg, #fff 20%, #4ade80 60%, #00d4ff)", WebkitBackgroundClip: "text", WebkitTextFillColor: "transparent",
                  }}>
                    <Counter value={balance} />
                  </span>
                  <span style={{ fontSize: 12, color: "#94a3b8", fontWeight: 500 }}>JUP</span>
                </div>
                {lastUpdate && (
                  <p style={{ fontSize: 9, color: "#475569", margin: "8px 0 0" }}>
                    Updated {ago(lastUpdate)} {"\u00b7"} auto-refreshes every 10 min
                  </p>
                )}
              </div>
            </div>

            {/* Stats */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8 }}>
              {[
                { l: "Recent Inflows", v: deps.length ? fmtM(totalIn) : "\u2014", s: deps.length ? `${deps.length} deposits` : "\u2026", c: "#4ade80" },
                { l: "Avg Deposit", v: deps.length ? fmtM(totalIn / deps.length) : "\u2014", s: deps.length ? "per transfer" : "\u2026", c: "#00d4ff" },
                { l: "Last Deposit", v: last ? ago(last.time) : "\u2014", s: last ? `${last.type === "IN" ? "+" : ""}${fmtM(Math.abs(last.amount))} JUP` : "\u2026", c: "#c6f542" },
              ].map((s, i) => (
                <div key={i} className="animate-fade-in" style={{
                  borderRadius: 10, border: "1px solid rgba(255,255,255,.05)", padding: "10px 12px",
                  background: "rgba(8,16,26,.7)", animationDelay: `${(i + 1) * 50}ms`, transition: "transform .15s",
                }}>
                  <p style={{ fontSize: 8, color: "#64748b", textTransform: "uppercase", letterSpacing: ".1em", fontWeight: 500, margin: "0 0 2px" }}>{s.l}</p>
                  <p style={{ fontSize: 15, fontWeight: 700, fontFamily: "JetBrains Mono, monospace", letterSpacing: "-.01em", color: s.c, margin: 0 }}>{s.v}</p>
                  <p style={{ fontSize: 9, color: "#475569", margin: "1px 0 0" }}>{s.s}</p>
                </div>
              ))}
            </div>

            {/* Charts */}
            <div className="chart-grid">

              {/* Balance Growth */}
              <div className="animate-fade-in" style={{ borderRadius: 10, border: "1px solid rgba(255,255,255,.05)", padding: "12px 14px", background: "rgba(8,16,26,.7)", display: "flex", flexDirection: "column", animationDelay: "120ms" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <p style={{ fontSize: 11, fontWeight: 600, color: "#94a3b8", margin: 0 }}>Balance Growth</p>
                  <FilterPills value={chartFilter} onChange={setChartFilter} />
                </div>
                <div style={{ flex: 1, minHeight: 160 }}>
                  {!txReady ? (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", gap: 6 }}>
                      <div style={{ width: 12, height: 12, border: "2px solid rgba(74,222,128,.1)", borderTopColor: "#4ade80", borderRadius: "50%" }} className="animate-spin" />
                      <span style={{ color: "#475569", fontSize: 10 }}>Loading{"\u2026"}</span>
                    </div>
                  ) : chartData.length > 1 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <AreaChart data={chartData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                        <defs>
                          <linearGradient id="af" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stopColor="#4ade80" stopOpacity={.2} />
                            <stop offset="100%" stopColor="#00d4ff" stopOpacity={0} />
                          </linearGradient>
                          <linearGradient id="ls" x1="0" y1="0" x2="1" y2="0">
                            <stop offset="0%" stopColor="#00d4ff" />
                            <stop offset="50%" stopColor="#4ade80" />
                            <stop offset="100%" stopColor="#c6f542" />
                          </linearGradient>
                        </defs>
                        <XAxis dataKey="label" tick={{ fill: "#475569", fontSize: 8 }} axisLine={{ stroke: "rgba(255,255,255,.04)" }} tickLine={false} interval="preserveStartEnd" minTickGap={40} />
                        <YAxis domain={yDomain} tick={{ fill: "#475569", fontSize: 9 }} axisLine={false} tickLine={false} tickFormatter={fmtM} width={44} />
                        <Tooltip content={<ChartTip />} />
                        <Area type="monotone" dataKey="balance" stroke="url(#ls)" strokeWidth={2} fill="url(#af)" dot={false}
                          activeDot={{ r: 3, fill: "#4ade80", stroke: "#060a10", strokeWidth: 2 }} />
                      </AreaChart>
                    </ResponsiveContainer>
                  ) : (
                    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", height: "100%", fontSize: 10, color: "#475569", gap: 4 }}>
                      <p style={{ margin: 0 }}>No data for this range</p>
                    </div>
                  )}
                </div>
              </div>

              {/* Transfer Amounts */}
              <div className="animate-fade-in" style={{ borderRadius: 10, border: "1px solid rgba(255,255,255,.05)", padding: "12px 14px", background: "rgba(8,16,26,.7)", display: "flex", flexDirection: "column", animationDelay: "180ms" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                  <p style={{ fontSize: 11, fontWeight: 600, color: "#94a3b8", margin: 0 }}>Transfer Amounts</p>
                  <FilterPills value={barFilter} onChange={setBarFilter} />
                </div>
                <div style={{ flex: 1, minHeight: 160 }}>
                  {!txReady ? (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", gap: 6 }}>
                      <div style={{ width: 12, height: 12, border: "2px solid rgba(74,222,128,.1)", borderTopColor: "#4ade80", borderRadius: "50%" }} className="animate-spin" />
                      <span style={{ color: "#475569", fontSize: 10 }}>Loading{"\u2026"}</span>
                    </div>
                  ) : barData.length > 0 ? (
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={barData} margin={{ top: 4, right: 4, left: 0, bottom: 0 }}>
                        <XAxis dataKey="label" tick={{ fill: "#475569", fontSize: 8 }} axisLine={{ stroke: "rgba(255,255,255,.04)" }} tickLine={false} interval="preserveStartEnd" minTickGap={40} />
                        <YAxis tick={{ fill: "#475569", fontSize: 9 }} axisLine={false} tickLine={false} tickFormatter={fmtM} width={44} />
                        <Tooltip content={<BarTip />} cursor={{ fill: "rgba(74,222,128,.03)" }} />
                        <Bar dataKey="amount" radius={[3, 3, 0, 0]}>
                          {barData.map((d, i) => <Cell key={i} fill={d.amount > 0 ? "#4ade80" : "#f87171"} opacity={.6} />)}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", height: "100%", fontSize: 10, color: "#475569" }}>
                      <p style={{ margin: 0 }}>No data for this range</p>
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Transfers */}
            <div className="animate-fade-in" style={{ borderRadius: 10, border: "1px solid rgba(255,255,255,.05)", background: "rgba(8,16,26,.7)", overflow: "hidden", animationDelay: "240ms" }}>
              <div style={{ padding: "8px 14px", borderBottom: "1px solid rgba(255,255,255,.03)", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <p style={{ fontSize: 11, fontWeight: 600, color: "#94a3b8", margin: 0 }}>Recent Transfers</p>
                <a href={`${SOLSCAN}#transfers`} target="_blank" rel="noopener noreferrer"
                  style={{ fontSize: 9, color: "rgba(74,222,128,.45)", textDecoration: "none" }}>View all {"\u2197"}</a>
              </div>
              <div style={{ maxHeight: 200, overflowY: "auto" }}>
                {!txReady ? (
                  <div style={{ padding: "6px 0" }}>
                    {[...Array(4)].map((_, i) => <div key={i} className="shimmer-block" style={{ height: 30, margin: "3px 14px", animationDelay: `${i * 80}ms` }} />)}
                  </div>
                ) : transfers.length === 0 ? (
                  <div style={{ padding: "20px 14px", textAlign: "center", fontSize: 10, color: "#475569" }}>
                    No transfers found. <a href={SOLSCAN} target="_blank" rel="noopener noreferrer" style={{ color: "rgba(74,222,128,.5)", textDecoration: "underline" }}>Solscan</a>
                  </div>
                ) : (
                  [...transfers].reverse().map((tx) => (
                    <a key={tx.signature} href={`https://solscan.io/tx/${tx.signature}`} target="_blank" rel="noopener noreferrer"
                      style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 14px", borderBottom: "1px solid rgba(255,255,255,.02)", textDecoration: "none", transition: "background .15s" }}
                      onMouseEnter={(e) => e.currentTarget.style.background = "rgba(74,222,128,.03)"}
                      onMouseLeave={(e) => e.currentTarget.style.background = "transparent"}>
                      <span style={{
                        display: "flex", alignItems: "center", justifyContent: "center", width: 20, height: 20, borderRadius: 5, fontSize: 10, fontWeight: 700, flexShrink: 0,
                        background: tx.type === "IN" ? "rgba(74,222,128,.08)" : "rgba(248,113,113,.08)",
                        color: tx.type === "IN" ? "#4ade80" : "#f87171",
                      }}>{tx.type === "IN" ? "\u2193" : "\u2191"}</span>
                      <span style={{ fontSize: 9, fontFamily: "JetBrains Mono, monospace", color: "#64748b", overflow: "hidden", textOverflow: "ellipsis" }}>
                        {shortSig(tx.signature)}
                      </span>
                      <span style={{ flex: 1 }} />
                      <span style={{ fontSize: 10, fontWeight: 600, fontFamily: "JetBrains Mono, monospace", whiteSpace: "nowrap", color: tx.type === "IN" ? "#4ade80" : "#f87171" }}>
                        {tx.type === "IN" ? "+" : ""}{fmtM(Math.abs(tx.amount))}
                      </span>
                      <span style={{ fontSize: 9, color: "#475569", whiteSpace: "nowrap", width: 45, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
                        {ago(tx.time)}
                      </span>
                    </a>
                  ))
                )}
              </div>
            </div>

            {/* Footer */}
            <footer className="animate-fade-in" style={{ textAlign: "center", paddingTop: 4, animationDelay: "300ms" }}>
              <a href={SOLSCAN} target="_blank" rel="noopener noreferrer"
                style={{ display: "inline-block", fontSize: 8, fontFamily: "JetBrains Mono, monospace", color: "#334155", textDecoration: "none" }}>
                {WALLET}
              </a>
              <p style={{ fontSize: 9, color: "rgba(51,65,85,.45)", fontStyle: "italic", margin: "2px 0 0" }}>
                A treasury for the long-term benefit of the Jupiter ecosystem
              </p>
            </footer>
          </div>
        )}
      </div>
    </main>
  );
}
