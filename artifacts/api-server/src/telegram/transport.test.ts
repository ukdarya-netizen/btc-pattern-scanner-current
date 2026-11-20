import assert from "node:assert/strict";
import { test } from "node:test";
import { SIGNAL_CHANNEL, sendMessage, sendSignalPhoto, splitSignalCaption, subscriptionCommand, telegramCall, TelegramError } from "./transport";

test("/start subscribes and /stop unsubscribes only in private chats", () => {
  const update = (text: string, type = "private") => ({
    update_id: 1, message: { chat: { id: 123, type }, text },
  });
  assert.equal(subscriptionCommand(update("/start")), "start");
  assert.equal(subscriptionCommand(update("/start@my_bot hello")), "start");
  assert.equal(subscriptionCommand(update("/stop")), "stop");
  assert.equal(subscriptionCommand(update("/start", "group")), null);
  assert.equal(subscriptionCommand(update("/stop", "channel")), null);
  assert.equal(subscriptionCommand(update("hello")), null);
});

test("signals use the requested channel", () => {
  assert.equal(SIGNAL_CHANNEL, "@bitcoinmarginmaster");
});

test("signal photo uses Telegram multipart upload with its caption", async () => {
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.TELEGRAM_BOT_TOKEN;
  let captured: FormData | undefined;
  process.env.TELEGRAM_BOT_TOKEN = "test-only";
  globalThis.fetch = async (_url, init) => {
    captured = init?.body as FormData;
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }));
  };
  try {
    await sendSignalPhoto("123", "BTC test signal");
    assert.equal(captured?.get("chat_id"), "123");
    assert.equal(captured?.get("caption"), "BTC test signal");
    const photo = captured?.get("photo") as File;
    assert.equal(photo.name, "new-signal.jpg");
    assert.equal(photo.type, "image/jpeg");
    assert.ok(photo.size > 0);
    await sendSignalPhoto("123", "Добро пожаловать", "welcome");
    const welcomePhoto = captured?.get("photo") as File;
    assert.equal(captured?.get("caption"), "Добро пожаловать");
    assert.equal(welcomePhoto.name, "welcome.png");
    assert.equal(welcomePhoto.type, "image/png");
    assert.ok(welcomePhoto.size > 0);
    await sendSignalPhoto("123", "Ваша подписка активирована", "subscription-activated");
    const activationPhoto = captured?.get("photo") as File;
    assert.equal(captured?.get("caption"), "Ваша подписка активирована");
    assert.equal(activationPhoto.name, "subscription-activated.png");
    assert.equal(activationPhoto.type, "image/png");
    assert.ok(activationPhoto.size > 0);
    await sendSignalPhoto("123", "Подписка заканчивается через сутки", "subscription-expiring");
    const expiringPhoto = captured?.get("photo") as File;
    assert.equal(captured?.get("caption"), "Подписка заканчивается через сутки");
    assert.equal(expiringPhoto.name, "subscription-expiring.png");
    assert.equal(expiringPhoto.type, "image/png");
    assert.ok(expiringPhoto.size > 0);
    await sendSignalPhoto("123", "Подписка закончилась", "subscription-expired");
    const expiredPhoto = captured?.get("photo") as File;
    assert.equal(captured?.get("caption"), "Подписка закончилась");
    assert.equal(expiredPhoto.name, "subscription-expired.png");
    assert.equal(expiredPhoto.type, "image/png");
    assert.ok(expiredPhoto.size > 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = originalToken;
  }
});

