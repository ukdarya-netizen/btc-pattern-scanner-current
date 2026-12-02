/**
 * Footprint (owner 2026-12-02): the bot collects every taker trade of BTC from the exchanges' live streams and builds
 * its own footprint — no archives, no CoinGlass. History starts when the collection starts; time without a stream
 * stays empty (a bar with a gap is stored as incomplete, never back-filled).
 * Venues: futures Binance, Bybit, OKX, BingX and Binance spot. Base: 5m bar × $10 level per venue in btc_footprint;
 * 15m / 1h / 4h and «all venues» are sums of these rows. Runs only in the deployment (started by the engine).
 */
import { gunzipSync } from "node:zlib";
import { pool } from "@workspace/db";
import { logger } from "../lib/logger";
import {
  BAR_MS, BASE_STEP, FUT_VENUES, VENUES, addTrade, barStartOf, levelsJson, newBar,
  parseBinance, parseBingx, parseBybit, parseOkx,
  type Bar, type Trade, type Venue,
} from "./footprintParse";

/** A bar is written this long after its end (trades of the last seconds arrive late). */
const FLUSH_GRACE_MS = 15_000;
/** No message for this long → the socket is treated as dead and reopened. */
const SILENCE_MS = 30_000;

type StreamSpec = {
  venue: Venue; url: string;
  subscribe?: string; ping?: { everyMs: number; payload: string };
  parse: (raw: string) => Trade[];
};

const SPECS: StreamSpec[] = [
  { venue: "binance_fut", url: "wss://fstream.binance.com/ws/btcusdt@aggTrade", parse: parseBinance },
  { venue: "binance_spot", url: "wss://stream.binance.com:9443/ws/btcusdt@aggTrade", parse: parseBinance },
  {
    venue: "bybit_fut", url: "wss://stream.bybit.com/v5/public/linear",
    subscribe: JSON.stringify({ op: "subscribe", args: ["publicTrade.BTCUSDT"] }),
    ping: { everyMs: 20_000, payload: JSON.stringify({ op: "ping" }) }, parse: parseBybit,
  },
  {
    venue: "okx_fut", url: "wss://ws.okx.com:8443/ws/v5/public",
    subscribe: JSON.stringify({ op: "subscribe", args: [{ channel: "trades", instId: "BTC-USDT-SWAP" }] }),
    ping: { everyMs: 25_000, payload: "ping" }, parse: parseOkx,
  },
  {
    venue: "bingx_fut", url: "wss://open-api-swap.bingx.com/swap-market",
    subscribe: JSON.stringify({ id: "btc-fp-trade", reqType: "sub", dataType: "BTC-USDT@trade" }), parse: parseBingx,
  },
];

type VenueState = {
  connected: boolean; lastTradeAt: number; trades: number; late: number; reconnects: number;
  /** Time without the stream: [from, to | null]; the open one is the current outage. Kept 2 days. */
  gaps: Array<[number, number | null]>;
};
const state = new Map<Venue, VenueState>(VENUES.map((v) => [v, { connected: false, lastTradeAt: 0, trades: 0, late: 0, reconnects: 0, gaps: [[0, null]] }]));
const bars = new Map<string, Bar>();
const flushed = new Map<string, number>();
let started = false;

function decode(data: unknown): string | null {
  if (typeof data === "string") return data;
  const bytes = data instanceof ArrayBuffer
    ? Buffer.from(data)
    : ArrayBuffer.isView(data) ? Buffer.from(data.buffer, data.byteOffset, data.byteLength) : null;
  if (!bytes) return null;
  try {
    return (bytes[0] === 0x1f && bytes[1] === 0x8b ? gunzipSync(bytes) : bytes).toString("utf8");
  } catch {
    return null;
  }
}

function markUp(s: VenueState, at: number) {
  if (s.connected) return;
  s.connected = true;
  const open = s.gaps.at(-1);
  if (open && open[1] === null) open[1] = at;
}
function markDown(s: VenueState, at: number) {
  if (!s.connected) return;
  s.connected = false;
  s.reconnects += 1;
  s.gaps.push([at, null]);
}
/** The stream of the venue was up for the whole [start, end). */
function wasUp(venue: Venue, start: number, end: number): boolean {
  return !state.get(venue)!.gaps.some(([from, to]) => from < end && (to === null || to > start));
}

