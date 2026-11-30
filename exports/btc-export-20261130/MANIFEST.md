# MANIFEST — выгрузка Bitcoin Margin Master

## Границы и способ чтения

- Источник: только production read-only replica через управляемый SQL-инструмент. Dev-база не использовалась.
- Формат: одна строка NDJSON на запись; все столбцы переданы через `to_jsonb(row)`, JSONB не обрезан. Файлы разделены по UTC-месяцу; `btc_candles` также разделена по интервалу.
- Выгружены только `btc_signals`, `btc_signal_events`, `btc_decisions`, `btc_market_snapshots`, `btc_candles`. Таблицы пользователей, сброса пароля, Telegram и отчётов не выгружались.
- Производственный SQL-инструмент запрещает `BEGIN`/контроль транзакций и не даёт одного постоянного соединения. По разрешённому постраничному режиму каждый запрос выполнялся отдельно; все запросы — только `SELECT`, без записи в БД. Поэтому единого transaction snapshot нет. Для состава экспорта применены верхние временные границы, перечисленные в параметрах ниже.
- За время выгрузки production продолжал пополняться. Совпадение сумм файлов проверено по отдельным `count(*)` на тех же временных границах; полные таблицы на 13:29:30 UTC уже содержали новые строки после этих границ. Несовпадения указаны явно ниже.

## Состав файлов

| Файл | Таблица | Строк | Минимальное время (UTC) | Максимальное время (UTC) | Байты | SHA-256 |
|---|---|---:|---|---|---:|---|
| `btc_candles-15m-2026-07.ndjson.gz` | `btc_candles (15m)` | 102 | 2026-07-30T22:30:00+00:00 | 2026-07-31T23:45:00+00:00 | 2523 | `8a8427498ebbc3e3f01a05d411c966e6c03b30f9107615f7ba438dff2843e903` |
| `btc_candles-15m-2026-08.ndjson.gz` | `btc_candles (15m)` | 2176 | 2026-08-01T00:00:00+00:00 | 2026-08-31T23:45:00+00:00 | 48029 | `ace68637c93e62ba9dbfe70d49970982fffa11e74644273f27609c7a0361cee2` |
| `btc_candles-15m-2026-09.ndjson.gz` | `btc_candles (15m)` | 2080 | 2026-09-01T00:00:00+00:00 | 2026-09-30T23:45:00+00:00 | 46721 | `1b16c9353effe347813be9c618732bd3df562ee4b392212531b5fc26d2009752` |
| `btc_candles-15m-2026-10.ndjson.gz` | `btc_candles (15m)` | 2576 | 2026-10-01T00:00:00+00:00 | 2026-10-31T23:45:00+00:00 | 57747 | `6900615489f8e23079dc6d07d262f6c2db8cfb2bda472404e8a1f69c8eadc01d` |
| `btc_candles-15m-2026-11.ndjson.gz` | `btc_candles (15m)` | 2835 | 2026-11-01T00:00:00+00:00 | 2026-11-30T12:30:00+00:00 | 64950 | `bf6a57e7b33bbcd50e3c65a850cb7c34d0e23b09e9ccb08b97f9ad1e848cb47c` |
| `btc_candles-1m-2026-10.ndjson.gz` | `btc_candles (1m)` | 30582 | 2026-10-10T18:18:00+00:00 | 2026-10-31T23:59:00+00:00 | 595144 | `c0facfdb6daec91d215b9916b5f207ca3fd5ac2b91004bc5a017311d82225b37` |
| `btc_candles-1m-2026-11.ndjson.gz` | `btc_candles (1m)` | 42536 | 2026-11-01T00:00:00+00:00 | 2026-11-30T12:55:00+00:00 | 850369 | `ce7efce07174d6f5d60376e671e60a52ced8b3f4914116dd0041c858b32ba7d9` |
| `btc_decisions-2026-10.ndjson.gz` | `btc_decisions` | 184 | 2026-10-25T08:00:57.752+00:00 | 2026-10-31T20:00:10.597+00:00 | 25214 | `665298312c4aa4d7f1205ee872d7fa4b0320a407c8589e5021ed260cf59801be` |
| `btc_decisions-2026-11.ndjson.gz` | `btc_decisions` | 11070 | 2026-11-01T00:01:56.268+00:00 | 2026-11-30T12:45:08.6+00:00 | 2947330 | `39138c3324252e0a0c69cd59fe62b16bc3e2b7d9e2457973c2fef48befdba5e7` |
| `btc_market_snapshots-2026-10.ndjson.gz` | `btc_market_snapshots` | 2085 | 2026-10-24T18:15:00+00:00 | 2026-10-31T23:55:00+00:00 | 375238 | `639a523b92ab2cb58b38f149e480a00214e4a4f2ded72711c16c10e9087c6477` |
| `btc_market_snapshots-2026-11.ndjson.gz` | `btc_market_snapshots` | 8230 | 2026-11-01T00:00:00+00:00 | 2026-11-30T12:55:00+00:00 | 2934597 | `8c08af4289c8629ee6d8dcca311531723d832581e06be9a4140c124f8a287838` |
| `btc_signal_events-2026-10.ndjson.gz` | `btc_signal_events` | 4 | 2026-10-27T16:00:17.443084+00:00 | 2026-10-30T00:00:27.731743+00:00 | 438 | `40b264900a20cd8a100267d257def82f8ca164654bc6df1984baaa53deb60f5d` |
| `btc_signal_events-2026-11.ndjson.gz` | `btc_signal_events` | 122 | 2026-11-05T00:00:03.338973+00:00 | 2026-11-30T09:14:06.649823+00:00 | 63185 | `58c449e97640ca077f7b0d6805a9b47c5f06dc03f275fe25e1a95c2c7e76715d` |
| `btc_signals-2026-10.ndjson.gz` | `btc_signals` | 2 | 2026-10-27T16:00:17.409+00:00 | 2026-10-30T00:00:27.682+00:00 | 10093 | `d44dee97a5f53f552b99c0e4591fbc1f321fa4536d9a0b23b9c504c58472a26e` |
| `btc_signals-2026-11.ndjson.gz` | `btc_signals` | 26 | 2026-11-05T00:00:03.313+00:00 | 2026-11-30T02:00:15.244+00:00 | 469138 | `5cf1e255857175608fe26fc97281f01612ef7e33380919c8d8164b045d61d3f3` |

