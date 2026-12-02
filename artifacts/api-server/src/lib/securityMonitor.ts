import { createHash } from "node:crypto";
import type { Request, RequestHandler } from "express";

export type SecurityEventKind =
  | "login_bad_password"
  | "blocked_access"
  | "pending_access"
  | "inactive_access"
  | "expired_subscription"
  | "invalid_token"
  | "forbidden"
  | "machine_bad_signature"
  | "rate_limited";

type SecurityEvent = {
  at: number;
  kind: SecurityEventKind;
  ip: string;
  path: string;
  status: number;
  email?: string;
  accountKey?: string;
};

export type SecurityHealth = {
  level: "ok" | "warn" | "critical";
  reasons: string[];
  sessionSecretSet: boolean;
  production: boolean;
  events1h: number;
  byType24h: Array<{ kind: SecurityEventKind; label: string; count: number }>;
  topIps24h: Array<{ ip: string; count: number; lastAt: string; kinds: string[] }>;
  activeLocks: string[];
  lastEvents: Array<{ at: string; label: string; ip: string; path: string; status: number; email?: string }>;
  sinceStart: string;
};

const WINDOW_MS = 15 * 60_000;
const KEEP_MS = 24 * 60 * 60_000;
const MAX_EVENTS = 20_000;
const MAX_FAILS_PER_IP = 5;
const MAX_FAILS_PER_ACCOUNT = 10;
const SPIKE_WINDOW_MS = 10 * 60_000;
const SPIKE_FAILS = 10;
const events: SecurityEvent[] = [];
const startedAt = Date.now();

const KIND_LABELS: Record<SecurityEventKind, string> = {
  login_bad_password: "неверный пароль при входе",
  blocked_access: "вход заблокированного аккаунта",
  pending_access: "вход неодобренного аккаунта",
  inactive_access: "вход деактивированного аккаунта",
  expired_subscription: "истёкшая подписка",
  invalid_token: "недействительный токен",
  forbidden: "недостаточно прав",
  machine_bad_signature: "машинный запрос без верного токена",
  rate_limited: "запрос остановлен защитой от подбора",
};

const pathOf = (req: Request) => (req.originalUrl.split("?")[0] ?? "").replace(/\/+$/, "");
const normalizedEmail = (value: unknown) => typeof value === "string" ? value.toLowerCase().trim() : "";
const accountKey = (email: string) => createHash("sha256").update(email).digest("hex");

function maskEmail(email: string): string | undefined {
  const [name, domain] = email.split("@");
  if (!name || !domain) return undefined;
  return `${name.slice(0, 2)}***@${domain}`;
}

/** The hosting proxy appends the client address to X-Forwarded-For. */
export function clientIp(req: Request): string {
  const forwarded = req.get("x-forwarded-for");
  if (forwarded) {
    const addresses = forwarded.split(",").map((address) => address.trim()).filter(Boolean);
    if (addresses.length) return addresses[addresses.length - 1]!;
  }
  return req.socket?.remoteAddress ?? "unknown";
}

function prune(now: number): void {
  while (events.length && (events.length > MAX_EVENTS || now - events[0]!.at > KEEP_MS)) events.shift();
}

function countRecent(predicate: (event: SecurityEvent) => boolean, since: number): number {
  let count = 0;
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]!;
    if (event.at < since) break;
    if (predicate(event)) count++;
  }
  return count;
}

function retryAfterSeconds(predicate: (event: SecurityEvent) => boolean, limit: number, now: number): number | null {
  const hits: number[] = [];
  for (let i = events.length - 1; i >= 0; i--) {
    const event = events[i]!;
    if (event.at < now - WINDOW_MS) break;
    if (predicate(event)) hits.push(event.at);
  }
  if (hits.length < limit) return null;
  const oldestCounted = hits[limit - 1]!;
  return Math.max(1, Math.ceil((oldestCounted + WINDOW_MS - now) / 1000));
}

export function recordSecurityEvent(
  kind: SecurityEventKind,
  req: Request,
  status: number,
  email?: string,
): void {
  const now = Date.now();
  const normalized = normalizedEmail(email);
  events.push({
    at: now,
    kind,
    ip: clientIp(req),
    path: pathOf(req),
    status,
    ...(normalized ? { email: maskEmail(normalized), accountKey: accountKey(normalized) } : {}),
  });
  prune(now);
}

export function securityKindForAccessCode(code: string | undefined): SecurityEventKind {
  if (code === "blocked") return "blocked_access";
  if (code === "pending") return "pending_access";
  if (code === "inactive") return "inactive_access";
  if (code === "subscription_expired") return "expired_subscription";
  return "forbidden";
}

/** Apply only to password-login POSTs; machine endpoints are monitored, never throttled here. */
export const loginBruteForceGuard: RequestHandler = (req, res, next) => {
  if (req.method.toUpperCase() !== "POST") {
    next();
    return;
  }

  const now = Date.now();
  const ip = clientIp(req);
  const email = normalizedEmail((req.body as Record<string, unknown> | undefined)?.email);
  const key = email ? accountKey(email) : null;
  const ipWait = retryAfterSeconds(
    (event) => event.kind === "login_bad_password" && event.ip === ip,
    MAX_FAILS_PER_IP,
    now,
  );
  const accountWait = key
    ? retryAfterSeconds((event) => event.kind === "login_bad_password" && event.accountKey === key, MAX_FAILS_PER_ACCOUNT, now)
    : null;
  const wait = Math.max(ipWait ?? 0, accountWait ?? 0);

  if (wait > 0) {
    recordSecurityEvent("rate_limited", req, 429, email || undefined);
    res.setHeader("Retry-After", String(wait));
    res.status(429).json({ error: `Слишком много неверных попыток. Попробуйте через ${Math.ceil(wait / 60)} мин.` });
    return;
  }
  next();
};