function onTrades(venue: Venue, list: Trade[]) {
  const s = state.get(venue)!;
  for (const x of list) {
    const start = barStartOf(x.t);
    const key = `${venue}:${start}`;
    if (flushed.has(key)) { s.late += 1; continue; }
    const bar = bars.get(key);
    if (bar) addTrade(bar, x);
    else { const b = newBar(venue, start, x); addTrade(b, x); bars.set(key, b); }
    s.trades += 1;
    if (x.t > s.lastTradeAt) s.lastTradeAt = x.t;
  }
}

function startStream(spec: StreamSpec) {
  const s = state.get(spec.venue)!;
  let delay = 1_000;
  let lastFrameAt = 0;
  let socket: WebSocket | null = null;
  let pinger: ReturnType<typeof setInterval> | null = null;
  const connect = () => {
    const ws = new WebSocket(spec.url);
    ws.binaryType = "arraybuffer";
    socket = ws;
    ws.addEventListener("open", () => {
      lastFrameAt = Date.now();
      if (spec.subscribe) ws.send(spec.subscribe);
      if (spec.ping) {
        const payload = spec.ping.payload;
        pinger = setInterval(() => { if (ws.readyState === WebSocket.OPEN) ws.send(payload); }, spec.ping.everyMs);
      }
    });
    ws.addEventListener("message", (event) => {
      lastFrameAt = Date.now();
      const raw = decode(event.data);
      if (!raw) return;
      if (raw === "Ping") { if (ws.readyState === WebSocket.OPEN) ws.send("Pong"); return; }
      const list = spec.parse(raw);
      if (!list.length) return;
      delay = 1_000;
      // «Up» only from the first trade: the bars from here on hold everything the venue traded.
      markUp(s, Math.min(...list.map((x) => x.t)));
      onTrades(spec.venue, list);
    });
    ws.addEventListener("close", (event) => {
      if (socket !== ws) return;
      socket = null;
      if (pinger) { clearInterval(pinger); pinger = null; }
      markDown(s, Math.max(s.lastTradeAt, lastFrameAt));
      logger.warn({ venue: spec.venue, code: event.code }, "footprint: stream closed, reconnecting");
      setTimeout(connect, delay);
      delay = Math.min(delay * 2, 30_000);
    });
    ws.addEventListener("error", () => { /* the close event reconnects */ });
  };
  setInterval(() => {
    if (socket && socket.readyState === WebSocket.OPEN && Date.now() - lastFrameAt > SILENCE_MS) socket.close();
  }, 5_000);
  connect();
}

async function flush(now = Date.now()) {
  for (const [key, b] of [...bars]) {
    if (b.start + BAR_MS + FLUSH_GRACE_MS > now) continue;
    bars.delete(key);
    flushed.set(key, now);
    let buy = 0, sell = 0, bc = 0, sc = 0;
    for (const l of b.levels.values()) { buy += l[0]; sell += l[1]; bc += l[2]; sc += l[3]; }
    try {
      await pool.query(`
        INSERT INTO btc_footprint (venue, bar_start, step, open, high, low, close, buy_qty, sell_qty, buy_count, sell_count,
                                   levels, complete, first_trade_at, last_trade_at)
        VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)
        ON CONFLICT (venue, bar_start) DO NOTHING`,
      [b.venue, new Date(b.start), BASE_STEP, b.open, b.high, b.low, b.close, buy, sell, bc, sc,
        JSON.stringify(levelsJson(b)), wasUp(b.venue, b.start, b.start + BAR_MS), new Date(b.firstT), new Date(b.lastT)]);
    } catch (err) {
      logger.warn({ err, venue: b.venue, start: b.start }, "footprint: bar not written");
    }
  }
  for (const [key, at] of flushed) if (now - at > 3_600_000) flushed.delete(key);
  for (const s of state.values()) s.gaps = s.gaps.filter(([, to]) => to === null || now - to < 2 * 86_400_000);
}

/** Started once by the engine (deployment only). */
export function startFootprint(): void {
  if (started) return;
  started = true;
  for (const spec of SPECS) startStream(spec);
  setInterval(() => void flush().catch((err) => logger.warn({ err }, "footprint: flush failed")), 5_000);
  logger.info({ venues: VENUES }, "footprint: collection started");
}

export function footprintStatus(now = Date.now()) {
  return Object.fromEntries([...state].map(([v, s]) => [v, {
    connected: s.connected, lastTradeAt: s.lastTradeAt ? new Date(s.lastTradeAt).toISOString() : null,
    secondsSinceTrade: s.lastTradeAt ? Math.round((now - s.lastTradeAt) / 1000) : null,
    trades: s.trades, late: s.late, reconnects: s.reconnects,
  }]));
}

