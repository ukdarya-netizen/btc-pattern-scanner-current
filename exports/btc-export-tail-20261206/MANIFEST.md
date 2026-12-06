# Production export tail — 2026-12-06

- Верхняя граница T: `2026-12-06 05:31:56.050917+00` (UTC, один момент для всех таблиц).
- Источник: production PostgreSQL, только read-only SELECT; выгрузка страницами в NDJSON, сжатие gzip.
- Курсоры страниц использованы для предотвращения пропусков между страницами. Значения строк не анализировались.
- Footprint собран по UTC-дням, затем объединён в один файл: сжатый размер 1632184 байт (<25 MB), поэтому дополнительное разбиение не требовалось.

## Файлы

| Файл | Строк | Мин. время (UTC) | Макс. время (UTC) | SHA-256 | Размер, байт |
|---|---:|---|---|---|---:|
| `btc_signals.ndjson.gz` | 35 | 2026-10-27T16:00:17.409Z | 2026-12-05T06:30:11.637Z | `bdc608056285a2a4b3293c1cdd8cbc527dc204cba1ae6ae9bcceca2928df7902` | 691185 |
| `btc_signal_events.ndjson.gz` | 50 | 2026-12-02T21:45:29.379Z | 2026-12-05T10:37:12.992Z | `3fea233524e4833231244b4936d695ea8094de517980e7afbee03498e4d61c60` | 44159 |
| `btc_decisions.ndjson.gz` | 1960 | 2026-12-02T05:15:13.854Z | 2026-12-06T05:30:11.460Z | `b0212af90bb9cd30ee51b1d4bad4109c373900514638d3319091410ba3461824` | 641721 |
| `btc_market_snapshots.ndjson.gz` | 1157 | 2026-12-02T05:10:00.000Z | 2026-12-06T05:30:00.000Z | `1055a21844c3e43837479ba7ecfa863dfcd0c012c4d61169ccaa7d8e15934ede` | 580307 |
| `btc_candles-15m.ndjson.gz` | 387 | 2026-12-02T05:00:00.000Z | 2026-12-06T05:30:00.000Z | `ac12e41a9381ba1534c6cfccce56f5a4e7335a15bccc63654e45d99bed4fcab0` | 9551 |
| `btc_candles-1m.ndjson.gz` | 5784 | 2026-12-02T05:08:00.000Z | 2026-12-06T05:31:00.000Z | `52133425f7f79b2f670c1a7e3a8e143d3e396cb1e2b64741e3ab018ccc7f0088` | 125021 |
| `btc_footprint.ndjson.gz` | 3444 | 2026-12-02T05:55:00.000Z | 2026-12-06T05:30:00.000Z | `5e5718915e64a39f739388d545c44134e519759e3a0168cfcf73f3daff81de98` | 1632184 |

## SQL count queries

В каждом запросе count(*) выполнен в production с теми же временными границами, что и выгрузка. Параметры приведены сразу под запросом; сырой вывод — без обработки.

### `btc_signals.ndjson.gz`

```sql
SELECT count(*) AS count, min(detected_at) AS min_time, max(detected_at) AS max_time FROM btc_signals WHERE detected_at <= $1::timestamptz
```

Параметры: $1 = '2026-12-06 05:31:56.050917+00'

Сырой вывод:

```text
count,min_time,max_time
35,2026-10-27T16:00:17.409Z,2026-12-05T06:30:11.637Z
```

### `btc_signal_events.ndjson.gz`

```sql
SELECT count(*) AS count, min(created_at) AS min_time, max(created_at) AS max_time FROM btc_signal_events WHERE created_at > $1::timestamptz AND created_at <= $2::timestamptz
```

Параметры: $1 = '2026-12-01T09:33:39.823559Z', $2 = '2026-12-06 05:31:56.050917+00'

Сырой вывод:

```text
count,min_time,max_time
50,2026-12-02T21:45:29.379Z,2026-12-05T10:37:12.992Z
```

### `btc_decisions.ndjson.gz`

```sql
SELECT count(*) AS count, min(cycle_at) AS min_time, max(cycle_at) AS max_time FROM btc_decisions WHERE cycle_at > $1::timestamptz AND cycle_at <= $2::timestamptz
```

Параметры: $1 = '2026-12-02T05:00:13.825Z', $2 = '2026-12-06 05:31:56.050917+00'

Сырой вывод:

```text
count,min_time,max_time
1960,2026-12-02T05:15:13.854Z,2026-12-06T05:30:11.460Z
```

### `btc_market_snapshots.ndjson.gz`

```sql
SELECT count(*) AS count, min(candle_close_at) AS min_time, max(candle_close_at) AS max_time FROM btc_market_snapshots WHERE candle_close_at > $1::timestamptz AND candle_close_at <= $2::timestamptz
```

Параметры: $1 = '2026-12-02T05:05:00Z', $2 = '2026-12-06 05:31:56.050917+00'

Сырой вывод:

```text
count,min_time,max_time
1157,2026-12-02T05:10:00.000Z,2026-12-06T05:30:00.000Z
```

### `btc_candles-15m.ndjson.gz`

```sql
SELECT count(*) AS count, min(open_time) AS min_time, max(open_time) AS max_time FROM btc_candles WHERE interval = '15m' AND open_time > $1::timestamptz AND open_time <= $2::timestamptz
```

Параметры: $1 = '2026-12-02T04:45:00Z', $2 = '2026-12-06 05:31:56.050917+00'

Сырой вывод:

```text
count,min_time,max_time
387,2026-12-02T05:00:00.000Z,2026-12-06T05:30:00.000Z
```

### `btc_candles-1m.ndjson.gz`

```sql
SELECT count(*) AS count, min(open_time) AS min_time, max(open_time) AS max_time FROM btc_candles WHERE interval = '1m' AND open_time >= $1::timestamptz AND open_time <= $2::timestamptz
```

Параметры: $1 = '2026-12-02T05:08:00Z', $2 = '2026-12-06 05:31:56.050917+00'

Сырой вывод:

```text
count,min_time,max_time
5784,2026-12-02T05:08:00.000Z,2026-12-06T05:31:00.000Z
```

### `btc_footprint.ndjson.gz`

```sql
SELECT count(*) AS count, min(bar_start) AS min_time, max(bar_start) AS max_time FROM btc_footprint WHERE bar_start <= $1::timestamptz
```

Параметры: $1 = '2026-12-06 05:31:56.050917+00'

Сырой вывод:

```text
count,min_time,max_time
3444,2026-12-02T05:55:00.000Z,2026-12-06T05:30:00.000Z
```
