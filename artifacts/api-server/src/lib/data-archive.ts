/**
 * Daily data archive to the bot's own GitHub repository, branch `data-archive` (owner 2026-12-08: "пускай он сразу выгружает полные сигнальные
 * метрики в GitHub … и не удаляет; всех сигналов … и отклонённые").
 *
 * Every Dubai day (00:00–24:00, UTC+4) after it ends, every table of the production DB that has a time column is
 * exported for that day as gzipped JSON lines to `<prefix>/<YYYY-MM-DD>/<table>.jsonl.gz` (large tables split into
 * parts), with a manifest.json (rows, time column, SQL). Every table with a closed_at column (signals) goes out by its
 * start time OR closed_at, so a signal appears on its detection day and again, with its outcome, on its closing day. Tables of users, subscribers,
 * Telegram, sessions, tokens, deliveries and caches are never exported. Nothing is ever deleted from the archive.
 *
 * Bitcoin Margin Master. Read-only for the DB (plain SELECTs, no writes, no new tables): a day counts as done when its folder
 * exists in the archive repo. Missing days are caught up, oldest first, one day per run, back to ARCHIVE_BACKFILL_DAYS.
 *
 * Runs only in the production deployment. GitHub access: the Replit project's GitHub connection (Replit connectors);
 * a secret DATA_ARCHIVE_TOKEN / GITHUB_TOKEN / GH_TOKEN / GITHUB_PAT / GITHUB_PERSONAL_ACCESS_TOKEN wins if set.
 * Without either it does nothing.
 * Repo / branch: DATA_ARCHIVE_REPO / DATA_ARCHIVE_BRANCH override the defaults (this bot's repo, `data-archive`).
 */
import { gzipSync } from "node:zlib";
import { pool } from "@workspace/db";
import { logger } from "./logger";

/** Owner 2026-12-08: into the bot's own repo (no new repo), on its own branch — never main. */
const DEFAULT_REPO = "ukdarya-netizen/btc-pattern-scanner-current";
const archiveRepo = () => process.env.DATA_ARCHIVE_REPO || DEFAULT_REPO;
const archiveBranch = () => process.env.DATA_ARCHIVE_BRANCH || "data-archive";
/** A GitHub token from a secret, if one is set. */
const secretToken = () =>
  process.env.DATA_ARCHIVE_TOKEN || process.env.GITHUB_TOKEN || process.env.GH_TOKEN || process.env.GITHUB_PAT ||
  process.env.GITHUB_PERSONAL_ACCESS_TOKEN || "";
let connectorToken: { value: string; at: number } | null = null;
/**
 * Owner 2026-12-08: no new token — the GitHub connection the Replit project already has (Replit connectors, the same
 * account the project syncs to GitHub with); a secret, if set, wins. Re-read every 30 min (the OAuth token rotates).
 */
async function archiveToken(): Promise<string> {
  const fromSecret = secretToken();
  if (fromSecret) return fromSecret;
  if (connectorToken && Date.now() - connectorToken.at < 30 * 60_000) return connectorToken.value;
  const host = process.env.REPLIT_CONNECTORS_HOSTNAME;
  const xReplitToken = process.env.REPL_IDENTITY
    ? `repl ${process.env.REPL_IDENTITY}`
    : process.env.WEB_REPL_RENEWAL
      ? `depl ${process.env.WEB_REPL_RENEWAL}`
      : null;
  if (!host || !xReplitToken) return "";
  try {
    const res = await fetch(`https://${host}/api/v2/connection?include_secrets=true&connector_names=github`, {
      headers: { Accept: "application/json", X_REPLIT_TOKEN: xReplitToken },
    });
    if (!res.ok) return "";
    const item = ((await res.json()) as { items?: { settings?: Record<string, any> }[] }).items?.[0];
    const value = String(item?.settings?.access_token ?? item?.settings?.oauth?.credentials?.access_token ?? "");
    if (value) connectorToken = { value, at: Date.now() };
    return value;
  } catch {
    return "";
  }
}
const PREFIX = "btc";
const DAY_MS = 86_400_000;
const TZ_MS = 4 * 3_600_000; // Dubai
export const ARCHIVE_BACKFILL_DAYS = 35;
const PAGE = 5_000;
const PART_RAW_BYTES = 60 * 1024 * 1024; // raw JSON per part before gzip (keeps each blob well under GitHub's limit)
const MAX_ROWS_PER_TABLE_DAY = 2_000_000;

/** Never exported: people, delivery queues, credentials, caches (names, case-insensitive substrings). */
const EXCLUDE = [
  "user", "subscri", "telegram", "session", "auth", "token", "secret", "password", "payment", "invite", "login",
  "admin", "chat", "api_key", "apikey", "deliver", "outbox", "queue", "cache", "arm_request_trace", "settings",
  "markers", "migration", "drizzle", "backup", "lease", "_state",
];

