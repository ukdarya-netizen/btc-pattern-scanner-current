import assert from "node:assert/strict";
import { test } from "node:test";
import { DAY_WARNING_TEXT, ENDED_TEXT, WARNING_TEXT, inDayWarningWindow, inWarningWindow } from "./subscriptionNotices";

const HOUR = 60 * 60 * 1000;
const now = Date.parse("2026-11-20T12:00:00Z");

test("subscription warning windows distinguish one day from three hours before expiry", () => {
  assert.match(DAY_WARNING_TEXT, /примерно через сутки/);
  assert.match(WARNING_TEXT, /примерно через 3 часа/);
  assert.match(ENDED_TEXT, /Подписка закончилась/);
  assert.equal(inDayWarningWindow(new Date(now + 24 * HOUR), now), true);
  assert.equal(inDayWarningWindow(new Date(now + 23 * HOUR), now), false);
  assert.equal(inDayWarningWindow(new Date(now + 25 * HOUR), now), false);
  assert.equal(inWarningWindow(new Date(now + 3 * HOUR), now), true);
  assert.equal(inWarningWindow(new Date(now + 24 * HOUR), now), false);
});
