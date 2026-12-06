/**
 * One-off study export (owner 2026-12-06): history for the Range (Auto Range breakout / deviation) study on 4h and 1D
 * with Lucy's VSA. Downloads only — no analysis, no database, no Telegram. Raw rows are written as received.
 *   BingX BTC-USDT candles 1h / 4h / 1d from 2021-01-01.
 *   CoinGlass aggregated (all exchanges) 1h / 4h / 1d: futures and spot taker buy/sell volume (Lucy's VSA = their sum),
 *   open interest, liquidations, OI-weighted funding — as deep back as the plan returns.
 * Run once in Replit (CoinGlass is called only with NODE_ENV=production):
 *   cd artifacts/api-server && NODE_ENV=production npx tsx src/studies/rangeHistoryExport.ts ../../exports/btc-range-history-20261206
 */
import { createHash } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";
import { BTC_SYMBOL, INTERVAL_MS, type Interval } from "../market/bingx";
import { cgGet, FUTURES_EXCHANGES, SPOT_EXCHANGES } from "../market/coinglass";

const OUT = process.argv[2];
if (!OUT) throw new Error("usage: rangeHistoryExport.ts <out dir>");
mkdirSync(OUT, { recursive: true });
const START = Date.UTC(2021, 0, 1);
const NOW = Date.now();
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const manifest: string[] = [];

function save(name: string, rows: Array<Record<string, unknown>>, timeOf: (r: Record<string, unknown>) => number, note: string) {
  const body = gzipSync(Buffer.from(rows.map((r) => JSON.stringify(r)).join("\n") + (rows.length ? "\n" : "")));
  writeFileSync(join(OUT, `${name}.ndjson.gz`), body);
  const ts = rows.map(timeOf).filter(Number.isFinite);
  const iso = (t?: number) => (t === undefined ? "-" : new Date(t).toISOString());
  manifest.push(`| ${name}.ndjson.gz | ${rows.length} | ${iso(ts.length ? Math.min(...ts) : undefined)} | ${iso(ts.length ? Math.max(...ts) : undefined)} | ${createHash("sha256").update(body).digest("hex")} | ${note} |`);
  console.log(name, rows.length);
}

/** BingX klines forward from START in pages of 1000 bars (the API returns at most 1000 — 1440 left gaps); raw rows de-duplicated by time; still-forming bar dropped. */
async function bingx(interval: Interval) {
  const step = INTERVAL_MS[interval];
  const byTime = new Map<number, Record<string, unknown>>();
  let calls = 0;
  for (let from = START; from < NOW; from += 1000 * step) {
    const url = new URL("https://open-api.bingx.com/openApi/swap/v3/quote/klines");
    for (const [k, v] of Object.entries({ symbol: BTC_SYMBOL, interval, startTime: from, endTime: Math.min(from + 1000 * step - 1, NOW), limit: 1000, timestamp: Date.now() })) url.searchParams.set(k, String(v));
    let data: unknown = null;
    for (let attempt = 0; attempt < 3 && data === null; attempt++) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(15_000) });
        const body = (await res.json()) as { code?: number; data?: unknown };
        if (res.ok && body.code === 0) data = body.data;
      } catch { /* retry */ }
      if (data === null) await sleep(1_000);
    }
    calls += 1;
    if (Array.isArray(data)) for (const k of data as Array<Record<string, unknown>>) {
      const t = Number(k.time);
      if (Number.isFinite(t) && t + step <= NOW) byTime.set(t, k);
    }
    await sleep(150);
  }
  const rows = [...byTime.values()].sort((a, b) => Number(a.time) - Number(b.time));
  save(`bingx_${interval}`, rows, (r) => Number(r.time), `BingX ${BTC_SYMBOL} ${interval}, ${calls} requests`);
}

/** CoinGlass history backwards from now with end_time, 1000 rows a page, until the plan returns nothing older. */
async function coinglass(name: string, path: string, params: Record<string, string | number>, interval: "1h" | "4h" | "1d") {
  const step = { "1h": 3_600_000, "4h": 14_400_000, "1d": 86_400_000 }[interval];
  const byTime = new Map<number, Record<string, unknown>>();
  let end = NOW;
  let calls = 0, failed = 0;
  for (let page = 0; page < 80; page++) {
    let data: unknown = null;
    for (let attempt = 0; attempt < 4 && data === null; attempt++) {
      data = await cgGet(path, { ...params, symbol: "BTC", interval, limit: 1000, end_time: end });
      calls += 1;
      if (data === null) { failed += 1; await sleep(3_000); }
    }
    if (!Array.isArray(data) || data.length === 0) break;
    let oldest = Infinity, added = 0;
    for (const row of data as Array<Record<string, unknown>>) {
      const raw = Number(row.time ?? row.timestamp);
      const t = raw < 1e12 ? raw * 1000 : raw;
      if (!Number.isFinite(t)) continue;
      if (t + step > NOW) continue; // still forming
      if (!byTime.has(t)) added += 1;
      byTime.set(t, { ...row, time_ms: t });
      oldest = Math.min(oldest, t);
    }
    if (added === 0 || !Number.isFinite(oldest) || oldest <= START) break;
    end = oldest - 1;
  }
  const rows = [...byTime.values()].sort((a, b) => Number(a.time_ms) - Number(b.time_ms));
  save(name, rows, (r) => Number(r.time_ms), `CoinGlass ${path} ${interval}, ${calls} requests (${failed} empty/failed)`);
}

async function main() {
  const bingxOnly = process.argv[3] === "bingx";
  for (const iv of ["1d", "4h", "1h"] as const) await bingx(iv);
  for (const iv of bingxOnly ? [] : (["1d", "4h", "1h"] as const)) {
    await coinglass(`cg_fut_taker_${iv}`, "/api/futures/aggregated-taker-buy-sell-volume/history", { exchange_list: FUTURES_EXCHANGES }, iv);
    await coinglass(`cg_spot_taker_${iv}`, "/api/spot/aggregated-taker-buy-sell-volume/history", { exchange_list: SPOT_EXCHANGES }, iv);
    await coinglass(`cg_oi_${iv}`, "/api/futures/open-interest/aggregated-history", {}, iv);
    await coinglass(`cg_liq_${iv}`, "/api/futures/liquidation/aggregated-history", { exchange_list: FUTURES_EXCHANGES }, iv);
    await coinglass(`cg_funding_${iv}`, "/api/futures/funding-rate/oi-weight-history", {}, iv);
  }
  writeFileSync(join(OUT, "MANIFEST.md"), [
    `# BTC Range history export — ${new Date(NOW).toISOString()}`,
    "Script: artifacts/api-server/src/studies/rangeHistoryExport.ts (downloads only, rows as received).",
    "", "| File | Rows | Min time (UTC) | Max time (UTC) | SHA-256 | Source |", "|---|---:|---|---|---|---|",
    ...manifest, "",
  ].join("\n"));
  console.log("done");
}

void main().then(() => process.exit(0), (err) => { console.error(err); process.exit(1); });