### Сумма строк по таблицам

| Таблица | Строк в выгрузке |
|---|---:|
| `btc_signals` | 28 |
| `btc_signal_events` | 126 |
| `btc_decisions` | 11254 |
| `btc_market_snapshots` | 10315 |
| `btc_candles` | 82887 |

## SQL выгрузки

Каждая страница выполнялась как отдельный запрос. Ниже приведены точные тексты всех использованных шаблонов; JSON-массивы параметров перечисляют фактические значения для каждого вызова в порядке `$1...$N`. Все вызовы из этого раздела возвращали полные страницы и были записаны в соответствующий `.ndjson.gz`.

### Шаблон 1

```sql
SELECT encode(convert_to(COALESCE(json_agg(row_data)::text,'[]'),'UTF8'),'base64') AS payload FROM (SELECT to_jsonb(s) AS row_data FROM btc_signals s WHERE s.detected_at >= $1::timestamptz AND s.detected_at < $2::timestamptz AND s.detected_at <= $3::timestamptz ORDER BY detected_at, id LIMIT $4 OFFSET $5) q
```

### Шаблон 2

```sql
SELECT encode(convert_to(COALESCE(json_agg(row_data)::text,'[]'),'UTF8'),'base64') AS payload FROM (SELECT to_jsonb(e) AS row_data FROM btc_signal_events e WHERE e.created_at >= $1::timestamptz AND e.created_at < $2::timestamptz AND e.created_at <= $3::timestamptz ORDER BY created_at, id LIMIT $4 OFFSET $5) q
```

### Шаблон 3

```sql
SELECT encode(convert_to(COALESCE(json_agg(row_data)::text,'[]'),'UTF8'),'base64') AS payload FROM (SELECT to_jsonb(d) AS row_data FROM btc_decisions d WHERE d.cycle_at >= $1::timestamptz AND d.cycle_at < $2::timestamptz AND d.cycle_at <= $3::timestamptz ORDER BY cycle_at, id LIMIT $4 OFFSET $5) q
```

### Шаблон 4

```sql
SELECT encode(convert_to(COALESCE(json_agg(row_data)::text,'[]'),'UTF8'),'base64') AS payload FROM (SELECT to_jsonb(m) AS row_data FROM btc_market_snapshots m WHERE m.candle_close_at >= $1::timestamptz AND m.candle_close_at < $2::timestamptz AND m.candle_close_at <= $3::timestamptz ORDER BY candle_close_at LIMIT $4 OFFSET $5) q
```

### Шаблон 5

```sql
SELECT encode(convert_to(COALESCE(json_agg(row_data)::text,'[]'),'UTF8'),'base64') AS payload FROM (SELECT to_jsonb(c) AS row_data FROM btc_candles c WHERE c.interval=$1 AND c.open_time >= $2::timestamptz AND c.open_time < $3::timestamptz AND c.open_time <= $4::timestamptz ORDER BY c.open_time LIMIT $5 OFFSET $6) q
```

### Параметры постраничных запросов

