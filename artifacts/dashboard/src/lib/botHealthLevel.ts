export type HealthLevel = "ok" | "warn" | "critical" | "unknown";

export type SecurityHealth = {
  level: "ok" | "warn" | "critical";
  reasons: string[];
  sessionSecretSet: boolean;
  production: boolean;
  events1h: number;
  byType24h: Array<{ kind: string; label: string; count: number }>;
  topIps24h: Array<{ ip: string; count: number; lastAt: string; kinds: string[] }>;
  activeLocks: string[];
  lastEvents: Array<{ at: string; label: string; ip: string; path: string; status: number; email?: string }>;
  sinceStart: string;
};

export type BotHealth = {
  at: string;
  process: { uptimeMin: number; rssMb: number; heapMb: number };
  stream: { connected: boolean; lastTickAt: string | null; lastPrice: number | null };
  scanner: {
    lastCandleCloseAt: string | null;
    lastCycleAt: string | null;
    minutesSinceCandle: number | null;
    lastDurationMs: number | null;
    lastError: string | null;
    missingFlow: string[];
  };
  apis: Record<string, { ok: boolean; downForMin: number; consecutiveFailures: number; lastError: string | null; lastSuccessAt: string | null }>;
  coinglass: { started: number; ok: number; failed: number; rateLimited: number; cooldownMs: number; minGapMs: number };
  db: { ok: boolean; pingMs: number | null };
  telegram: Record<string, { n: number; oldest: string | null; lastSent: string | null; maxAttempts: number }>;
  reports: Array<{ periodKey: string; sentAt: string | null }>;
  openSignals: number;
  patterns: { total: number; live: number };
  security: SecurityHealth;
};

export function computeBotHealthOverall(data: BotHealth | null | undefined): { level: HealthLevel; reasons: string[] } {
  if (!data) return { level: "unknown", reasons: [] };

  const pageReasons: string[] = [];
  if (!data.stream.connected) pageReasons.push("нет потока цены");
  const cycleOk = data.scanner.minutesSinceCandle !== null
    && data.scanner.minutesSinceCandle <= 15
    && !data.scanner.lastError;
  if (!cycleOk) pageReasons.push("сканер отстаёт или с ошибкой");
  for (const [key, api] of Object.entries(data.apis)) {
    if (!api.ok) pageReasons.push(`${key} недоступен`);
  }
  if (!data.db.ok) pageReasons.push("база не отвечает");

  const pending = data.telegram.pending?.n ?? 0;
  const failed = data.telegram.failed?.n ?? 0;
  if (pending > 20) pageReasons.push(`очередь Telegram ${pending}`);
  if (failed > 0) pageReasons.push(`не доставлено сообщений Telegram: ${failed}`);
  if (data.coinglass.cooldownMs > 0) pageReasons.push("CoinGlass на паузе (429)");
  const cgFailurePct = data.coinglass.started ? (data.coinglass.failed / data.coinglass.started) * 100 : 0;
  if (data.coinglass.rateLimited > 0 || cgFailurePct >= 5) pageReasons.push("ошибки лимита CoinGlass");

  const reasons = [
    ...pageReasons,
    ...(data.security.level !== "ok" ? data.security.reasons : []),
  ];
  const level: HealthLevel = pageReasons.length > 0 || data.security.level === "critical"
    ? "critical"
    : data.security.level === "warn"
      ? "warn"
      : "ok";
  return { level, reasons };
}
