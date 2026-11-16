/**
 * Signals to Lucy's Trading Bot (owner 2026-11-14: Bitcoin Margin Master becomes its third connected bot).
 * The same three channels as CAB and Nihilist:
 *   1. entry signal  — POST BTC_TRADING_SIGNAL_URL when a channel (live) trade opens;
 *   2. commands      — POST BTC_TRADING_COMMAND_URL: target 1 (partial close + stop to entry), the close
 *                      (take profit / stop / break-even / holding time), numbered per signal;
 *   3. position sync — GET /api/trading/position-sync here, polled by the bot (routes/tradingSync.ts).
 * Header x-trading-token = BTC_TRADING_TOKEN on all three.
 *
 * No new table (a table the schema does not know would make a publish propose DROP): the messages of a signal are
 * derived from its lifecycle events (btc_signal_events: opened, target_hit, closed — append-only, ordered by id), and
 * the delivery state lives on its `opened` event (detail.trading: how many messages were delivered, attempts, next
 * attempt, last answer). Each message is repeated with the same id until the bot stores it; 400 / 422 stop the
 * signal (quarantined, with the answer). Only signals that opened at most 15 minutes before they are first seen
 * are sent (no backlog of old trades). Fail-closed: no token or URLs = nothing is sent; production only.
 */
import { randomUUID } from "node:crypto";
import { pool } from "@workspace/db";
import { classifyReceipt, backoffMs, inspectReplayResponse, messagesOf, type EventRow, type SignalRow } from "./messages";
export { sourceSignalId } from "./messages";
import { logger } from "../lib/logger";

const INTERVAL_MS = 5_000;
const FRESH_MS = 15 * 60_000;

const signalUrl = () => process.env.BTC_TRADING_SIGNAL_URL?.trim() || null;
const commandUrl = () => process.env.BTC_TRADING_COMMAND_URL?.trim() || null;
export const tradingToken = () => process.env.BTC_TRADING_TOKEN?.trim() || null;
export function relayEnabled(): boolean {
  return Boolean(tradingToken() && signalUrl() && commandUrl()) && process.env.REPLIT_DEPLOYMENT === "1";
}

type Trading = { state: "sending" | "done" | "quarantined" | "skipped_old"; sent: number; attempts: number; nextAt: number; http: number | null; answer: string | null };
export type LucySignalReplayResult = {
  sourceSignalId: string;
  attemptedAt: string;
  deliveryState: "sending" | "stored_confirmed" | "http_unconfirmed" | "rejected" | "unknown";
  httpStatus: number | null;
  contentType: string | null;
  responseKind: "json" | "html" | "text" | "empty" | "network_error";
  acceptedByHttp: boolean;
  storedConfirmed: boolean;
};
export type LucySignalReplayStatus = { attempted: boolean; result: LucySignalReplayResult | null };

export class LucyReplayActionError extends Error {
  constructor(readonly status: number, readonly code: string) {
    super(code);
  }
}

async function setTrading(openedEventId: number, t: Trading): Promise<void> {
  await pool.query(`UPDATE btc_signal_events SET detail = detail || jsonb_build_object('trading', $2::jsonb) WHERE id = $1`, [openedEventId, JSON.stringify(t)]);
}

let delivering = false;

/** Read the owner-only result without exposing the receiver's response body or credentials. */
export async function getLucyReplayStatus(): Promise<LucySignalReplayStatus> {
  const { rows } = await pool.query<{ result: LucySignalReplayResult | null }>(
    `SELECT detail->'lucyReplay' AS result
       FROM btc_signal_events
      WHERE signal_id = 13 AND kind = 'opened'
      LIMIT 1`,
  );
  const result = rows[0]?.result ?? null;
  return { attempted: result !== null, result };
}

/**
 * One owner-triggered send of signal 13 with a fresh receiver ID.
 * It never reopens the BTC history row and never runs in development.
 */
