import { useEffect, useMemo, useState } from "react";
import { getJson, isOwner, price, time } from "../lib/api";
import { Segmented } from "./ui";

/** Our own footprint (owner 2026-12-02): candles with the taker delta under each; a tap opens the candle's ladder. */
export type FpBar = {
  start: string; open: number; high: number; low: number; close: number;
  buy: number; sell: number; delta: number; buyCount: number; sellCount: number;
  poc: number | null; complete: boolean; partial: boolean; venues: string[];
  levels: Array<[number, number, number]>;
};
type FpStatus = Record<string, { connected: boolean; secondsSinceTrade: number | null; trades: number; late: number; reconnects: number }>;
export type FpResponse = { tf: string; scope: string; step: number; bars: FpBar[]; status?: FpStatus };
export type Mark = { price: number; label: string; color: string };

const UP = "#34d399", DOWN = "#e2445c", GOLD = "#f2b10f", MUTED = "#8a7d63";
const VENUE: Record<string, string> = { binance_fut: "Binance фьюч", bybit_fut: "Bybit фьюч", okx_fut: "OKX фьюч", bingx_fut: "BingX фьюч", binance_spot: "Binance спот" };
const btc = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2));
const signedBtc = (v: number) => `${v >= 0 ? "+" : "−"}${btc(Math.abs(v))}`;

/** Candles + delta + profile of the visible bars; `selected` is the index of the candle whose ladder is shown. */
export function FootprintChart({ bars, step, marks = [], selected, onSelect, highlight }: {
  bars: FpBar[]; step: number; marks?: Mark[]; selected: number; onSelect: (i: number) => void; highlight?: string;
}) {
  const W = 340, H = 170, DH = 46, PW = 44, pad = 4;
  const cw = (W - PW) / Math.max(bars.length, 1);
  const bHi = Math.max(...bars.map((b) => b.high)), bLo = Math.min(...bars.map((b) => b.low));
  // Levels far from the candles (a distant target) would squeeze them: only marks within one candle range are drawn.
  const near = marks.filter((m) => m.price <= bHi + (bHi - bLo) && m.price >= bLo - (bHi - bLo));
  const hi = Math.max(bHi, ...near.map((m) => m.price)), lo = Math.min(bLo, ...near.map((m) => m.price));
  const y = (p: number) => pad + ((hi - p) / Math.max(hi - lo, 1)) * (H - 2 * pad);
  const maxDelta = Math.max(...bars.map((b) => Math.abs(b.delta)), 1e-9);
  const profile = useMemo(() => {
    const m = new Map<number, number>();
    for (const b of bars) for (const [p, x, s] of b.levels) { const k = Math.floor(p / step) * step; m.set(k, (m.get(k) ?? 0) + x + s); }
    return [...m.entries()];
  }, [bars, step]);
  const maxProf = Math.max(...profile.map(([, v]) => v), 1e-9);
  const pocProf = profile.reduce((a, b) => (b[1] > a[1] ? b : a), [0, -1] as [number, number])[0];
  return (
    <svg viewBox={`0 0 ${W} ${H + DH + 14}`} className="w-full" role="img" aria-label="Свечи footprint с дельтой">
      {near.map((m) => (
        <g key={m.label}>
          <line x1={0} x2={W - PW} y1={y(m.price)} y2={y(m.price)} stroke={m.color} strokeDasharray="3 3" strokeWidth={0.8} />
          <text x={2} y={y(m.price) - 2} fill={m.color} fontSize={8}>{m.label}</text>
        </g>
      ))}
      {bars.map((b, i) => {
        const x = i * cw + cw / 2, up = b.close >= b.open, c = up ? UP : DOWN;
        const bw = Math.max(cw * 0.6, 2);
        const dh = (Math.abs(b.delta) / maxDelta) * (DH / 2 - 2);
        return (
          <g key={b.start} onClick={() => onSelect(i)} style={{ cursor: "pointer" }} opacity={b.complete || b.partial ? 1 : 0.45}>
            <rect x={i * cw} y={0} width={cw} height={H + DH} fill={i === selected ? "#f2b10f22" : b.start === highlight ? "#f2b10f11" : "transparent"} />
            <line x1={x} x2={x} y1={y(b.high)} y2={y(b.low)} stroke={MUTED} strokeWidth={0.8} />
            <rect x={x - bw / 2} y={Math.min(y(b.open), y(b.close))} width={bw} height={Math.max(Math.abs(y(b.open) - y(b.close)), 1)} fill={c} />
            {b.poc != null && <circle cx={x} cy={y(b.poc + step / 2)} r={1.6} fill="#d8c9a6" />}
            <rect x={x - bw / 2} y={b.delta >= 0 ? H + DH / 2 - dh : H + DH / 2} width={bw} height={Math.max(dh, 0.5)} fill={b.delta >= 0 ? UP : DOWN} />
          </g>
        );
      })}
      <line x1={0} x2={W - PW} y1={H + DH / 2} y2={H + DH / 2} stroke="#2a2214" strokeWidth={0.8} />
      {profile.map(([p, v]) => (
        <rect key={p} x={W - PW + 2} y={y(p + step)} width={(v / maxProf) * (PW - 4)} height={Math.max(y(p) - y(p + step) - 0.3, 0.6)} fill={p === pocProf ? GOLD : "#5a4417"} />
      ))}
      <text x={W - PW + 2} y={H + DH + 11} fill={MUTED} fontSize={8}>профиль</text>
      <text x={0} y={H + DH + 11} fill={MUTED} fontSize={8}>дельта · точка — макс. объём свечи</text>
    </svg>
  );
}