Для компактности страницы одного файла сгруппированы по лимиту; перечисленные пары — фактические `[LIMIT, OFFSET]`. Префикс параметров неизменен в пределах файла и указан перед парами.

#### `btc_candles-15m-2026-07.ndjson.gz` — шаблон 5
- Параметры-префикс: `["15m","2026-07-01T00:00:00Z","2026-08-01T00:00:00Z","2026-11-30T12:30:00Z"]`
- `[LIMIT, OFFSET]`: `[[102,0]]`

#### `btc_candles-15m-2026-08.ndjson.gz` — шаблон 5
- Параметры-префикс: `["15m","2026-08-01T00:00:00Z","2026-09-01T00:00:00Z","2026-11-30T12:30:00Z"]`
- `[LIMIT, OFFSET]`: `[[176,2000]]`
- `[LIMIT, OFFSET]`: `[[1000,0],[1000,1000]]`

#### `btc_candles-15m-2026-09.ndjson.gz` — шаблон 5
- Параметры-префикс: `["15m","2026-09-01T00:00:00Z","2026-10-01T00:00:00Z","2026-11-30T12:30:00Z"]`
- `[LIMIT, OFFSET]`: `[[80,2000]]`
- `[LIMIT, OFFSET]`: `[[1000,0],[1000,1000]]`

#### `btc_candles-15m-2026-10.ndjson.gz` — шаблон 5
- Параметры-префикс: `["15m","2026-10-01T00:00:00Z","2026-11-01T00:00:00Z","2026-11-30T12:30:00Z"]`
- `[LIMIT, OFFSET]`: `[[576,2000]]`
- `[LIMIT, OFFSET]`: `[[1000,0],[1000,1000]]`

#### `btc_candles-15m-2026-11.ndjson.gz` — шаблон 5
- Параметры-префикс: `["15m","2026-11-01T00:00:00Z","2026-12-01T00:00:00Z","2026-11-30T12:30:00Z"]`
- `[LIMIT, OFFSET]`: `[[835,2000]]`
- `[LIMIT, OFFSET]`: `[[1000,0],[1000,1000]]`

#### `btc_candles-1m-2026-10.ndjson.gz` — шаблон 5
- Параметры-префикс: `["1m","2026-10-01T00:00:00Z","2026-11-01T00:00:00Z","2026-11-30T12:53:00Z"]`
- `[LIMIT, OFFSET]`: `[[582,30000]]`
- `[LIMIT, OFFSET]`: `[[1000,0],[1000,1000],[1000,2000],[1000,3000],[1000,4000],[1000,5000],[1000,6000],[1000,7000],[1000,8000],[1000,9000],[1000,10000],[1000,11000],[1000,12000],[1000,13000],[1000,14000],[1000,15000],[1000,16000],[1000,17000],[1000,18000],[1000,19000],[1000,20000],[1000,21000],[1000,22000],[1000,23000],[1000,24000],[1000,25000],[1000,26000],[1000,27000],[1000,28000],[1000,29000]]`

#### `btc_candles-1m-2026-11.ndjson.gz` — шаблон 5
- Параметры-префикс: `["1m","2026-11-01T00:00:00Z","2026-12-01T00:00:00Z","2026-11-30T12:53:00Z"]`
- `[LIMIT, OFFSET]`: `[[536,42000]]`
- `[LIMIT, OFFSET]`: `[[1000,0],[1000,1000],[1000,2000],[1000,3000],[1000,4000],[1000,5000],[1000,6000],[1000,7000],[1000,8000],[1000,9000],[1000,10000],[1000,11000],[1000,12000],[1000,13000],[1000,14000],[1000,15000],[1000,16000],[1000,17000],[1000,18000],[1000,19000],[1000,20000],[1000,21000],[1000,22000],[1000,23000],[1000,24000],[1000,25000],[1000,26000],[1000,27000],[1000,28000],[1000,29000],[1000,30000],[1000,31000],[1000,32000],[1000,33000],[1000,34000],[1000,35000],[1000,36000],[1000,37000],[1000,38000],[1000,39000],[1000,40000],[1000,41000]]`

#### `btc_decisions-2026-10.ndjson.gz` — шаблон 3
- Параметры-префикс: `["2026-10-01T00:00:00Z","2026-11-01T00:00:00Z","2026-11-30T12:45:08.6Z"]`
- `[LIMIT, OFFSET]`: `[[84,100]]`
- `[LIMIT, OFFSET]`: `[[100,0]]`