export async function replaySignal13ToLucy(): Promise<LucySignalReplayResult> {
  if (process.env.REPLIT_DEPLOYMENT !== "1") throw new LucyReplayActionError(503, "production_only");
  const url = signalUrl();
  const token = tradingToken();
  if (!url || !token) throw new LucyReplayActionError(503, "signal_relay_not_configured");
  try {
    if (new URL(url).protocol !== "https:") throw new Error("https_required");
  } catch {
    throw new LucyReplayActionError(503, "signal_relay_url_invalid");
  }
  if (delivering) throw new LucyReplayActionError(409, "trading_relay_busy");
  delivering = true;
  try {
    const { rows } = await pool.query<SignalRow & {
      live: boolean;
      status: string;
      close_reason: string | null;
      opened_id: number;
      opened_at: Date;
      opened_detail: Record<string, unknown>;
    }>(
      `SELECT s.id, s.pattern_key, s.direction, s.profile, s.leverage, s.entry_price, s.initial_stop_price, s.targets,
              s.detected_at, s.expires_at, s.live, s.status, s.close_reason,
              e.id AS opened_id, e.created_at AS opened_at, e.detail AS opened_detail
         FROM btc_signals s
         JOIN btc_signal_events e ON e.signal_id = s.id AND e.kind = 'opened'
        WHERE s.id = 13 AND s.live = true AND s.status = 'closed'
          AND s.close_reason = 'breakeven' AND s.pattern_key = 'neon_bounce_1d_long'
        LIMIT 1`,
    );
    const signal = rows[0];
    if (!signal) throw new LucyReplayActionError(409, "signal_13_not_eligible");

    const attemptedAt = new Date().toISOString();
    const replaySourceId = `btc-signal-13-replay-${randomUUID()}`;
    const opened: EventRow = {
      id: signal.opened_id,
      kind: "opened",
      price: signal.entry_price,
      detail: signal.opened_detail ?? {},
      created_at: signal.opened_at,
    };
    const originalMessage = messagesOf(signal, [opened]).find((message) => message.kind === "signal");
    if (!originalMessage) throw new LucyReplayActionError(409, "signal_13_open_event_missing");
    const payload = {
      ...originalMessage.payload,
      sourceSignalId: replaySourceId,
      signalAt: attemptedAt,
      releasedAt: attemptedAt,
    };

    const previousTrading = signal.opened_detail?.trading as Partial<Trading> | undefined;
    const stopOldDelivery: Trading = {
      state: "quarantined",
      sent: typeof previousTrading?.sent === "number" ? previousTrading.sent : 0,
      attempts: typeof previousTrading?.attempts === "number" ? previousTrading.attempts : 0,
      nextAt: 0,
      http: typeof previousTrading?.http === "number" ? previousTrading.http : null,
      answer: "superseded by owner-triggered one-off replay",
    };
    const pending: LucySignalReplayResult = {
      sourceSignalId: replaySourceId,
      attemptedAt,
      deliveryState: "sending",
      httpStatus: null,
      contentType: null,
      responseKind: "empty",
      acceptedByHttp: false,
      storedConfirmed: false,
    };
    const reservation = await pool.query(
      `UPDATE btc_signal_events
          SET detail = coalesce(detail, '{}'::jsonb) || jsonb_build_object('trading', $2::jsonb, 'lucyReplay', $3::jsonb)
        WHERE id = $1 AND NOT (coalesce(detail, '{}'::jsonb) ? 'lucyReplay')
        RETURNING id`,
      [signal.opened_id, JSON.stringify(stopOldDelivery), JSON.stringify(pending)],
    );
    if (!reservation.rowCount) throw new LucyReplayActionError(409, "replay_already_attempted");

    let result: LucySignalReplayResult;
    try {
      const response = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-trading-token": token },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
      const text = await response.text();
      const contentType = response.headers.get("content-type");
      const checked = inspectReplayResponse(response.status, contentType, text, replaySourceId);
      result = {
        sourceSignalId: replaySourceId,
        attemptedAt,
        deliveryState: checked.storedConfirmed
          ? "stored_confirmed"
          : checked.acceptedByHttp
            ? "http_unconfirmed"
            : "rejected",
        httpStatus: response.status,
        contentType,
        responseKind: checked.responseKind,
        acceptedByHttp: checked.acceptedByHttp,
        storedConfirmed: checked.storedConfirmed,
      };
    } catch {
      // A timeout can happen after the receiver stored the signal; never retry this one-off automatically.
      result = { ...pending, deliveryState: "unknown", responseKind: "network_error" };
    }

    try {
      await pool.query(
        `UPDATE btc_signal_events
            SET detail = jsonb_set(coalesce(detail, '{}'::jsonb), '{lucyReplay}', $2::jsonb, true)
          WHERE id = $1`,
        [signal.opened_id, JSON.stringify(result)],
      );
    } catch {
      logger.error({ signalId: 13, responseKind: result.responseKind }, "btc: Lucy replay result could not be saved");
    }
    logger.info({
      signalId: 13,
      sourceSignalId: replaySourceId,
      httpStatus: result.httpStatus,
      responseKind: result.responseKind,
      storedConfirmed: result.storedConfirmed,
    }, "btc: one-off Lucy replay finished");
    return result;
  } finally {
    delivering = false;
  }
}