test("take-profit photo uses its matching image asset", async () => {
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.TELEGRAM_BOT_TOKEN;
  let captured: FormData | undefined;
  process.env.TELEGRAM_BOT_TOKEN = "test-only";
  globalThis.fetch = async (_url, init) => {
    captured = init?.body as FormData;
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }));
  };
  try {
    await sendSignalPhoto("123", "Цель 1 достигнута", "take-profit");
    const photo = captured?.get("photo") as File;
    assert.equal(captured?.get("caption"), "Цель 1 достигнута");
    assert.equal(photo.name, "take-profit.jpg");
    assert.ok(photo.size > 0);
    await sendSignalPhoto("123", "Лонг достиг цели", "take-profit-long");
    const longPhoto = captured?.get("photo") as File;
    assert.equal(captured?.get("caption"), "Лонг достиг цели");
    assert.equal(longPhoto.name, "take-profit-long.png");
    assert.equal(longPhoto.type, "image/png");
    assert.ok(longPhoto.size > 0);
    await sendSignalPhoto("123", "Шорт достиг цели", "take-profit-short");
    const shortPhoto = captured?.get("photo") as File;
    assert.equal(captured?.get("caption"), "Шорт достиг цели");
    assert.equal(shortPhoto.name, "take-profit-short.png");
    assert.equal(shortPhoto.type, "image/png");
    assert.ok(shortPhoto.size > 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = originalToken;
  }
});

test("stop-loss photo uses its matching image asset", async () => {
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.TELEGRAM_BOT_TOKEN;
  let captured: FormData | undefined;
  process.env.TELEGRAM_BOT_TOKEN = "test-only";
  globalThis.fetch = async (_url, init) => {
    captured = init?.body as FormData;
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }));
  };
  try {
    await sendSignalPhoto("123", "Стоп-лосс", "stop-loss");
    const photo = captured?.get("photo") as File;
    assert.equal(captured?.get("caption"), "Стоп-лосс");
    assert.equal(photo.name, "stop-loss.png");
    assert.ok(photo.size > 0);
    await sendSignalPhoto("123", "Закрыто по безубытку", "breakeven-stop");
    const breakevenPhoto = captured?.get("photo") as File;
    assert.equal(captured?.get("caption"), "Закрыто по безубытку");
    assert.equal(breakevenPhoto.name, "breakeven-stop.png");
    assert.equal(breakevenPhoto.type, "image/png");
    assert.ok(breakevenPhoto.size > 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = originalToken;
  }
});

test("position-update photo uses its matching image asset", async () => {
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.TELEGRAM_BOT_TOKEN;
  let captured: FormData | undefined;
  process.env.TELEGRAM_BOT_TOKEN = "test-only";
  globalThis.fetch = async (_url, init) => {
    captured = init?.body as FormData;
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }));
  };
  try {
    await sendSignalPhoto("123", "Обновление позиции", "position-update");
    const photo = captured?.get("photo") as File;
    assert.equal(captured?.get("caption"), "Обновление позиции");
    assert.equal(photo.name, "position-update.png");
    assert.equal(photo.type, "image/png");
    assert.ok(photo.size > 0);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = originalToken;
  }
});

test("long signal captions split on a line without dropping content", () => {
  const text = `${"x".repeat(600)}\n${"y".repeat(600)}`;
  const { caption, remainder } = splitSignalCaption(text);
  assert.equal(caption, "x".repeat(600));
  assert.equal(remainder, "y".repeat(600));
  assert.equal(`${caption}\n${remainder}`, text);
  assert.equal(splitSignalCaption("short signal").remainder, "");
});

test("same signal text can be delivered separately to channel and private chat", async () => {
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.TELEGRAM_BOT_TOKEN;
  const calls: object[] = [];
  process.env.TELEGRAM_BOT_TOKEN = "test-only";
  globalThis.fetch = async (_url, init) => {
    calls.push(JSON.parse(String(init?.body)));
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }));
  };
  try {
    await sendMessage(SIGNAL_CHANNEL, "BTC test signal");
    await sendMessage("123", "BTC test signal");
    assert.deepEqual(calls, [
      { chat_id: SIGNAL_CHANNEL, text: "BTC test signal", disable_web_page_preview: true },
      { chat_id: "123", text: "BTC test signal", disable_web_page_preview: true },
    ]);
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = originalToken;
  }
});

