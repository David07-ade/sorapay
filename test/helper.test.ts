import { test } from "node:test";
import assert from "node:assert/strict";
import { Keypair } from "@stellar/stellar-sdk";
import { cleanDraft, cleanExplained, fallback, fitTestMoney } from "../lib/helper.ts";

const typedKey = Keypair.random().publicKey(), madeUp = Keypair.random().publicKey();

test("a draft keeps real amounts, a real date and a known schedule", () => {
  const d = cleanDraft({ workers: [{ name: " Ada ", pay: "$40", address: "" }, { name: "Ben", pay: "35.50 USD", address: "" }], first: "2027-01-01T09:00", every: "Week", notes: ["Chi's pay wasn't given."] }, "pay Ada $40 and Ben 35.50");
  assert.deepEqual(d.workers, [{ name: "Ada", pay: "40.00", address: "" }, { name: "Ben", pay: "35.50", address: "" }]);
  assert.equal(d.first, "2027-01-01T09:00");
  assert.equal(d.every, 7);
  assert.deepEqual(d.notes, ["Chi's pay wasn't given."]);
});

test("notes the form already covers are dropped, useful ones are kept", () => {
  const noisy = ["Chi's payday schedule was not given separately", "No Stellar addresses were provided.", "Chi's payment schedule is not specified.", "Every 3 weeks isn't offered, so it's every 2 weeks."];
  assert.deepEqual(cleanDraft({ workers: [], notes: noisy }, "").notes, ["Every 3 weeks isn't offered, so it's every 2 weeks."]);
});

test("a wallet address is kept only if the owner typed it", () => {
  const d = cleanDraft({ workers: [{ name: "Ada", pay: "1", address: typedKey }, { name: "Ben", pay: "1", address: madeUp }], first: "", every: "", notes: [] }, `pay Ada at ${typedKey} and Ben`);
  assert.equal(d.workers[0].address, typedKey);
  assert.equal(d.workers[1].address, "", "an address the model made up must be dropped");
});

test("nonsense from the model is dropped, not passed on", () => {
  const d = cleanDraft({ workers: [{ name: "", pay: "5" }, { name: "Eli", pay: "lots" }, "junk"], first: "next friday", every: "fortnightly-ish", notes: "x" }, "");
  assert.deepEqual(d.workers, [{ name: "Eli", pay: "", address: "" }]);
  assert.equal(d.first, null);
  assert.equal(d.every, null);
  assert.deepEqual(cleanDraft(null, "").workers, []);
  assert.equal(cleanDraft({ workers: Array.from({ length: 40 }, (_, i) => ({ name: `P${i}`, pay: "1" })) }, "").workers.length, 20);
});

test("real-world amounts are shrunk to fit the test money, all by the same factor", () => {
  const LIMIT = 4_500_000n; // $0.45
  const { workers, by } = fitTestMoney([{ name: "Ada", pay: "40.00", address: "" }, { name: "Ben", pay: "35.00", address: "" }, { name: "Chi", pay: "50.00", address: "" }], LIMIT);
  assert.equal(by, 1000);
  assert.deepEqual(workers.map((w) => w.pay), ["0.04", "0.035", "0.05"]);
  assert.equal(fitTestMoney([{ name: "Ada", pay: "0.05", address: "" }], LIMIT).by, 1);
});

test("an explanation only messages the people it was asked about, and every message has the link", () => {
  const stuck = [{ id: "w1", name: "Chi", pay: "0.06", bounced: true, waiting: "" }, { id: "w2", name: "Dee", pay: "0.05", bounced: false, waiting: "" }];
  const e = cleanExplained({ summary: "Chi can't be paid yet.", messages: [{ id: "w1", text: "Hi Chi, tap your link." }, { id: "w9", text: "Hi stranger {link}" }] }, stuck)!;
  assert.equal(e.summary, "Chi can't be paid yet.");
  assert.deepEqual(Object.keys(e.messages).sort(), ["w1", "w2"]);
  assert.ok(Object.values(e.messages).every((m) => m.includes("{link}")));
  assert.equal(cleanExplained({ summary: "" }, stuck), null);
});

test("without the AI there is still a plain explanation and a message", () => {
  const f = fallback({ id: "w1", name: "Chi", pay: "0.06", bounced: true, waiting: "" }, "Friday 2 January");
  assert.match(f.summary, /Chi's wallet can't receive dollars yet, so their test cent bounced/);
  assert.match(f.messages.w1, /\{link\}/);
  assert.match(fallback({ id: "w1", name: "Chi", pay: "0.06", bounced: true, waiting: "0.06" }, "").summary, /\$0\.06 was set aside/);
});