export async function deliverDue(now = Date.now()): Promise<void> {
  if (delivering || !relayEnabled()) return;
  delivering = true;
  try {
    // Channel signals whose relay is not finished (no state yet, or still sending).
    const { rows: sigs } = await pool.query<SignalRow & { opened_id: number; trading: Trading | null; opened_at: Date }>(
      `SELECT s.id, s.pattern_key, s.direction, s.profile, s.leverage, s.entry_price, s.initial_stop_price, s.targets,
              s.detected_at, s.expires_at, e.id AS opened_id, e.detail->'trading' AS trading, e.created_at AS opened_at
         FROM btc_signals s JOIN btc_signal_events e ON e.signal_id = s.id AND e.kind = 'opened'
        WHERE s.live AND (e.detail->'trading' IS NULL OR e.detail->'trading'->>'state' = 'sending')
        ORDER BY s.id LIMIT 20`,
    );
    for (const s of sigs) {
      let t: Trading = s.trading ?? { state: "sending", sent: 0, attempts: 0, nextAt: 0, http: null, answer: null };
      if (!s.trading && now - s.opened_at.getTime() > FRESH_MS) {
        await setTrading(s.opened_id, { ...t, state: "skipped_old" });
        continue;
      }
      if (t.nextAt > now) continue;
      const { rows: events } = await pool.query<EventRow>(
        "SELECT id, kind, price, detail, created_at FROM btc_signal_events WHERE signal_id = $1 AND kind IN ('opened','target_hit','closed') ORDER BY id", [s.id]);
      const msgs = messagesOf(s, events);
      // Send what is due, in order; stop at the first one the bot did not store.
      while (t.sent < msgs.length) {
        const m = msgs[t.sent]!;
        let status = 0, body: unknown = null, answer = "";
        try {
          const res = await fetch((m.kind === "signal" ? signalUrl() : commandUrl())!, {
            method: "POST", headers: { "Content-Type": "application/json", "x-trading-token": tradingToken()! },
            body: JSON.stringify(m.payload), signal: AbortSignal.timeout(10_000),
          });
          status = res.status;
          answer = (await res.text()).slice(0, 500);
          try { body = JSON.parse(answer); } catch { body = null; }
        } catch (err) {
          answer = err instanceof Error ? err.message.slice(0, 200) : "network_error";
        }
        const r = classifyReceipt(m.kind, status, body, m.id);
        if (r === "delivered") { t = { ...t, sent: t.sent + 1, attempts: 0, nextAt: 0, http: status, answer: null }; continue; }
        const attempts = t.attempts + 1;
        t = r === "quarantined"
          ? { ...t, state: "quarantined", attempts, http: status, answer: `${m.id}: ${answer}` }
          : { ...t, attempts, nextAt: now + backoffMs(attempts), http: status || null, answer: `${m.id}: ${answer}` };
        logger.warn({ id: m.id, status, receipt: r }, "btc: trading bot did not store the message");
        break;
      }
      const finished = t.state === "sending" && t.sent >= msgs.length && events.some((e) => e.kind === "closed");
      await setTrading(s.opened_id, finished ? { ...t, state: "done" } : t);
    }
  } catch (err) {
    logger.warn({ err }, "btc: trading relay pass failed");
  } finally {
    delivering = false;
  }
}

export function startTradingRelay(): void {
  if (!relayEnabled()) {
    logger.info("btc: trading relay off (needs BTC_TRADING_TOKEN, BTC_TRADING_SIGNAL_URL, BTC_TRADING_COMMAND_URL; published deployment)");
    return;
  }
  setInterval(() => void deliverDue(), INTERVAL_MS).unref?.();
}