/** Time column preference (first present wins). */
const TIME_COLUMNS = [
  "detected_at", "opened_at", "signal_at", "cycle_at", "snapshot_at", "observed_at", "logged_at", "recorded_at", "created_at", "captured_at",
  "sampled_at", "entry_timestamp", "ts", "time_ms", "candle_time", "open_time", "time", "updated_at", "applied_at",
];

type Col = { table: string; column: string; type: string };

const dayLabel = (dayStartUtc: number) => new Date(dayStartUtc + TZ_MS).toISOString().slice(0, 10);
/** UTC ms of 00:00 Dubai of the Dubai day containing `ms`. */
const dubaiDayStart = (ms: number) => Math.floor((ms + TZ_MS) / DAY_MS) * DAY_MS - TZ_MS;

async function listTables(): Promise<{ table: string; timeCol: Col | null; hasId: boolean; closedAt: boolean }[]> {
  const { rows } = await pool.query<{ table_name: string; column_name: string; data_type: string }>(
    `SELECT c.table_name, c.column_name, c.data_type
       FROM information_schema.columns c
       JOIN information_schema.tables t ON t.table_schema = c.table_schema AND t.table_name = c.table_name
      WHERE c.table_schema = 'public' AND t.table_type = 'BASE TABLE'`,
  );
  const byTable = new Map<string, Col[]>();
  for (const r of rows) {
    const list = byTable.get(r.table_name) ?? [];
    list.push({ table: r.table_name, column: r.column_name, type: r.data_type });
    byTable.set(r.table_name, list);
  }
  const out: { table: string; timeCol: Col | null; hasId: boolean; closedAt: boolean }[] = [];
  for (const [table, cols] of [...byTable].sort((a, b) => a[0].localeCompare(b[0]))) {
    if (EXCLUDE.some((x) => table.toLowerCase().includes(x))) continue;
    let timeCol: Col | null = null;
    for (const name of TIME_COLUMNS) {
      const c = cols.find((x) => x.column === name);
      if (!c) continue;
      const isTs = c.type.startsWith("timestamp") || c.type === "date";
      const isMs = (c.type === "bigint" || c.type === "numeric" || c.type === "double precision") &&
        (name.endsWith("_ms") || name === "ts" || name === "time" || name === "candle_time" || name === "open_time");
      if (isTs || isMs) { timeCol = c; break; }
    }
    // Owner 2026-12-08: otherwise the first *_at timestamp column, then any timestamp column.
    if (!timeCol) timeCol = cols.find((c) => c.type.startsWith("timestamp") && c.column.endsWith("_at")) ?? cols.find((c) => c.type.startsWith("timestamp")) ?? null;
    const closedAt = cols.some((c) => c.column === "closed_at" && c.type.startsWith("timestamp"));
    out.push({ table, timeCol, hasId: cols.some((c) => c.column === "id" && ["integer", "bigint", "smallint"].includes(c.type)), closedAt });
  }
  return out;
}

function timeExpr(c: Col): string {
  const isTs = c.type.startsWith("timestamp") || c.type === "date";
  return isTs
    ? `"${c.column}"`
    : `to_timestamp(CASE WHEN "${c.column}" > 100000000000 THEN "${c.column}" / 1000.0 ELSE "${c.column}" END)`;
}

function timeWhere(c: Col, from: number, to: number): { sql: string; params: unknown[] } {
  const isTs = c.type.startsWith("timestamp") || c.type === "date";
  // bigint time columns: milliseconds when the values are past year 2001 in ms, else seconds.
  const expr = isTs
    ? `"${c.column}"`
    : `to_timestamp(CASE WHEN "${c.column}" > 100000000000 THEN "${c.column}" / 1000.0 ELSE "${c.column}" END)`;
  return { sql: `${expr} >= $1 AND ${expr} < $2`, params: [new Date(from), new Date(to)] };
}

type FilePart = { path: string; content: Buffer; rows: number };