// ---------- reading ----------

export type Scope = "all" | "fut" | "spot" | Venue;
export const SCOPES: Scope[] = ["all", "fut", "spot", ...VENUES];
const venuesOf = (scope: Scope): Venue[] => scope === "all" ? VENUES : scope === "fut" ? FUT_VENUES : scope === "spot" ? ["binance_spot"] : [scope];

export const TF_MS = { "5m": BAR_MS, "15m": 3 * BAR_MS, "1h": 12 * BAR_MS, "4h": 48 * BAR_MS } as const;
export type FpTf = keyof typeof TF_MS;
/** Default level step for a timeframe (a multiple of the stored $10). */
export const DEFAULT_STEP: Record<FpTf, number> = { "5m": 10, "15m": 10, "1h": 25, "4h": 50 };

type Row = {
  venue: Venue; start: number; open: number; high: number; low: number; close: number;
  levels: Array<[number, number, number, number, number]>; complete: boolean;
};

export type FpBar = {
  start: string; open: number; high: number; low: number; close: number;
  buy: number; sell: number; delta: number; buyCount: number; sellCount: number;
  poc: number | null; complete: boolean; venues: Venue[]; partial: boolean;
  /** [price, buy, sell] by price (step of the response), BTC. */
  levels: Array<[number, number, number]>;
};

async function rowsBetween(venues: Venue[], from: number, to: number): Promise<Row[]> {
  const { rows } = await pool.query<{ venue: Venue; bar_start: Date; open: number; high: number; low: number; close: number; levels: Row["levels"]; complete: boolean }>(`
    SELECT venue, bar_start, open, high, low, close, levels, complete FROM btc_footprint
    WHERE venue = ANY($1) AND bar_start >= $2 AND bar_start < $3 ORDER BY bar_start`,
  [venues, new Date(from), new Date(to)]);
  const out: Row[] = rows.map((r) => ({ venue: r.venue, start: r.bar_start.getTime(), open: r.open, high: r.high, low: r.low, close: r.close, levels: r.levels, complete: r.complete }));
  // The bars still being collected (not yet in the table).
  for (const b of bars.values()) {
    if (!venues.includes(b.venue) || b.start < from || b.start >= to) continue;
    if (out.some((r) => r.venue === b.venue && r.start === b.start)) continue;
    out.push({ venue: b.venue, start: b.start, open: b.open, high: b.high, low: b.low, close: b.close, levels: levelsJson(b) as Row["levels"], complete: false });
  }
  return out;
}

/** Sum of 5m rows into one bar of `tf`; prices of OHLC from the first venue present (Binance futures first). */
function merge(start: number, tf: FpTf, step: number, venues: Venue[], rows: Row[], now: number): FpBar {
  const lv = new Map<number, [number, number]>();
  let bc = 0, sc = 0;
  for (const r of rows) for (const [p, b, s, nb, ns] of r.levels) {
    const k = Math.floor(p / step) * step;
    const x = lv.get(k) ?? [0, 0];
    x[0] += b; x[1] += s; lv.set(k, x);
    bc += nb; sc += ns;
  }
  const ref = venues.map((v) => rows.filter((r) => r.venue === v).sort((a, b) => a.start - b.start)).find((x) => x.length) ?? [];
  const levels = [...lv.entries()].sort((a, b) => a[0] - b[0]).map(([p, [b, s]]) => [p, Number(b.toFixed(4)), Number(s.toFixed(4))] as [number, number, number]);
  let buy = 0, sell = 0, poc: number | null = null, pocVol = -1;
  for (const [p, b, s] of levels) { buy += b; sell += s; if (b + s > pocVol) { pocVol = b + s; poc = p; } }
  const per = TF_MS[tf] / BAR_MS;
  const end = start + TF_MS[tf];
  // A venue whose stream does not work at all (e.g. a region block) is simply absent (see `venues`); every venue that
  // is present must have all its 5m bars complete.
  const present = venues.filter((v) => rows.some((r) => r.venue === v));
  const complete = end <= now && present.every((v) => rows.filter((r) => r.venue === v && r.complete).length === per);
  return {
    start: new Date(start).toISOString(),
    open: ref[0]?.open ?? 0, close: ref.at(-1)?.close ?? 0,
    high: Math.max(...rows.map((r) => r.high)), low: Math.min(...rows.map((r) => r.low)),
    buy: Number(buy.toFixed(4)), sell: Number(sell.toFixed(4)), delta: Number((buy - sell).toFixed(4)),
    buyCount: bc, sellCount: sc, poc, complete, partial: end > now,
    venues: present, levels,
  };
}

