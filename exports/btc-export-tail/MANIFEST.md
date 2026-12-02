# BTC production tail export

Export boundary `T` (UTC): `2026-12-02T05:08:16.167Z`. Every query used this same inclusive upper bound (`<= T`). Production was queried read-only in pages; each result row was serialized as one full JSON object per NDJSON line, then gzip-compressed.

## Filters

- `btc_signals`: all rows with `detected_at <= T`.
- `btc_signal_events`: `created_at > 2026-11-30T09:14:06.649823Z` and `created_at <= T`.
- `btc_decisions`: `cycle_at > 2026-11-30T12:45:08.6Z` and `cycle_at <= T`.
- `btc_market_snapshots`: `candle_close_at > 2026-11-30T12:55:00Z` and `candle_close_at <= T`.
- `btc_candles` `15m`: `open_time > 2026-11-30T12:30:00Z` and `open_time <= T`.
- `btc_candles` `1m`: `open_time > 2026-11-30T12:55:00Z` and `open_time <= T`.

## File counts, time ranges, and hashes

Times are the corresponding filter field listed above. SHA-256 is for the compressed file.

| File | Rows | Min UTC | Max UTC | Compressed bytes | SHA-256 |
|---|---:|---|---|---:|---|
| `btc_signals.ndjson.gz` | 30 | 2026-10-27T16:00:17.409000Z | 2026-12-01T09:15:59.331000Z | 572507 | `b17a0bc8e4de145d0aee7590c9a9dddb5682dc9f545c9c81562de9773b09dbcc` |
| `btc_signal_events.ndjson.gz` | 8 | 2026-11-30T14:54:00.741665Z | 2026-12-01T09:33:39.823559Z | 5493 | `82bfb5c88c45465d43c536c958f813f4d962d0a28e5e96ba55369f1383b952a5` |
| `btc_decisions.ndjson.gz` | 826 | 2026-11-30T13:00:08.630000Z | 2026-12-02T05:00:13.825000Z | 269248 | `b8ecf5a8bfa555d0a7042722621b033c7d4ce7f009419aed49092f32f8d853ba` |
| `btc_market_snapshots.ndjson.gz` | 482 | 2026-11-30T13:00:00.000000Z | 2026-12-02T05:05:00.000000Z | 240547 | `fdea4a1b9feac85ffc6802801fa43cc52b01d6677c29d90f79e9d5f49a9a2f1c` |
| `btc_candles-15m.ndjson.gz` | 161 | 2026-11-30T12:45:00.000000Z | 2026-12-02T04:45:00.000000Z | 4121 | `fea4d34666b3682d8eca72487d43f7e5b74914726a6217412d909c8a3723fae9` |
| `btc_candles-1m.ndjson.gz` | 2413 | 2026-11-30T12:56:00.000000Z | 2026-12-02T05:08:00.000000Z | 52249 | `95472bc1c4cb6c92307dcabe0341b4e4bb0dfddc2300b22e02289865b69ba5fe` |

## Database count and range query

This single read-only `SELECT` calculates `count(*)`, `min`, and `max` for each output file. `$1`–`$6` were bound as parameters, respectively: `T`, events lower bound, decisions lower bound, snapshots lower bound, 15m candles lower bound, and 1m candles lower bound.