#### `btc_decisions-2026-11.ndjson.gz` — шаблон 3
- Параметры-префикс: `["2026-11-01T00:00:00Z","2026-12-01T00:00:00Z","2026-11-30T12:45:08.6Z"]`
- `[LIMIT, OFFSET]`: `[[20,11050]]`
- `[LIMIT, OFFSET]`: `[[50,1900],[50,1950],[50,2000],[50,2050],[50,2100],[50,2150],[50,2200],[50,2250],[50,2300],[50,2350],[50,2400],[50,2450],[50,2500],[50,2550],[50,2600],[50,2650],[50,2700],[50,2750],[50,2800],[50,2850],[50,2900],[50,2950],[50,3000],[50,3050],[50,3100],[50,3150],[50,3200],[50,3250],[50,3300],[50,3350],[50,3400],[50,3450],[50,3500],[50,3550],[50,3600],[50,3650],[50,3700],[50,3750],[50,3800],[50,3850],[50,3900],[50,3950],[50,4000],[50,4050],[50,4100],[50,4150],[50,4200],[50,4250],[50,4300],[50,4350],[50,4400],[50,4450],[50,4500],[50,4550],[50,4600],[50,4650],[50,4700],[50,4750],[50,4800],[50,4850],[50,4900],[50,4950],[50,5000],[50,5050],[50,5100],[50,5150],[50,5200],[50,5250],[50,5300],[50,5350],[50,5400],[50,5450],[50,5500],[50,5550],[50,5600],[50,5650],[50,5700],[50,5750],[50,5800],[50,5850],[50,5900],[50,5950],[50,6000],[50,6050],[50,6100],[50,6150],[50,6200],[50,6250],[50,6300],[50,6350],[50,6400],[50,6450],[50,6500],[50,6550],[50,6600],[50,6650],[50,6700],[50,6750],[50,6800],[50,6850],[50,6900],[50,6950],[50,7000],[50,7050],[50,7100],[50,7150],[50,7200],[50,7250],[50,7300],[50,7350],[50,7400],[50,7450],[50,7500],[50,7550],[50,7600],[50,7650],[50,7700],[50,7750],[50,7800],[50,7850],[50,7900],[50,7950],[50,8000],[50,8050],[50,8100],[50,8150],[50,8200],[50,8250],[50,8300],[50,8350],[50,8400],[50,8450],[50,8500],[50,8550],[50,8600],[50,8650],[50,8700],[50,8750],[50,8800],[50,8850],[50,8900],[50,8950],[50,9000],[50,9050],[50,9100],[50,9150],[50,9200],[50,9250],[50,9300],[50,9350],[50,9400],[50,9450],[50,9500],[50,9550],[50,9600],[50,9650],[50,9700],[50,9750],[50,9800],[50,9850],[50,9900],[50,9950],[50,10000],[50,10050],[50,10100],[50,10150],[50,10200],[50,10250],[50,10300],[50,10350],[50,10400],[50,10450],[50,10500],[50,10550],[50,10600],[50,10650],[50,10700],[50,10750],[50,10800],[50,10850],[50,10900],[50,10950],[50,11000]]`
- `[LIMIT, OFFSET]`: `[[100,0],[100,100],[100,200],[100,300],[100,400],[100,500],[100,600],[100,700],[100,800],[100,900],[100,1000],[100,1100],[100,1200],[100,1300],[100,1400],[100,1500],[100,1600],[100,1700],[100,1800]]`

#### `btc_market_snapshots-2026-10.ndjson.gz` — шаблон 4
- Параметры-префикс: `["2026-10-01T00:00:00Z","2026-11-01T00:00:00Z","2026-11-30T12:55:00Z"]`
- `[LIMIT, OFFSET]`: `[[85,2000]]`
- `[LIMIT, OFFSET]`: `[[100,0],[100,100],[100,200],[100,300],[100,400],[100,500],[100,600],[100,700],[100,800],[100,900],[100,1000],[100,1100],[100,1200],[100,1300],[100,1400],[100,1500],[100,1600],[100,1700],[100,1800],[100,1900]]`