test("Telegram API errors expose codes and retry delays, never raw descriptions or URLs", async () => {
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.TELEGRAM_BOT_TOKEN;
  process.env.TELEGRAM_BOT_TOKEN = "test-only";
  globalThis.fetch = async () => new Response(JSON.stringify({
    ok: false, error_code: 429, description: "sensitive provider description",
    parameters: { retry_after: 45 },
  }), { status: 429 });
  try {
    await assert.rejects(telegramCall("sendMessage", {}), (err: unknown) => {
      assert.ok(err instanceof TelegramError);
      assert.equal(err.code, 429);
      assert.equal(err.retryAfter, 45);
      assert.equal(err.message, "Telegram API error 429");
      return true;
    });
    globalThis.fetch = async () => { throw new Error("URL containing test-only token"); };
    await assert.rejects(telegramCall("sendMessage", {}), { message: "Telegram network request failed" });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = originalToken;
  }
});

test("daily, weekly, and monthly reports use their matching images", async () => {
  const { parseReportMark, reportMark } = await import("../stats/reports");
  assert.deepEqual(parseReportMark(`${reportMark("daily")}text`), { kind: "daily", body: "text" });
  assert.deepEqual(parseReportMark("__BTC_REPORT__\nold"), { kind: null, body: "old" });
  assert.equal(parseReportMark("__BTC_MARKET_UPDATE__\nx"), null);
  const { imageFile } = await import("./transport");
  const daily = await imageFile("daily-report");
  assert.ok(daily);
  assert.equal(daily.name, "daily-report.png");
  assert.equal(daily.type, "image/png");
  assert.ok(daily.bytes.length > 0);
  const weekly = await imageFile("weekly-report");
  assert.ok(weekly);
  assert.equal(weekly.name, "weekly-report.png");
  assert.equal(weekly.type, "image/png");
  assert.ok(weekly.bytes.length > 0);
  const monthly = await imageFile("monthly-report");
  assert.ok(monthly);
  assert.equal(monthly.name, "monthly-report.png");
  assert.equal(monthly.type, "image/png");
  assert.ok(monthly.bytes.length > 0);
  const originalFetch = globalThis.fetch;
  const originalToken = process.env.TELEGRAM_BOT_TOKEN;
  let captured: FormData | undefined;
  process.env.TELEGRAM_BOT_TOKEN = "test-only";
  globalThis.fetch = async (_url, init) => {
    captured = init?.body as FormData;
    return new Response(JSON.stringify({ ok: true, result: { message_id: 1 } }));
  };
  try {
    const keyboard = [[{ text: "День", callback_data: "report_daily" }]];
    await sendSignalPhoto("123", "Daily report", "daily-report", keyboard);
    const photo = captured?.get("photo") as File;
    assert.equal(photo.name, "daily-report.png");
    assert.equal(photo.type, "image/png");
    assert.deepEqual(JSON.parse(String(captured?.get("reply_markup"))), { inline_keyboard: keyboard });
    await sendSignalPhoto("123", "Weekly report", "weekly-report", keyboard);
    const weeklyPhoto = captured?.get("photo") as File;
    assert.equal(weeklyPhoto.name, "weekly-report.png");
    assert.equal(weeklyPhoto.type, "image/png");
    assert.deepEqual(JSON.parse(String(captured?.get("reply_markup"))), { inline_keyboard: keyboard });
    await sendSignalPhoto("123", "Monthly report", "monthly-report", keyboard);
    const monthlyPhoto = captured?.get("photo") as File;
    assert.equal(monthlyPhoto.name, "monthly-report.png");
    assert.equal(monthlyPhoto.type, "image/png");
    assert.deepEqual(JSON.parse(String(captured?.get("reply_markup"))), { inline_keyboard: keyboard });
  } finally {
    globalThis.fetch = originalFetch;
    if (originalToken === undefined) delete process.env.TELEGRAM_BOT_TOKEN;
    else process.env.TELEGRAM_BOT_TOKEN = originalToken;
  }
  const legacyLookup = imageFile as unknown as (image: string) => ReturnType<typeof imageFile>;
  assert.equal(await legacyLookup("report-daily"), null);
  assert.equal(await legacyLookup("report-weekly"), null);
  assert.equal(await legacyLookup("report-monthly"), null);
});
