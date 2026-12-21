import { test } from "node:test";
import assert from "node:assert/strict";
import { plan, shortfall, REHEARSE_WITHIN, type Wallets } from "../lib/plan.ts";
import { cents, dollars, parseDollars, settle, type VaultState, type WorkerState } from "../lib/chain.ts";

const D = 10_000_000n, MONTH = 30 * 86_400, FIRST = 2_000_000;
const worker = (address: string, change: Partial<WorkerState> = {}): WorkerState => ({ address, pay: 100n * D, nextDue: 0, waiting: 0n, rehearsed: 0, ready: false, ...change });
function vault(now: number, workers: WorkerState[], balance: bigint, change: Partial<VaultState> = {}): VaultState {
  const passed = now < FIRST ? 0 : Math.floor((now - FIRST) / MONTH) + 1;
  return { ...settle({ id: "C", owner: "O", agent: "A", paused: false, firstPayday: FIRST, interval: MONTH, now, nextPayday: FIRST + passed * MONTH, workers }, balance), ...change };
}
const ready = (...names: string[]): Wallets => Object.fromEntries(names.map((n) => [n, "ready"]));
const kinds = (v: VaultState, w: Wallets) => plan(v, w).map((a) => ("worker" in a ? `${a.kind} ${a.worker}` : a.kind));

test("nothing happens until five days before payday", () => {
  const far = vault(FIRST - REHEARSE_WITHIN - 1, [worker("ada")], 0n);
  assert.deepEqual(kinds(far, ready("ada")), ["wait"]);
  assert.deepEqual(plan(far, ready("ada")).at(-1), { kind: "wait", until: FIRST - REHEARSE_WITHIN, why: "The rehearsal starts five days before payday." });
  assert.deepEqual(kinds(vault(FIRST - REHEARSE_WITHIN, [worker("ada")], 0n), ready("ada")), ["bring", "rehearse ada"]);
});

test("it brings exactly what the payday and the tests need", () => {
  const v = vault(FIRST - 60, [worker("ada"), worker("ben", { ready: true, rehearsed: 1 })], 50n * D);
  assert.equal(shortfall(v), 150n * D + 100_000n);
  assert.equal(shortfall(vault(FIRST - 60, [worker("ada")], 1000n * D)), 0n);
});

test("a wallet that failed is asked, not tested over and over, until it has approved", () => {
  const v = vault(FIRST - 60, [worker("chi", { rehearsed: 1 })], 1000n * D);
  assert.deepEqual(kinds(v, { chi: "not-approved" }), ["ask chi", "wait"]);
  assert.deepEqual(kinds(v, { chi: "missing" }), ["ask chi", "wait"]);
  assert.deepEqual(kinds(v, ready("chi")), ["rehearse chi"]);
});

test("a passed rehearsal is not repeated before the same payday, but is before the next one", () => {
  const w = worker("ada", { rehearsed: 1, ready: true });
  assert.deepEqual(kinds(vault(FIRST - 60, [w], 1000n * D), ready("ada")), ["wait"]);
  assert.deepEqual(kinds(vault(FIRST + MONTH - 60, [{ ...w, nextDue: 1 }], 1000n * D), ready("ada")), ["rehearse ada"]);
});

test("on payday, paying people comes before everything else", () => {
  const v = vault(FIRST, [worker("ada"), worker("ben", { nextDue: 1, waiting: 100n * D })], 1000n * D);
  assert.deepEqual(kinds(v, ready("ada", "ben")), ["pay ada", "release ben"]);
});

test("a wallet that isn't ready is still paid on payday, so the contract sets it aside", () => {
  assert.equal(kinds(vault(FIRST, [worker("chi", { rehearsed: 1 })], 1000n * D), { chi: "not-approved" })[0], "pay chi");
});

test("when money is short it pays who it can and brings the rest", () => {
  const v = vault(FIRST, [worker("ada"), worker("ben")], 150n * D);
  const actions = plan(v, ready("ada", "ben"));
  assert.deepEqual(actions.map((a) => a.kind).slice(0, 2), ["pay", "bring"]);
  assert.match(actions[1].why, /overdue/);
});

test("money already set aside for one worker is never spent on another", () => {
  const v = vault(FIRST, [worker("ben", { nextDue: 1, waiting: 100n * D }), worker("ada")], 150n * D);
  assert.ok(!kinds(v, { ada: "ready", ben: "not-approved" }).includes("pay ada"));
});

test("paused: waiting pay is still delivered, and nothing else is done", () => {
  const v = vault(FIRST, [worker("ada"), worker("ben", { nextDue: 1, waiting: D })], 1000n * D, { paused: true });
  assert.deepEqual(kinds(v, ready("ada", "ben")), ["release ben", "paused"]);
});

test("at the very moment payday arrives, a full vault pays and doesn't bring more money", () => {
  const w = [worker("ada", { rehearsed: 1, ready: true }), worker("ben", { rehearsed: 1, ready: true })];
  assert.deepEqual(kinds(vault(FIRST, w, 200n * D), ready("ada", "ben")), ["pay ada", "pay ben"]);
  // Even if the clock was read a second before and the payday count a second after.
  assert.ok(!plan({ ...vault(FIRST, w, 200n * D), now: FIRST - 1 }, ready("ada", "ben")).some((a) => a.kind === "bring"));
});

test("what is owed matches the contract's own example: two missed paydays, then one paid", () => {
  const people = [worker("ada"), worker("ben", { pay: 200n * D })];
  assert.equal(vault(FIRST + MONTH, people, 1000n * D).owed, 600n * D);
  assert.equal(vault(FIRST + MONTH, people, 1000n * D).available, 400n * D);
  assert.equal(vault(FIRST + MONTH, [{ ...people[0], nextDue: 1 }, people[1]], 500n * D).owed, 500n * D);
});

test("an empty payroll just waits", () => assert.deepEqual(kinds(vault(FIRST - 60, [], 0n), {}), ["wait"]));

test("dollars are read and written exactly", () => {
  for (const [text, units] of [["1", D], ["0.05", 500_000n], ["$1,250.5", 12_505_000_000n], ["0.0000001", 1n]] as const) assert.equal(parseDollars(text), units, text);
  for (const text of ["", "0", "-1", "1.2.3", "abc", "1e5", "0.00000001", "NaN"]) assert.equal(parseDollars(text), null, text);
  assert.equal(dollars(500_000n), "0.05");
  assert.equal(dollars(12_505_000_000n), "1,250.50");
  assert.equal(dollars(-2_000_000n), "-0.20");
  assert.equal(dollars(1n), "0.0000001");
  assert.equal(cents(1_610_000n), "0.16");
});