async function exportTable(
  table: string,
  where: string,
  params: unknown[],
  dir: string,
  opts: { hasId: boolean; narrowExpr: string | null; from: number; to: number; orderCol: string | null },
): Promise<{ parts: FilePart[]; rows: number; sql: string; skipped?: string }> {
  // Owner 2026-12-08 (pattern_decision_snapshots timed out): no count(*) over the whole table. Tables with an id are
  // narrowed to the day's id range by a binary search on the primary key (time grows with id in log tables; ±1 h
  // margin, the time filter still applies), then read in id order with keyset pages.
  let idWhere = "";
  if (opts.hasId && opts.narrowExpr) {
    const mm = (await pool.query<{ lo: string | null; hi: string | null }>(`SELECT min(id)::text AS lo, max(id)::text AS hi FROM "${table}"`)).rows[0];
    if (!mm?.lo || !mm?.hi) return { parts: [], rows: 0, sql: `SELECT * FROM "${table}" WHERE ${where}` };
    const firstAtOrAfter = async (ms: number): Promise<number> => {
      let lo = Number(mm.lo), hi = Number(mm.hi) + 1;
      while (lo < hi) {
        const mid = Math.floor((lo + hi) / 2);
        const r = (await pool.query<{ t: Date | null }>(
          `SELECT ${opts.narrowExpr} AS t FROM "${table}" WHERE id >= $1 ORDER BY id LIMIT 1`, [mid],
        )).rows[0];
        if (!r || r.t == null || new Date(r.t).getTime() >= ms) hi = mid; else lo = mid + 1;
      }
      return lo;
    };
    const a = await firstAtOrAfter(opts.from - 3_600_000);
    const b = await firstAtOrAfter(opts.to + 3_600_000);
    idWhere = ` AND id >= ${a} AND id < ${b}`;
  }
  const sql = `SELECT * FROM "${table}" WHERE (${where})${idWhere}`;
  const parts: FilePart[] = [];
  let chunks: string[] = [];
  let rawBytes = 0;
  let partRows = 0;
  let total = 0;
  const flush = () => {
    if (partRows === 0) return;
    const n = parts.length + 1;
    parts.push({ path: `${dir}/${table}.part${n}.jsonl.gz`, content: gzipSync(chunks.join("")), rows: partRows });
    chunks = []; rawBytes = 0; partRows = 0;
  };
  let lastId: string | null = null;
  for (let offset = 0; ; offset += PAGE) {
    const pageSql: string = opts.hasId
      ? `${sql}${lastId != null ? ` AND id > ${lastId}` : ""} ORDER BY id LIMIT ${PAGE}`
      : `${sql} ORDER BY ${opts.orderCol ? `"${opts.orderCol}"` : "1"} LIMIT ${PAGE} OFFSET ${offset}`;
    const rows = (await pool.query(pageSql, params)).rows as Record<string, unknown>[];
    for (const r of rows) {
      const line = JSON.stringify(r, (_k, v) => (typeof v === "bigint" ? v.toString() : v)) + "\n";
      chunks.push(line); rawBytes += line.length; partRows++; total++;
      if (rawBytes >= PART_RAW_BYTES) flush();
    }
    if (rows.length) lastId = String(rows[rows.length - 1]!.id);
    if (rows.length < PAGE) break;
    if (total > MAX_ROWS_PER_TABLE_DAY) return { parts: [], rows: total, sql, skipped: `too_many_rows:>${MAX_ROWS_PER_TABLE_DAY}` };
  }
  flush();
  // A single part keeps the plain name.
  if (parts.length === 1) parts[0]!.path = `${dir}/${table}.jsonl.gz`;
  return { parts, rows: total, sql };
}