```sql
WITH bounds AS (
  SELECT $1::timestamptz AS t, $2::timestamptz AS events_from, $3::timestamptz AS decisions_from,
         $4::timestamptz AS snapshots_from, $5::timestamptz AS candles15_from, $6::timestamptz AS candles1_from
), monthly AS (
  SELECT 'btc_signals'::text AS table_name, NULL::text AS interval, count(*)::bigint AS row_count,
    to_char(min(detected_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS min_time,
    to_char(max(detected_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS max_time
  FROM btc_signals, bounds WHERE detected_at <= bounds.t
  UNION ALL
  SELECT 'btc_signal_events', NULL::text, count(*)::bigint,
    to_char(min(created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    to_char(max(created_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  FROM btc_signal_events, bounds WHERE created_at > bounds.events_from AND created_at <= bounds.t
  UNION ALL
  SELECT 'btc_decisions', NULL::text, count(*)::bigint,
    to_char(min(cycle_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    to_char(max(cycle_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  FROM btc_decisions, bounds WHERE cycle_at > bounds.decisions_from AND cycle_at <= bounds.t
  UNION ALL
  SELECT 'btc_market_snapshots', NULL::text, count(*)::bigint,
    to_char(min(candle_close_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    to_char(max(candle_close_at) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  FROM btc_market_snapshots, bounds WHERE candle_close_at > bounds.snapshots_from AND candle_close_at <= bounds.t
  UNION ALL
  SELECT 'btc_candles', '15m'::text, count(*)::bigint,
    to_char(min(open_time) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    to_char(max(open_time) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  FROM btc_candles, bounds WHERE interval = '15m' AND open_time > bounds.candles15_from AND open_time <= bounds.t
  UNION ALL
  SELECT 'btc_candles', '1m'::text, count(*)::bigint,
    to_char(min(open_time) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    to_char(max(open_time) AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  FROM btc_candles, bounds WHERE interval = '1m' AND open_time > bounds.candles1_from AND open_time <= bounds.t
)
SELECT table_name, interval, row_count, min_time, max_time FROM monthly ORDER BY table_name, interval NULLS FIRST
```

Parameters: `["2026-12-02T05:08:16.167Z", "2026-11-30T09:14:06.649823Z", "2026-11-30T12:45:08.6Z", "2026-11-30T12:55:00Z", "2026-11-30T12:30:00Z", "2026-11-30T12:55:00Z"]`.

Raw output at the export start:

```text
table_name,interval,row_count,min_time,max_time
btc_candles,15m,161,2026-11-30T12:45:00.000000Z,2026-12-02T04:45:00.000000Z
btc_candles,1m,2412,2026-11-30T12:56:00.000000Z,2026-12-02T05:07:00.000000Z
btc_decisions,,826,2026-11-30T13:00:08.630000Z,2026-12-02T05:00:13.825000Z
btc_market_snapshots,,482,2026-11-30T13:00:00.000000Z,2026-12-02T05:05:00.000000Z
btc_signal_events,,8,2026-11-30T14:54:00.741665Z,2026-12-01T09:33:39.823559Z
btc_signals,,30,2026-10-27T16:00:17.409000Z,2026-12-01T09:15:59.331000Z
```

Raw output after the paginated reads:

```text
table_name,interval,row_count,min_time,max_time
btc_candles,15m,161,2026-11-30T12:45:00.000000Z,2026-12-02T04:45:00.000000Z
btc_candles,1m,2413,2026-11-30T12:56:00.000000Z,2026-12-02T05:08:00.000000Z
btc_decisions,,826,2026-11-30T13:00:08.630000Z,2026-12-02T05:00:13.825000Z
btc_market_snapshots,,482,2026-11-30T13:00:00.000000Z,2026-12-02T05:05:00.000000Z
btc_signal_events,,8,2026-11-30T14:54:00.741665Z,2026-12-01T09:33:39.823559Z
btc_signals,,30,2026-10-27T16:00:17.409000Z,2026-12-01T09:15:59.331000Z
```

The 1m candle count rose from 2412 to 2413 between the initial aggregate query and the final check; the additional eligible row has `open_time` `2026-12-02T05:08:00Z`. The final count matches the exported NDJSON row count. These separate paginated reads are not one atomic database snapshot.

## Paged row query

Each page selected the complete row as JSON, base64-encoded it for lossless transport, then decoded it to one NDJSON line before compression. Queries were read-only and used the filters above. Rows were ordered by the table primary key (`id` for signals, events, and decisions; `candle_close_at` for snapshots; `open_time` for candles) with `LIMIT`/`OFFSET`. Page sizes: 10 for the first signals page, then 1 for each remaining signal row; 20 for events, decisions, and snapshots; 500 for 1m candles; 100 for 15m candles. Page results were concatenated by ascending offset.