function fallbackKind(req: Request, status: number): SecurityEventKind {
  const path = pathOf(req);
  if (req.method.toUpperCase() === "POST" && path === "/api/auth/login") {
    return status === 401 ? "login_bad_password" : "forbidden";
  }
  if (path.startsWith("/api/trading/")) return "machine_bad_signature";
  return status === 401 ? "invalid_token" : "forbidden";
}

/** Audit every completed 401/403 response, including failures from shared auth middleware. */
export const securityAuditMiddleware: RequestHandler = (req, res, next) => {
  res.on("finish", () => {
    const status = res.statusCode;
    if (status !== 401 && status !== 403) return;

    const localKind = res.locals.securityKind as SecurityEventKind | undefined;
    const kind = localKind && Object.hasOwn(KIND_LABELS, localKind) ? localKind : fallbackKind(req, status);
    const loginRequest = req.method.toUpperCase() === "POST" && pathOf(req) === "/api/auth/login";
    const email = loginRequest
      ? normalizedEmail((req.body as Record<string, unknown> | undefined)?.email) || undefined
      : undefined;
    recordSecurityEvent(kind, req, status, email);
  });
  next();
};

export function getSecurityHealth(now = Date.now()): SecurityHealth {
  prune(now);
  const day = events.filter((event) => event.at >= now - KEEP_MS);
  const byKind = new Map<SecurityEventKind, number>();
  const byIp = new Map<string, { count: number; lastAt: number; kinds: Set<SecurityEventKind> }>();

  for (const event of day) {
    byKind.set(event.kind, (byKind.get(event.kind) ?? 0) + 1);
    const stats = byIp.get(event.ip) ?? { count: 0, lastAt: 0, kinds: new Set<SecurityEventKind>() };
    stats.count++;
    stats.lastAt = Math.max(stats.lastAt, event.at);
    stats.kinds.add(event.kind);
    byIp.set(event.ip, stats);
  }

  const activeLocks: string[] = [];
  const lockIps = new Set(day.filter((event) => event.at >= now - WINDOW_MS && event.kind === "login_bad_password").map((event) => event.ip));
  for (const ip of lockIps) {
    if (retryAfterSeconds((event) => event.kind === "login_bad_password" && event.ip === ip, MAX_FAILS_PER_IP, now) !== null) {
      activeLocks.push(`вход заблокирован для IP ${ip}`);
    }
  }

  const accounts = new Map<string, string>();
  for (const event of day) {
    if (event.at < now - WINDOW_MS || event.kind !== "login_bad_password" || !event.accountKey) continue;
    accounts.set(event.accountKey, event.email ?? "аккаунт");
  }
  for (const [key, email] of accounts) {
    if (retryAfterSeconds((event) => event.kind === "login_bad_password" && event.accountKey === key, MAX_FAILS_PER_ACCOUNT, now) !== null) {
      activeLocks.push(`вход в аккаунт ${email} заблокирован`);
    }
  }

  const secretSet = Boolean(process.env.SESSION_SECRET?.trim());
  const bruteForceKinds: SecurityEventKind[] = ["login_bad_password", "machine_bad_signature", "rate_limited"];
  const spikeIps = [...new Set(day.map((event) => event.ip))].filter(
    (ip) => countRecent((event) => event.ip === ip && bruteForceKinds.includes(event.kind), now - SPIKE_WINDOW_MS) >= SPIKE_FAILS,
  );
  const reasons: string[] = [];
  let level: SecurityHealth["level"] = "ok";

  if (!secretSet && process.env.NODE_ENV === "production") {
    level = "critical";
    reasons.push("SESSION_SECRET не задан — ключ сессии меняется при перезапуске");
  }
  if (activeLocks.length) {
    level = "critical";
    reasons.push(...activeLocks);
  }
  if (spikeIps.length) {
    level = "critical";
    reasons.push(...spikeIps.map((ip) => `всплеск отказов с IP ${ip}`));
  }

  const authEvents24h = day.filter((event) => bruteForceKinds.includes(event.kind)).length;
  if (level === "ok" && authEvents24h >= 3) {
    level = "warn";
    reasons.push(`${authEvents24h} попытки входа или машинной подписи за 24 ч`);
  }

  return {
    level,
    reasons,
    sessionSecretSet: secretSet,
    production: process.env.NODE_ENV === "production",
    events1h: countRecent(() => true, now - 60 * 60_000),
    byType24h: [...byKind.entries()]
      .map(([kind, count]) => ({ kind, label: KIND_LABELS[kind], count }))
      .sort((a, b) => b.count - a.count),
    topIps24h: [...byIp.entries()]
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 5)
      .map(([ip, stats]) => ({
        ip,
        count: stats.count,
        lastAt: new Date(stats.lastAt).toISOString(),
        kinds: [...stats.kinds].map((kind) => KIND_LABELS[kind]),
      })),
    activeLocks,
    lastEvents: events.slice(-10).reverse().map((event) => ({
      at: new Date(event.at).toISOString(),
      label: KIND_LABELS[event.kind],
      ip: event.ip,
      path: event.path,
      status: event.status,
      ...(event.email ? { email: event.email } : {}),
    })),
    sinceStart: new Date(startedAt).toISOString(),
  };
}