#### `btc_market_snapshots-2026-11.ndjson.gz` — шаблон 4
- Параметры-префикс: `["2026-11-01T00:00:00Z","2026-12-01T00:00:00Z","2026-11-30T12:55:00Z"]`
- `[LIMIT, OFFSET]`: `[[30,8200]]`
- `[LIMIT, OFFSET]`: `[[50,3300],[50,3350],[50,3400],[50,3450],[50,3500],[50,3550],[50,3600],[50,3650],[50,3700],[50,3750],[50,3800],[50,3850],[50,3900],[50,3950],[50,4000],[50,4050],[50,4100],[50,4150],[50,4200],[50,4250],[50,4300],[50,4350],[50,4400],[50,4450],[50,4500],[50,4550],[50,4600],[50,4650],[50,4700],[50,4750],[50,4800],[50,4850],[50,4900],[50,4950],[50,5000],[50,5050],[50,5100],[50,5150],[50,5200],[50,5250],[50,5300],[50,5350],[50,5400],[50,5450],[50,5500],[50,5550],[50,5600],[50,5650],[50,5700],[50,5750],[50,5800],[50,5850],[50,5900],[50,5950],[50,6000],[50,6050],[50,6100],[50,6150],[50,6200],[50,6250],[50,6300],[50,6350],[50,6400],[50,6450],[50,6500],[50,6550],[50,6600],[50,6650],[50,6700],[50,6750],[50,6800],[50,6850],[50,6900],[50,6950],[50,7000],[50,7050],[50,7100],[50,7150],[50,7200],[50,7250],[50,7300],[50,7350],[50,7400],[50,7450],[50,7500],[50,7550],[50,7600],[50,7650],[50,7700],[50,7750],[50,7800],[50,7850],[50,7900],[50,7950],[50,8000],[50,8050],[50,8100],[50,8150]]`
- `[LIMIT, OFFSET]`: `[[100,0],[100,100],[100,200],[100,300],[100,400],[100,500],[100,600],[100,700],[100,800],[100,900],[100,1000],[100,1100],[100,1200],[100,1300],[100,1400],[100,1500],[100,1600],[100,1700],[100,1800],[100,1900],[100,2000],[100,2100],[100,2200],[100,2300],[100,2400],[100,2500],[100,2600],[100,2700],[100,2800],[100,2900],[100,3000],[100,3100],[100,3200]]`

#### `btc_signal_events-2026-10.ndjson.gz` — шаблон 2
- Параметры-префикс: `["2026-10-01T00:00:00Z","2026-11-01T00:00:00Z","2026-11-30T09:14:06.649823Z"]`
- `[LIMIT, OFFSET]`: `[[4,0]]`

#### `btc_signal_events-2026-11.ndjson.gz` — шаблон 2
- Параметры-префикс: `["2026-11-01T00:00:00Z","2026-12-01T00:00:00Z","2026-11-30T09:14:06.649823Z"]`
- `[LIMIT, OFFSET]`: `[[22,100]]`
- `[LIMIT, OFFSET]`: `[[100,0]]`

#### `btc_signals-2026-10.ndjson.gz` — шаблон 1
- Параметры-префикс: `["2026-10-01T00:00:00Z","2026-11-01T00:00:00Z","2026-11-30T02:00:15.244Z"]`
- `[LIMIT, OFFSET]`: `[[1,0],[1,1]]`

#### `btc_signals-2026-11.ndjson.gz` — шаблон 1
- Параметры-префикс: `["2026-11-01T00:00:00Z","2026-12-01T00:00:00Z","2026-11-30T02:00:15.244Z"]`
- `[LIMIT, OFFSET]`: `[[1,0],[1,1],[1,2],[1,3],[1,4],[1,5],[1,6],[1,7],[1,8],[1,9],[1,10],[1,11],[1,12],[1,13],[1,14],[1,15],[1,16],[1,17],[1,18],[1,19],[1,20],[1,21],[1,22],[1,23],[1,24],[1,25]]`

### Дополнительная выборка свечей

Две записи 1m с 12:54 и 12:55 UTC были добавлены отдельным запросом: первоначальная граница 1m была задана 12:53, а проверка месячных максимумов показала 12:55. Эти 2 строки добавлены в `btc_candles-1m-2026-11.ndjson.gz`.

```sql
SELECT encode(convert_to(COALESCE(json_agg(row_data)::text,'[]'),'UTF8'),'base64') AS payload FROM (SELECT to_jsonb(c) AS row_data FROM btc_candles c WHERE c.interval=$1 AND c.open_time >= $2::timestamptz AND c.open_time < $3::timestamptz AND c.open_time > $4::timestamptz AND c.open_time <= $5::timestamptz ORDER BY c.open_time) q
```

Параметры: `["1m","2026-11-01T00:00:00Z","2026-12-01T00:00:00Z","2026-11-30T12:53:00Z","2026-11-30T12:55:00Z"]`; строк возвращено: 2.

## Сверка счётчиков

Запрос выполнялся одним read-only statement, чтобы значения относились к одному времени проверки. `all` — текущий полный размер production-таблиц; `watermark` — число строк не позже границы, использованной для экспорта.