async function gh(path: string, init: RequestInit = {}): Promise<any> {
  const token = await archiveToken();
  const res = await fetch(`https://api.github.com${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      ...(init.headers ?? {}),
    },
  });
  if (!res.ok) throw new Error(`GitHub ${init.method ?? "GET"} ${path}: ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.status === 204 ? null : res.json();
}

/** The archive branch; created from the default branch the first time. */
async function ensureBranch(repo: string, branch: string): Promise<any> {
  try {
    return await gh(`/repos/${repo}/git/ref/heads/${branch}`);
  } catch (err) {
    if (!String((err as Error)?.message ?? err).includes(": 404 ")) throw err;
    const info = await gh(`/repos/${repo}`);
    const base = await gh(`/repos/${repo}/git/ref/heads/${info.default_branch}`);
    await gh(`/repos/${repo}/git/refs`, { method: "POST", body: JSON.stringify({ ref: `refs/heads/${branch}`, sha: base.object.sha }) });
    return await gh(`/repos/${repo}/git/ref/heads/${branch}`);
  }
}

/** One commit with all files of the day (git data API). */
async function pushFiles(files: { path: string; content: Buffer }[], message: string): Promise<string> {
  const repo = archiveRepo();
  const branch = archiveBranch();
  const ref = await ensureBranch(repo, branch);
  const parent = ref.object.sha as string;
  const baseTree = (await gh(`/repos/${repo}/git/commits/${parent}`)).tree.sha as string;
  const tree: { path: string; mode: string; type: string; sha: string }[] = [];
  for (const f of files) {
    const blob = await gh(`/repos/${repo}/git/blobs`, {
      method: "POST",
      body: JSON.stringify({ content: f.content.toString("base64"), encoding: "base64" }),
    });
    tree.push({ path: f.path, mode: "100644", type: "blob", sha: blob.sha });
  }
  const newTree = await gh(`/repos/${repo}/git/trees`, { method: "POST", body: JSON.stringify({ base_tree: baseTree, tree }) });
  const commit = await gh(`/repos/${repo}/git/commits`, {
    method: "POST",
    body: JSON.stringify({ message, tree: newTree.sha, parents: [parent] }),
  });
  await gh(`/repos/${repo}/git/refs/heads/${branch}`, { method: "PATCH", body: JSON.stringify({ sha: commit.sha, force: false }) });
  return commit.sha as string;
}

async function exportDay(dayStart: number): Promise<{ commit: string; files: number; rows: number }> {
  const label = dayLabel(dayStart);
  const dir = `${PREFIX}/${label}`;
  const from = dayStart;
  const to = dayStart + DAY_MS;
  const files: { path: string; content: Buffer }[] = [];
  const manifest: Record<string, unknown> = {
    bot: PREFIX,
    day: label,
    timezone: "Asia/Dubai (UTC+4)",
    windowUtc: [new Date(from).toISOString(), new Date(to).toISOString()],
    exportedAt: new Date().toISOString(),
    tables: {} as Record<string, unknown>,
  };
  const tables = manifest.tables as Record<string, unknown>;
  let total = 0;
  for (const t of await listTables()) {
    try {
      if (!t.timeCol) {
        tables[t.table] = { skipped: "no_time_column" };
        continue;
      }
      const w = timeWhere(t.timeCol, from, to);
      let where = w.sql;
      const params = w.params;
      let timeColumn = t.timeCol.column;
      if (t.closedAt && t.timeCol.column !== "closed_at") {
        // Signals: their start day and their closing day (with the outcome).
        where = `(${w.sql}) OR ("closed_at" >= $1 AND "closed_at" < $2)`;
        timeColumn = `${t.timeCol.column}|closed_at`;
      }
      const r = await exportTable(t.table, where, params, dir, {
        hasId: t.hasId,
        // Signals (closed_at) are read whole — an old signal can close today.
        narrowExpr: t.closedAt ? null : timeExpr(t.timeCol),
        from,
        to,
        orderCol: t.timeCol.column,
      });
      tables[t.table] = { rows: r.rows, timeColumn, sql: r.sql, files: r.parts.map((p) => p.path.split("/").pop()), ...(r.skipped ? { skipped: r.skipped } : {}) };
      files.push(...r.parts);
      total += r.skipped ? 0 : r.rows;
    } catch (err) {
      tables[t.table] = { error: String((err as Error)?.message ?? err).slice(0, 300) };
    }
  }
  files.push({ path: `${dir}/manifest.json`, content: Buffer.from(JSON.stringify(manifest, null, 2)) });
  const commit = await pushFiles(files, `${PREFIX} ${label}: ${total} rows, ${files.length - 1} files`);
  return { commit, files: files.length, rows: total };
}

let running = false;

/** Day folders already in the archive (`<prefix>/YYYY-MM-DD`). */
async function archivedDays(): Promise<Set<string>> {
  const repo = archiveRepo();
  const branch = archiveBranch();
  try {
    const list = (await gh(`/repos/${repo}/contents/${PREFIX}?ref=${branch}`)) as { name: string; type: string }[];
    return new Set(list.filter((x) => x.type === "dir").map((x) => x.name));
  } catch (err) {
    if (String((err as Error)?.message ?? err).includes(": 404 ")) return new Set();
    throw err;
  }
}

/** Exports the oldest missing Dubai day (from ARCHIVE_BACKFILL_DAYS ago up to yesterday); one day per call. */
export async function runDataArchive(now = Date.now()): Promise<void> {
  if (running) return;
  // Production deployment only — the dev workspace (its own DB) never writes to the archive.
  if (process.env.REPLIT_DEPLOYMENT !== "1" && process.env.NODE_ENV !== "production") return;
  if (!(await archiveToken())) {
    logger.warn("Data archive: no GitHub access (Replit GitHub connection / token) — skipped");
    return;
  }
  running = true;
  try {
    const done = await archivedDays();
    const today = dubaiDayStart(now);
    for (let d = today - ARCHIVE_BACKFILL_DAYS * DAY_MS; d < today; d += DAY_MS) {
      if (done.has(dayLabel(d))) continue;
      try {
        const r = await exportDay(d);
        logger.info({ day: dayLabel(d), ...r }, "Data archive: day pushed to GitHub");
      } catch (err) {
        logger.error({ err, day: dayLabel(d) }, "Data archive: day failed (will retry)");
      }
      return; // one day per call
    }
  } catch (err) {
    logger.error({ err }, "Data archive run failed");
  } finally {
    running = false;
  }
}