/** One candle by level: taker sells | price | taker buys (BTC); ×3 imbalance highlighted, the levels of `marks` drawn. */
export function Ladder({ bar, step, marks = [] }: { bar: FpBar; step: number; marks?: Mark[] }) {
  const rows = [...bar.levels].reverse();
  const maxV = Math.max(...rows.map(([, b, s]) => Math.max(b, s)), 1e-9);
  const markAt = (p: number) => marks.filter((m) => m.price >= p && m.price < p + step);
  return (
    <div>
      <div className="mb-1 flex flex-wrap justify-between gap-2 text-xs">
        <span>Свеча {time(bar.start)}{bar.partial ? " · идёт" : !bar.complete ? " · неполная" : ""}</span>
        <span className="tabular-nums">дельта <span style={{ color: bar.delta >= 0 ? UP : DOWN }}>{signedBtc(bar.delta)} BTC</span> · объём {btc(bar.buy + bar.sell)} BTC</span>
      </div>
      <div className="max-h-80 overflow-y-auto">
        <table className="w-full table-fixed text-xs tabular-nums">
          <thead><tr className="text-muted-foreground"><th className="w-[36%] text-left font-medium">продажи</th><th className="w-[28%] text-center font-medium">цена</th><th className="w-[36%] text-right font-medium">покупки</th></tr></thead>
          <tbody>{rows.map(([p, b, s]) => {
            const ms = markAt(p);
            const buyImb = b >= 3 * s && b > 0, sellImb = s >= 3 * b && s > 0;
            const isPoc = bar.poc != null && Math.floor(bar.poc / step) * step === p;
            return (
              <tr key={p} className={isPoc ? "bg-gold/10" : ""} style={ms.length ? { borderTop: `1px dashed ${ms[0]!.color}` } : undefined}>
                <td className="relative py-0.5 pr-1">
                  <div className="absolute inset-y-0.5 right-1 rounded-sm" style={{ width: `${(s / maxV) * 90}%`, background: sellImb ? "#e2445c55" : "#e2445c22" }} />
                  <span className={`relative ${sellImb ? "text-rose-400" : ""}`}>{btc(s)}</span>
                </td>
                <td className="text-center">{price(p)}{ms.map((m) => <span key={m.label} style={{ color: m.color }}> · {m.label}</span>)}{isPoc ? <span className="text-gold"> · макс</span> : null}</td>
                <td className="relative py-0.5 pl-1 text-right">
                  <div className="absolute inset-y-0.5 left-1 rounded-sm" style={{ width: `${(b / maxV) * 90}%`, background: buyImb ? "#34d39955" : "#34d39922" }} />
                  <span className={`relative ${buyImb ? "text-emerald-400" : ""}`}>{btc(b)}</span>
                </td>
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <p className="mt-1 text-[11px] text-muted-foreground">Рыночные покупки и продажи в BTC по уровням. Подсветка — перевес в 3 раза и больше, золотом — уровень с максимальным объёмом.</p>
    </div>
  );
}

const TFS: Array<[string, string]> = [["5m", "5m"], ["15m", "15m"], ["1h", "1h"], ["4h", "4h"]];
const SCOPE: Array<[string, string]> = [["all", "Все биржи"], ["fut", "Фьючерсы"], ["spot", "Спот"]];

/** The footprint page: timeframe and venues, candles, the ladder of the tapped candle. */
export function FootprintView() {
  const [tf, setTf] = useState("15m");
  const [scope, setScope] = useState("all");
  const [data, setData] = useState<FpResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState(-1);
  useEffect(() => {
    let alive = true;
    const load = () => getJson<FpResponse>(`/api/btc/footprint?tf=${tf}&scope=${scope}&bars=${tf === "5m" ? 36 : 24}`)
      .then((r) => { if (alive) { setData(r); setErr(null); } })
      .catch((e) => { if (alive) setErr(e instanceof Error ? e.message : String(e)); });
    void load();
    const t = setInterval(load, 15_000);
    return () => { alive = false; clearInterval(t); };
  }, [tf, scope]);
  useEffect(() => setSel(-1), [tf, scope]);
  const bars = data?.bars ?? [];
  const idx = sel >= 0 && sel < bars.length ? sel : bars.length - 1;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <Segmented<string> value={tf} options={TFS} onChange={setTf} />
        <Segmented<string> value={scope} options={SCOPE} onChange={setScope} />
      </div>
      {err ? <p className="text-sm text-rose-400">Footprint недоступен: {err}</p>
        : !data ? <p className="text-sm text-muted-foreground">Загружаю footprint…</p>
        : !bars.length ? <p className="text-sm text-muted-foreground">Footprint собирается ботом с момента запуска сбора: первые свечи появятся через несколько минут.</p>
        : (
          <>
            <FootprintChart bars={bars} step={data.step} selected={idx} onSelect={setSel} />
            <p className="text-[11px] text-muted-foreground">Нажмите на свечу — ниже откроется её разбивка по уровням. Бледные свечи — неполные: в это время поток сделок прерывался.</p>
            {bars[idx] && <Ladder bar={bars[idx]!} step={data.step} />}
          </>
        )}
      {isOwner() && data?.status && (
        <div className="text-[11px] text-muted-foreground">
          {Object.entries(data.status).map(([v, s]) => (
            <span key={v} className="mr-3 whitespace-nowrap">{VENUE[v] ?? v}: {s.connected ? "●" : "○"} {s.secondsSinceTrade ?? "—"} с · переподкл. {s.reconnects}</span>
          ))}
        </div>
      )}
    </div>
  );
}

/** At a signal: 15m candles from 75 min before the entry to 45 min after, the entry candle's ladder with entry / stop / targets. */
export function SignalFootprint({ detectedAt, marks }: { detectedAt: string; marks: Mark[] }) {
  const [data, setData] = useState<FpResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sel, setSel] = useState(-1);
  const entryBar = new Date(Math.floor(Date.parse(detectedAt) / 900_000) * 900_000).toISOString();
  useEffect(() => {
    let alive = true;
    getJson<FpResponse>(`/api/btc/footprint?tf=15m&scope=all&bars=9&end=${Date.parse(detectedAt) + 45 * 60_000}`)
      .then((r) => { if (alive) setData(r); })
      .catch((e) => { if (alive) setErr(e instanceof Error ? e.message : String(e)); });
    return () => { alive = false; };
  }, [detectedAt]);
  if (err) return <p className="text-sm text-rose-400">Footprint недоступен: {err}</p>;
  if (!data) return <p className="text-sm text-muted-foreground">Загружаю footprint…</p>;
  if (!data.bars.length) return <p className="text-sm text-muted-foreground">Footprint для этого сигнала нет: сбор footprint начался позже.</p>;
  const entryIdx = data.bars.findIndex((b) => b.start === entryBar);
  const idx = sel >= 0 ? sel : entryIdx >= 0 ? entryIdx : data.bars.length - 1;
  return (
    <div className="space-y-2">
      <FootprintChart bars={data.bars} step={data.step} marks={marks} selected={idx} onSelect={setSel} highlight={entryBar} />
      {data.bars[idx] && <Ladder bar={data.bars[idx]!} step={data.step} marks={marks} />}
    </div>
  );
}

export { UP as FP_UP, DOWN as FP_DOWN, GOLD as FP_GOLD };