```sql
SELECT 'all' AS scope, 'btc_signals' AS table_name, count(*) AS n, current_timestamp AS checked_at FROM btc_signals UNION ALL SELECT 'all','btc_signal_events',count(*),current_timestamp FROM btc_signal_events UNION ALL SELECT 'all','btc_decisions',count(*),current_timestamp FROM btc_decisions UNION ALL SELECT 'all','btc_market_snapshots',count(*),current_timestamp FROM btc_market_snapshots UNION ALL SELECT 'all','btc_candles',count(*),current_timestamp FROM btc_candles UNION ALL SELECT 'watermark','btc_signals',count(*),current_timestamp FROM btc_signals WHERE detected_at <= '2026-11-30T02:00:15.244Z'::timestamptz UNION ALL SELECT 'watermark','btc_signal_events',count(*),current_timestamp FROM btc_signal_events WHERE created_at <= '2026-11-30T09:14:06.649823Z'::timestamptz UNION ALL SELECT 'watermark','btc_decisions',count(*),current_timestamp FROM btc_decisions WHERE cycle_at <= '2026-11-30T12:45:08.6Z'::timestamptz UNION ALL SELECT 'watermark','btc_market_snapshots',count(*),current_timestamp FROM btc_market_snapshots WHERE candle_close_at <= '2026-11-30T12:55:00Z'::timestamptz UNION ALL SELECT 'watermark','btc_candles',count(*),current_timestamp FROM btc_candles WHERE (interval='1m' AND open_time <= '2026-11-30T12:55:00Z'::timestamptz) OR (interval='15m' AND open_time <= '2026-11-30T12:30:00Z'::timestamptz) ORDER BY 1,2
```

Сырой вывод:
```text
scope,table_name,n,checked_at
all,btc_candles,82922,2026-11-30 13:29:30.914526+00
all,btc_decisions,11266,2026-11-30 13:29:30.914526+00
all,btc_market_snapshots,10321,2026-11-30 13:29:30.914526+00
all,btc_signal_events,126,2026-11-30 13:29:30.914526+00
all,btc_signals,28,2026-11-30 13:29:30.914526+00
watermark,btc_candles,82887,2026-11-30 13:29:30.914526+00
watermark,btc_decisions,11254,2026-11-30 13:29:30.914526+00
watermark,btc_market_snapshots,10315,2026-11-30 13:29:30.914526+00
watermark,btc_signal_events,126,2026-11-30 13:29:30.914526+00
watermark,btc_signals,28,2026-11-30 13:29:30.914526+00
```

| Таблица | В файлах | На границе экспорта | Полная таблица на проверке | Разница full − files |
|---|---:|---:|---:|---:|
| `btc_signals` | 28 | 28 | 28 | +0 |
| `btc_signal_events` | 126 | 126 | 126 | +0 |
| `btc_decisions` | 11254 | 11254 | 11266 | +12 |
| `btc_market_snapshots` | 10315 | 10315 | 10321 | +6 |
| `btc_candles` | 82887 | 82887 | 82922 | +35 |

Несовпадения указаны без подгонки: на момент проверки в production было ещё **12** записей `btc_decisions`, **6** `btc_market_snapshots` и **35** `btc_candles` с временными отметками позже экспортных границ. На тех же границах суммы строк в файлах совпадают с SQL count. `btc_signals` и `btc_signal_events` совпали с полными таблицами.

### signal_groups

```sql
SELECT pattern_key, direction, live, status, close_reason, count(*) AS n FROM btc_signals GROUP BY pattern_key, direction, live, status, close_reason ORDER BY pattern_key, direction, live, status, close_reason
```

Сырой вывод:
```text
pattern_key,direction,live,status,close_reason,n
d1_breakout_short,short,t,closed,take_profit,1
d1_deviation_long,long,t,closed,stop,1
h4_breakout_short,short,t,closed,breakeven,1
h4_deviation_long,long,t,closed,breakeven,1
h4_deviation_long,long,t,closed,stop,1
lc_long,long,t,closed,breakeven,3
lc_long,long,t,closed,stop,2
lc_long,long,t,closed,take_profit,2
lc_long,long,t,open,,1
lc_short,short,t,closed,stop,3
lc_short,short,t,closed,take_profit,2
lc_short,short,t,open,,1
neon_bounce_1d_long,long,t,closed,breakeven,1
neon_bounce_1d_long,long,t,open,,1
smc_1d_1h_long,long,t,closed,stop,1
smc_1d_30m_long,long,t,closed,stop,1
smc_1d_30m_long,long,t,open,,1
smc_4h_1h_long,long,t,closed,stop,1
smc_4h_1h_short,short,t,closed,take_profit,1
smc_4h_30m_long,long,t,closed,stop,1
smc_4h_30m_short,short,t,closed,take_profit,1
```

### decision_groups

```sql
SELECT pattern_key, direction, decision, count(*) AS n FROM btc_decisions GROUP BY pattern_key, direction, decision ORDER BY pattern_key, direction, decision
```

