import { test } from "node:test";
import assert from "node:assert/strict";
import { isBusy, patient, patiently } from "../lib/patient.ts";

const BUSY = { code: -32004, message: "preflight queue full; retry later" }; // exactly what Stellar's server sent
const failing = (times: number, error: unknown) => { let n = 0; return async () => { if (n++ < times) throw error; return n; }; };

test("busy servers are asked again; refusals are not", () => {
  for (const e of [BUSY, new Error("fetch failed"), { response: { status: 504 } }, { response: { status: 429 } }, new Error("Request failed with status code 503")]) assert.equal(isBusy(e), true);
  for (const e of [null, undefined, new Error("Account not found: G..."), { response: { status: 404 } }, new Error("Error(Contract, #2)"), { code: -32602, message: "invalid params" }]) assert.equal(isBusy(e), false);
});
test("it waits out a busy spell", async () => assert.equal(await patiently(failing(3, BUSY), 6, 1), 4));
test("it gives up in the end, in plain words", async () => assert.rejects(patiently(failing(99, BUSY), 3, 1), /very busy/));
test("a real refusal comes straight back", async () => {
  let asked = 0;
  await assert.rejects(patiently(async () => { asked++; throw new Error("Account not found"); }, 6, 1), /not found/);
  assert.equal(asked, 1);
});
test("a server's own internal calls become patient too", async () => {
  class Server { left = 2; async one() { if (this.left-- > 0) throw BUSY; return "ok"; } async two() { return this.one(); } }
  assert.equal(await patient(new Server(), ["one"]).two(), "ok");
});