/** Bars of `tf` ending at `end` (exclusive of later bars), newest last. */
export async function footprintBars(opts: { tf: FpTf; scope: Scope; bars: number; end?: number; step?: number; now?: number }): Promise<FpBar[]> {
  const now = opts.now ?? Date.now();
  const tfMs = TF_MS[opts.tf];
  const lastStart = Math.floor((opts.end ?? now) / tfMs) * tfMs;
  const from = lastStart - (opts.bars - 1) * tfMs;
  const venues = venuesOf(opts.scope);
  const step = Math.max(BASE_STEP, Math.round((opts.step ?? DEFAULT_STEP[opts.tf]) / BASE_STEP) * BASE_STEP);
  const rows = await rowsBetween(venues, from, lastStart + tfMs);
  const out: FpBar[] = [];
  for (let t = from; t <= lastStart; t += tfMs) {
    const rs = rows.filter((r) => r.start >= t && r.start < t + tfMs);
    if (rs.length) out.push(merge(t, opts.tf, step, venues, rs, now));
  }
  return out;
}

const r4 = (x: number) => Number(x.toFixed(4));

/**
 * At a signal's entry (owner 2026-12-02, recorded only): the footprint of the last three 15m bars before the entry and
 * of the bar in progress, all venues; futures and spot delta apart. «dir» = in the trade's direction (+ helps it).
 * zone = the levels between the stop and the entry: who was the aggressor where the trade is defended.
 */
export async function footprintAtEntry(entry: number, stop: number, direction: "long" | "short", now = Date.now()) {
  const d = direction === "long" ? 1 : -1;
  const [all, fut, spot] = await Promise.all([
    footprintBars({ tf: "15m", scope: "all", bars: 4, now }),
    footprintBars({ tf: "15m", scope: "fut", bars: 4, now }),
    footprintBars({ tf: "15m", scope: "spot", bars: 4, now }),
  ]);
  if (!all.length) return { version: 1, error: "no_footprint_yet" };
  const lo = Math.min(entry, stop), hi = Math.max(entry, stop);
  const bars = all.map((b) => {
    const zone = b.levels.filter(([p]) => p + BASE_STEP > lo && p <= hi);
    const zb = zone.reduce((a, [, x]) => a + x, 0), zs = zone.reduce((a, [, , y]) => a + y, 0);
    const ext = d === 1 ? b.levels.slice(0, 3) : b.levels.slice(-3);
    const eb = ext.reduce((a, [, x]) => a + x, 0), es = ext.reduce((a, [, , y]) => a + y, 0);
    const imb = b.levels.filter(([, x, y]) => (d === 1 ? x >= 3 * Math.max(y, 1e-9) : y >= 3 * Math.max(x, 1e-9)) && x + y > 0).length;
    const imbAgainst = b.levels.filter(([, x, y]) => (d === 1 ? y >= 3 * Math.max(x, 1e-9) : x >= 3 * Math.max(y, 1e-9)) && x + y > 0).length;
    return {
      start: b.start, partial: b.partial, complete: b.complete, venues: b.venues,
      volume: r4(b.buy + b.sell), delta: b.delta, deltaDir: r4(d * b.delta), deltaUsd: Math.round(b.delta * entry),
      poc: b.poc, pocVsEntryPctDir: b.poc == null ? null : r4((d * (b.poc + BASE_STEP / 2 - entry) / entry) * 100),
      zoneBuy: r4(zb), zoneSell: r4(zs), zoneDeltaDir: r4(d * (zb - zs)),
      extremeBuy: r4(eb), extremeSell: r4(es), extremeDeltaDir: r4(d * (eb - es)),
      imbalancesDir: imb, imbalancesAgainst: imbAgainst,
    };
  });
  const sum = (xs: Array<{ delta: number }>) => r4(xs.reduce((a, x) => a + x.delta, 0));
  return {
    version: 1, tf: "15m", step: BASE_STEP,
    bars,
    deltaDir3: r4(d * sum(all.filter((b) => !b.partial))),
    futDeltaDir3: r4(d * sum(fut.filter((b) => !b.partial))),
    spotDeltaDir3: r4(d * sum(spot.filter((b) => !b.partial))),
    zoneDeltaDir: r4(bars.reduce((a, b) => a + b.zoneDeltaDir, 0)),
    complete: bars.filter((b) => !b.partial).every((b) => b.complete),
  };
}