Сырой вывод:
```text
pattern_key,direction,decision,n
d1_breakout_long,long,rejected,34
d1_breakout_short,short,fired,1
d1_breakout_short,short,rejected,33
d1_deviation_long,long,fired,1
d1_deviation_long,long,rejected,33
d1_deviation_short,short,rejected,34
h4_breakout_long,long,rejected,120
h4_breakout_short,short,fired,1
h4_breakout_short,short,rejected,119
h4_deviation_long,long,fired,2
h4_deviation_long,long,rejected,118
h4_deviation_short,short,rejected,120
lc_long,long,fired,8
lc_long,long,rejected,1921
lc_short,short,fired,6
lc_short,short,rejected,1922
lc_short,short,suppressed,1
neon_bounce_15m_long,long,rejected,178
neon_bounce_15m_short,short,rejected,178
neon_bounce_1d_long,long,fired,2
neon_bounce_1d_long,long,rejected,12
neon_bounce_1d_long,long,suppressed,1
neon_bounce_1d_short,short,rejected,15
neon_bounce_1h_long,long,rejected,45
neon_bounce_1h_short,short,rejected,45
neon_bounce_4h_long,long,rejected,12
neon_bounce_4h_short,short,rejected,12
neon_breakout_15m_long,long,rejected,178
neon_breakout_15m_short,short,rejected,178
neon_breakout_1d_long,long,rejected,15
neon_breakout_1d_short,short,rejected,15
neon_breakout_1h_long,long,rejected,45
neon_breakout_1h_short,short,rejected,45
neon_breakout_4h_long,long,rejected,12
neon_breakout_4h_short,short,rejected,12
smc_1d_1h_long,long,fired,1
smc_1d_1h_long,long,rejected,482
smc_1d_1h_short,short,rejected,483
smc_1d_30m_long,long,fired,2
smc_1d_30m_long,long,rejected,963
smc_1d_30m_short,short,rejected,965
smc_4h_1h_long,long,fired,1
smc_4h_1h_long,long,rejected,482
smc_4h_1h_short,short,fired,1
smc_4h_1h_short,short,rejected,482
smc_4h_30m_long,long,fired,1
smc_4h_30m_long,long,rejected,964
smc_4h_30m_short,short,fired,1
smc_4h_30m_short,short,rejected,964
```

### missing_metrics

```sql
SELECT count(*) FILTER (WHERE metrics->'trajectory' IS NULL OR metrics->'trajectory' = 'null'::jsonb) AS without_trajectory, count(*) FILTER (WHERE metrics->'afterClose' IS NULL OR metrics->'afterClose' = 'null'::jsonb) AS without_after_close FROM btc_signals
```

Сырой вывод:
```text
without_trajectory,without_after_close
4,14
```

## SQL-верификация новых строк после границ

### postcut_decisions

```sql
SELECT count(*) FILTER (WHERE cycle_at > '2026-11-30T12:45:08.6Z'::timestamptz) AS after_watermark, max(cycle_at) AS max_cycle_at FROM btc_decisions
```

Сырой вывод:
```text
after_watermark,max_cycle_at
12,2026-11-30 13:15:23.662+00
```

### postcut_snapshots

```sql
SELECT count(*) FILTER (WHERE candle_close_at > '2026-11-30T12:55:00Z'::timestamptz) AS after_watermark, max(candle_close_at) AS max_candle_close_at FROM btc_market_snapshots
```

Сырой вывод:
```text
after_watermark,max_candle_close_at
6,2026-11-30 13:25:00+00
```

### postcut_candles

```sql
SELECT interval, count(*) FILTER (WHERE open_time > CASE interval WHEN '1m' THEN '2026-11-30T12:55:00Z'::timestamptz WHEN '15m' THEN '2026-11-30T12:30:00Z'::timestamptz END) AS after_watermark, max(open_time) AS max_open_time FROM btc_candles GROUP BY interval ORDER BY interval
```

Сырой вывод:
```text
interval,after_watermark,max_open_time
15m,2,2026-11-30 13:00:00+00
1m,32,2026-11-30 13:27:00+00
```

## Код и локальный diff

- `code-snapshot.tar.gz`: 63624 байт; SHA-256 `174599ab6708c6f843d440efe3edceeaa317783c246de5035c84e66fc401ff50`. Содержит запрошенные `engine`, `tracker`, `config`, `trading` каталоги текущего дерева Replit. В `artifacts/api-server/src/market/` на момент создания не было файлов, соответствующих `snapshot*`; `engine/snapshot.ts` присутствует в архиве.
- `local-diff.patch`: 178049 байт; SHA-256 `dd62b0405c992824cbf281753be203fb093078b2253b3f917655822b2d1e820b`. Содержит `git diff origin/btc-tracking-20261112 --` на исходном чистом дереве; проверено, что совпадает с текущим diff по всему репозиторию за исключением самой папки `exports/`.
- Исходный diff: 75 файлов, 2,151 вставка, 871 удаление; удалённый ref `origin/btc-tracking-20261112` = `2bfe5a6fe6514dfc5d43e9cc63d3280c7c05bd9d`.

