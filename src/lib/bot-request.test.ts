import assert from "node:assert/strict";
import { test } from "node:test";
import { botSignature, isFromBot } from "./bot-request.ts";
import { fitTitle, sliceWidths } from "./bot-cards.ts";
import { signDiscordLinkToken } from "./steam-auth.ts";

const SECRET = "a-secret-for-the-tests";
const NOW = 1_800_000_000_000;
const headers = (time: string, signature: string) =>
  new Headers({ "x-bot-time": time, "x-bot-signature": signature });

test("accepts what our bot signed", () => {
  // The same input is in discord-bot/src/cards.test.ts, so both sides keep one rule.
  assert.equal(botSignature(SECRET, "1800000000000", "{}"), "MnCVzIs5Zow9z9_0_P61M84PW1vM7t5EGeZyY1ug1_E");
  const body = '{"type":"kos"}';
  assert.equal(isFromBot(headers(String(NOW), botSignature(SECRET, String(NOW), body)), body, SECRET, NOW), true);
});

test("refuses a changed body, another secret, an old message and no signature", () => {
  const time = String(NOW);
  const signed = headers(time, botSignature(SECRET, time, "{}"));
  assert.equal(isFromBot(signed, '{"a":1}', SECRET, NOW), false);
  assert.equal(isFromBot(signed, "{}", "another-secret", NOW), false);
  assert.equal(isFromBot(signed, "{}", SECRET, NOW + 3 * 60_000), false);
  assert.equal(isFromBot(new Headers(), "{}", SECRET, NOW), false);
  assert.equal(isFromBot(signed, "{}", "", NOW), false);
});

test("a /link address can't be used as a signature from the bot", () => {
  const [payload, signature] = signDiscordLinkToken("100000000000000001", SECRET).split(".");
  assert.equal(isFromBot(headers(String(NOW), signature), payload, SECRET, NOW), false);
});

test("wall slices fill the strip and nobody disappears", () => {
  const widths = sliceWidths([1142, 465, 461, 423, 251, 0], 1116);
  assert.equal(Math.round(widths.reduce((a, b) => a + b, 0)), 1116);
  assert.ok(widths[0] > widths[1] && widths[5] === 108);
  assert.deepEqual(sliceWidths([0, 0], 1000), [500, 500]);
  assert.deepEqual(sliceWidths([], 1000), []);
});

test("long titles get smaller, short ones stay at their size", () => {
  assert.equal(fitTitle("Still to buy", 1116, 116), 116);
  assert.ok(fitTitle("Who carries a family with a very long name indeed", 1116, 116) < 60);
  assert.equal(fitTitle("", 1116, 116), 116);
});
