/**
 * Footprint (owner 2026-12-02): our own footprint from the exchanges' live trade streams — no archives, no CoinGlass.
 * This file only turns one stream message into trades; the collectors and the store are in market/footprint.ts.
 * Every trade: price, quantity in BTC, the aggressor (taker) side, the exchange's trade time.
 */

export type Venue = "binance_fut" | "binance_spot" | "bybit_fut" | "okx_fut" | "bingx_fut";
export const VENUES: Venue[] = ["binance_fut", "bybit_fut", "okx_fut", "bingx_fut", "binance_spot"];
export const FUT_VENUES: Venue[] = ["binance_fut", "bybit_fut", "okx_fut", "bingx_fut"];
export type Trade = { price: number; qty: number; buy: boolean; t: number };

/** OKX BTC-USDT-SWAP: one contract = 0.01 BTC (the trade size comes in contracts). */
export const OKX_BTC_PER_CONTRACT = 0.01;

const num = (v: unknown) => (typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN);
const ok = (x: Trade) => Number.isFinite(x.price) && x.price > 0 && Number.isFinite(x.qty) && x.qty > 0 && Number.isFinite(x.t) && x.t > 0;

/** Binance futures and spot aggTrade: m = the buyer is the maker → the taker sold. */
export function parseBinance(raw: string): Trade[] {
  try {
    const m = JSON.parse(raw) as Record<string, unknown>;
    const d = (m.data && typeof m.data === "object" ? m.data : m) as Record<string, unknown>;
    if (d.e !== "aggTrade") return [];
    const x = { price: num(d.p), qty: num(d.q), buy: d.m === false, t: num(d.T) };
    return ok(x) ? [x] : [];
  } catch {
    return [];
  }
}

/** Bybit v5 publicTrade: S is the taker side (Buy / Sell), v the size in BTC. */
export function parseBybit(raw: string): Trade[] {
  try {
    const m = JSON.parse(raw) as { topic?: string; data?: unknown };
    if (typeof m.topic !== "string" || !m.topic.startsWith("publicTrade.") || !Array.isArray(m.data)) return [];
    return (m.data as Array<Record<string, unknown>>)
      .map((d) => ({ price: num(d.p), qty: num(d.v), buy: d.S === "Buy", t: num(d.T) }))
      .filter(ok);
  } catch {
    return [];
  }
}

/** OKX v5 trades: side is the taker side, sz in contracts. */
export function parseOkx(raw: string): Trade[] {
  try {
    const m = JSON.parse(raw) as { arg?: { channel?: string }; data?: unknown };
    if (m.arg?.channel !== "trades" || !Array.isArray(m.data)) return [];
    return (m.data as Array<Record<string, unknown>>)
      .map((d) => ({ price: num(d.px), qty: num(d.sz) * OKX_BTC_PER_CONTRACT, buy: d.side === "buy", t: num(d.ts) }))
      .filter(ok);
  } catch {
    return [];
  }
}

/** BingX perpetual @trade: m = the buyer is the maker → the taker sold; q in BTC. */
export function parseBingx(raw: string): Trade[] {
  try {
    const m = JSON.parse(raw) as { dataType?: string; data?: unknown };
    if (typeof m.dataType !== "string" || !m.dataType.endsWith("@trade")) return [];
    const list = Array.isArray(m.data) ? m.data : m.data && typeof m.data === "object" ? [m.data] : [];
    return (list as Array<Record<string, unknown>>)
      .map((d) => ({ price: num(d.p), qty: num(d.q), buy: d.m === false, t: num(d.T) }))
      .filter(ok);
  } catch {
    return [];
  }
}

export const BAR_MS = 5 * 60_000;
/** Base level step in USD; coarser steps for 1h / 4h are sums of these levels. */
export const BASE_STEP = 10;
export const barStartOf = (t: number) => Math.floor(t / BAR_MS) * BAR_MS;
export const levelOf = (price: number, step = BASE_STEP) => Math.floor(price / step) * step;

/** One level: taker buys and sells in BTC and their trade counts. */
export type Level = [buyQty: number, sellQty: number, buyCount: number, sellCount: number];
export type Bar = {
  venue: Venue; start: number;
  open: number; high: number; low: number; close: number;
  levels: Map<number, Level>; firstT: number; lastT: number;
};

export function newBar(venue: Venue, start: number, x: Trade): Bar {
  return { venue, start, open: x.price, high: x.price, low: x.price, close: x.price, levels: new Map(), firstT: x.t, lastT: x.t };
}

export function addTrade(bar: Bar, x: Trade): void {
  if (x.t < bar.firstT) { bar.firstT = x.t; bar.open = x.price; }
  if (x.t >= bar.lastT) { bar.lastT = x.t; bar.close = x.price; }
  if (x.price > bar.high) bar.high = x.price;
  if (x.price < bar.low) bar.low = x.price;
  const k = levelOf(x.price);
  const l = bar.levels.get(k) ?? [0, 0, 0, 0];
  if (x.buy) { l[0] += x.qty; l[2] += 1; } else { l[1] += x.qty; l[3] += 1; }
  bar.levels.set(k, l);
}

/** Stored form of the levels: [price, buyQty, sellQty, buyCount, sellCount], by price. */
export const levelsJson = (bar: Bar) => [...bar.levels.entries()].sort((a, b) => a[0] - b[0])
  .map(([p, l]) => [p, Number(l[0].toFixed(6)), Number(l[1].toFixed(6)), l[2], l[3]]);