## Git и ограничения

- До работы: ветка `btc-tracking-20261112-9449e1b-import`, HEAD `fb8e5c9302cbc602904dbbf8ecd72d3f4741e437`, `git status --porcelain` пустой; `git diff origin/btc-tracking-20261112 --stat` показал 75 файлов.
- После выгрузки: ветка `btc-tracking-20261112-9449e1b-import`, HEAD `f93d4d242b5feb89a87342a2246986bad33449f1`. `main` и `origin/main` оба `25f070333bc49a8afe84fcbbf63b3602563d6334`; изменений вне `exports/`: 0.
- Во время работы Replit создал локальные автоматические checkpoint-коммиты `d05bf01871cbdd13c82fd54ff36c83d101912298` и `f93d4d242b5feb89a87342a2246986bad33449f1`; агент не запускал `git commit` или `git push`. `GitHub Auto Sync` сообщал, что остановлен на текущей ветке, потому что она не `main`; `main`/`origin/main` не менялись.
- Код приложения не редактировался; схему БД не меняли; секреты не читали; тесты и внешние API не запускали; процессы приложения не перезапускали.
- До выгрузки рабочее дерево было чистым. В итоговом `git status --porcelain` изменения находятся только в `exports/`: итоговые файлы выгрузки и удалённые временные страницы экспорта.

## SHA-256 файлов выгрузки

| Файл | SHA-256 |
|---|---|
| `btc_candles-15m-2026-07.ndjson.gz` | `8a8427498ebbc3e3f01a05d411c966e6c03b30f9107615f7ba438dff2843e903` |
| `btc_candles-15m-2026-08.ndjson.gz` | `ace68637c93e62ba9dbfe70d49970982fffa11e74644273f27609c7a0361cee2` |
| `btc_candles-15m-2026-09.ndjson.gz` | `1b16c9353effe347813be9c618732bd3df562ee4b392212531b5fc26d2009752` |
| `btc_candles-15m-2026-10.ndjson.gz` | `6900615489f8e23079dc6d07d262f6c2db8cfb2bda472404e8a1f69c8eadc01d` |
| `btc_candles-15m-2026-11.ndjson.gz` | `bf6a57e7b33bbcd50e3c65a850cb7c34d0e23b09e9ccb08b97f9ad1e848cb47c` |
| `btc_candles-1m-2026-10.ndjson.gz` | `c0facfdb6daec91d215b9916b5f207ca3fd5ac2b91004bc5a017311d82225b37` |
| `btc_candles-1m-2026-11.ndjson.gz` | `ce7efce07174d6f5d60376e671e60a52ced8b3f4914116dd0041c858b32ba7d9` |
| `btc_decisions-2026-10.ndjson.gz` | `665298312c4aa4d7f1205ee872d7fa4b0320a407c8589e5021ed260cf59801be` |
| `btc_decisions-2026-11.ndjson.gz` | `39138c3324252e0a0c69cd59fe62b16bc3e2b7d9e2457973c2fef48befdba5e7` |
| `btc_market_snapshots-2026-10.ndjson.gz` | `639a523b92ab2cb58b38f149e480a00214e4a4f2ded72711c16c10e9087c6477` |
| `btc_market_snapshots-2026-11.ndjson.gz` | `8c08af4289c8629ee6d8dcca311531723d832581e06be9a4140c124f8a287838` |
| `btc_signal_events-2026-10.ndjson.gz` | `40b264900a20cd8a100267d257def82f8ca164654bc6df1984baaa53deb60f5d` |
| `btc_signal_events-2026-11.ndjson.gz` | `58c449e97640ca077f7b0d6805a9b47c5f06dc03f275fe25e1a95c2c7e76715d` |
| `btc_signals-2026-10.ndjson.gz` | `d44dee97a5f53f552b99c0e4591fbc1f321fa4536d9a0b23b9c504c58472a26e` |
| `btc_signals-2026-11.ndjson.gz` | `5cf1e255857175608fe26fc97281f01612ef7e33380919c8d8164b045d61d3f3` |
| `code-snapshot.tar.gz` | `174599ab6708c6f843d440efe3edceeaa317783c246de5035c84e66fc401ff50` |
| `local-diff.patch` | `dd62b0405c992824cbf281753be203fb093078b2253b3f917655822b2d1e820b` |

Архив `exports/btc-export-20261130.zip` включает все файлы этой папки, кроме временных страниц. Его SHA-256 приведён отдельно после создания архива.
