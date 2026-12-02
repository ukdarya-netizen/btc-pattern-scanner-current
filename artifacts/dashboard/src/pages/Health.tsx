import { useState, type ReactNode } from "react";
import { download, time } from "../lib/api";
import { Card, Pill } from "../components/ui";
import { computeBotHealthOverall, type BotHealth } from "../lib/botHealthLevel";

/**
 * Bot Health (owner 2026-11-13): the bot's own health on its own tab — process, price stream, scanner cycle,
 * external APIs, CoinGlass budget, database, Telegram queue, reports. Market metrics and decisions are on
 * «Рынок» and the decisions on «Решения». Refreshed every 30 s.
 */
const API_LABEL: Record<string, string> = { coinglass: "CoinGlass", bingx: "BingX REST", bingx_stream: "BingX поток цены", telegram: "Telegram" };
const ago = (iso: string | null) => (iso ? `${Math.max(0, Math.round((Date.now() - Date.parse(iso)) / 60_000))} мин назад` : "—");
const dubaiDateTime = (iso: string) => new Date(iso).toLocaleString("ru-RU", { timeZone: "Asia/Dubai" });

function Row({ label, ok, children, "data-testid": testId }: { label: string; ok: boolean | null; children: ReactNode; "data-testid"?: string }) {
  return (
    <div data-testid={testId} className="flex items-start justify-between gap-3 border-b border-gold/10 py-2 text-sm last:border-0">
      <div className="flex items-center gap-2">
        <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${ok === null ? "bg-zinc-500" : ok ? "bg-emerald-400" : "bg-rose-500"}`} />
        <span>{label}</span>
      </div>
      <div className="text-right text-muted-foreground">{children}</div>
    </div>
  );
}

export function Health({ data: h, error: err }: { data: BotHealth | null; error: string | null }) {
  if (!h) return <Card title="Bot Health"><p className="text-sm text-muted-foreground">{err ? `Нет ответа сервера: ${err}` : "Проверяю…"}</p></Card>;

  const overall = computeBotHealthOverall(h);
  const cg = h.coinglass;
  const cgFailPct = cg.started ? (cg.failed / cg.started) * 100 : 0;
  const pending = h.telegram.pending?.n ?? 0;
  const failed = h.telegram.failed?.n ?? 0;
  const security = h.security;

  return (
    <div className="space-y-4">
      <Card title={<>Bot Health · {time(h.at)}</>} right={overall.level === "ok" ? <Pill kind="good">всё работает</Pill> : <Pill kind="bad">{overall.level === "warn" ? "предупреждение" : `проблем: ${overall.reasons.length}`}</Pill>}>
        {overall.reasons.length > 0 && <p className="mb-2 text-sm text-rose-300">{overall.reasons.join(" · ")}</p>}
        <Row label="Процесс" ok={true}>работает {Math.floor(h.process.uptimeMin / 60)} ч {h.process.uptimeMin % 60} мин · память {h.process.rssMb} МБ</Row>
        <Row label="Поток цены BingX" ok={h.stream.connected} data-testid="status-price-stream">{h.stream.connected ? "на связи" : "нет связи"} · последний тик {ago(h.stream.lastTickAt)}</Row>
        <Row label="Сканер (цикл 5m)" ok={h.scanner.minutesSinceCandle !== null && h.scanner.minutesSinceCandle <= 15 && !h.scanner.lastError}>
          свеча {time(h.scanner.lastCandleCloseAt)} ({h.scanner.minutesSinceCandle ?? "—"} мин) · цикл {h.scanner.lastDurationMs == null ? "—" : `${(h.scanner.lastDurationMs / 1000).toFixed(1)} с`}
          {h.scanner.lastError ? <div className="text-amber-400">ошибка: {h.scanner.lastError}</div> : null}
          {h.scanner.missingFlow.length ? <div className="text-amber-400">нет данных: {h.scanner.missingFlow.join(", ")}</div> : null}
        </Row>
        <Row label="База данных" ok={h.db.ok}>{h.db.ok ? `ответ ${h.db.pingMs} мс` : "не отвечает"}</Row>
        <Row label="Паттерны" ok={null}>{h.patterns.total} · в канал {h.patterns.live} · открытых позиций {h.openSignals}</Row>
      </Card>

      <Card title="Внешние сервисы">
        {Object.entries(h.apis).length === 0 && <p className="text-sm text-muted-foreground">Запросов ещё не было.</p>}
        {Object.entries(h.apis).map(([k, a]) => (
          <Row key={k} label={API_LABEL[k] ?? k} ok={a.ok}>
            {a.ok ? `последний успех ${ago(a.lastSuccessAt)}` : `недоступен ${a.downForMin} мин · ошибок подряд ${a.consecutiveFailures}`}
            {!a.ok && a.lastError ? <div className="text-amber-400">{a.lastError}</div> : null}
          </Row>
        ))}
        <Row label="CoinGlass: лимит ключа (общий с CAB и Нигилистом)" ok={cg.rateLimited === 0 && cgFailPct < 5}>
          запросов {cg.started} · успешно {cg.ok} · ошибок {cg.failed} ({cgFailPct.toFixed(1)}%) · 429: {cg.rateLimited}
          {cg.cooldownMs > 0 ? <div className="text-amber-400">пауза ещё {Math.ceil(cg.cooldownMs / 1000)} с</div> : null}
        </Row>
      </Card>

      <Card title="Telegram">
        <Row label="Очередь отправки" ok={pending <= 20 && failed === 0}>
          ждут {pending} · отправлено {h.telegram.sent?.n ?? 0} · не доставлено {failed} · пропущено {h.telegram.skipped?.n ?? 0}
          <div>последняя отправка {ago(h.telegram.sent?.lastSent ?? null)}</div>
        </Row>
        <Row label="Отчёты" ok={null}>{h.reports.length ? h.reports.map((r) => `${r.periodKey} · ${time(r.sentAt)}`).join(" · ") : "ещё не было"}</Row>
      </Card>
      <Card title="Безопасность" right={<Pill kind={security.level === "ok" ? "good" : "bad"}>{security.level === "critical" ? "критично" : security.level === "warn" ? "внимание" : "норма"}</Pill>}>
        {security.reasons.length > 0 && <p className="mb-2 text-sm text-rose-300" data-testid="security-reasons">{security.reasons.join(" · ")}</p>}
        <Row label="Секрет подписи токенов" ok={security.sessionSecretSet || !security.production} data-testid="status-session-secret">
          {security.sessionSecretSet ? "задан" : security.production ? "не задан в production" : "не задан · режим разработки"}
        </Row>
        <Row label="Отклонено за 1 час" ok={security.events1h === 0} data-testid="security-events-hour">{security.events1h}</Row>
        <div className="border-b border-gold/10 py-2 text-sm" data-testid="security-types-day">
          <p className="mb-1 font-medium">По видам за 24 часа</p>
          {security.byType24h.length ? security.byType24h.map((item) => (
            <div key={item.kind} className="flex justify-between gap-3 text-muted-foreground"><span>{item.label}</span><span className="tabular-nums">{item.count}</span></div>
          )) : <p className="text-muted-foreground">Отказов не было.</p>}
        </div>
        <div className="border-b border-gold/10 py-2 text-sm" data-testid="security-top-ips">
          <p className="mb-1 font-medium">Топ-5 IP за 24 часа</p>
          {security.topIps24h.length ? security.topIps24h.map((item) => (
            <div key={item.ip} className="flex flex-wrap justify-between gap-x-3 text-muted-foreground"><span className="break-all">{item.ip}</span><span>{item.count} · {item.kinds.join(", ")}</span></div>
          )) : <p className="text-muted-foreground">Отказов не было.</p>}
        </div>
        <div className="py-2 text-sm" data-testid="security-latest-events">
          <p className="mb-1 font-medium">Последние события</p>
          {security.lastEvents.length ? security.lastEvents.map((item, index) => (
            <div key={`${item.at}-${index}`} className="border-b border-gold/10 py-1.5 last:border-0">
              <div className="flex flex-wrap justify-between gap-x-3"><span>{item.label}</span><span className="text-muted-foreground">{item.status} · {dubaiDateTime(item.at)}</span></div>
              <div className="break-all text-muted-foreground">{item.ip} · {item.path}{item.email ? ` · ${item.email}` : ""}</div>
            </div>
          )) : <p className="text-muted-foreground">Событий пока нет.</p>}
        </div>
        <p className="pt-1 text-xs text-muted-foreground">Счётчики обнуляются при деплое.</p>
      </Card>
      <Card title="Данные для анализа">
        <HistoryButton />
      </Card>
      <p className="text-xs text-muted-foreground">Счётчики CoinGlass и сервисов — с последнего перезапуска. Метрики рынка — во вкладке «Рынок», журнал решений — во вкладке «Решения».</p>
    </div>
  );
}

/** Owner 2026-11-13: BTC history from CoinGlass (1h up to 2 years + 4h) for the market-phase study. */
function HistoryButton() {
  const [state, setState] = useState<string | null>(null);
  const go = () => {
    setState("Собираю историю BTC (около минуты)…");
    download("/api/btc/history-study", "btc-history.csv.gz").then(() => setState("Готово: btc-history.csv.gz")).catch((e) => setState(`Ошибка: ${e instanceof Error ? e.message : String(e)}`));
  };
  return (
    <div className="flex flex-wrap items-center gap-3 text-sm">
      <button onClick={go} className="rounded-lg border border-gold/40 px-3 py-1.5 text-gold hover:bg-gold/10">Скачать историю BTC (CoinGlass, 1h за 2 года + 4h)</button>
      {state && <span className="text-muted-foreground">{state}</span>}
    </div>
  );
}
