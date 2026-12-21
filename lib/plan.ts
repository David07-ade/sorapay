// The agent's judgement: given the state of a vault, what should happen next?
//
// This is an ordinary function, not an AI, so the same vault always gets the same answer and every
// case can be tested. The contract then enforces the parts that matter, whatever this returns.
import { TEST_AMOUNT, type VaultState } from "./chain.ts";

/** Rehearse when payday is this close. */
export const REHEARSE_WITHIN = 5 * 86_400;
/** How many paydays the shared test money covers for one vault, so a daily payroll can't use it all up. */
export const FREE_PAYDAYS = 5;
/** A wallet that failed is worth testing again only after its owner has done something. */
export type Wallets = Record<string, "ready" | "not-approved" | "missing">;

export type Action =
  | { kind: "pay"; worker: string; amount: bigint; why: string }
  | { kind: "release"; worker: string; amount: bigint; why: string }
  | { kind: "bring"; amount: bigint; why: string }
  | { kind: "rehearse"; worker: string; why: string }
  | { kind: "ask"; worker: string; why: string }
  | { kind: "wait"; until: number; why: string }
  | { kind: "paused"; why: string };

/** Everything the coming payday needs that the vault doesn't have: pay owed, next pay and tests. */
export function shortfall(v: VaultState): bigint {
  const next = v.workers.reduce((sum, w) => sum + w.pay, 0n);
  const tests = BigInt(v.workers.filter((w) => !(w.ready && w.rehearsed === v.paydaysPassed + 1)).length) * TEST_AMOUNT;
  const missing = next + tests - v.available; // `available` already has everything owed taken off
  return missing > 0n ? missing : 0n;
}

/**
 * Every action that makes sense now, most important first: pay people, then deliver pay that was
 * waiting, then get ready for the next payday.
 */
export function plan(v: VaultState, wallets: Wallets): Action[] {
  const actions: Action[] = [];
  const close = v.nextPayday - v.now <= REHEARSE_WITHIN;

  for (const w of v.workers) {
    if (w.waiting > 0n && wallets[w.address] === "ready") actions.push({ kind: "release", worker: w.address, amount: w.waiting, why: "Their wallet can receive now, so the pay that was set aside can be delivered." });
  }
  if (v.paused) return [...actions, { kind: "paused", why: "The owner has paused the agent." }];

  let spendable = v.available + v.owed - v.workers.reduce((s, w) => s + w.waiting, 0n);
  let short = 0n;
  const pays: Action[] = [];
  for (const w of v.workers) {
    if (w.nextDue >= v.paydaysPassed) continue;
    if (spendable >= w.pay) {
      pays.push({ kind: "pay", worker: w.address, amount: w.pay, why: "Payday has come." });
      spendable -= w.pay;
    } else short += w.pay;
  }
  actions.unshift(...pays);
  // Overdue pay that can't be covered is urgent; the next payday's money matters once it is close.
  const need = shortfall(v);
  if (need > 0n && v.workers.length > 0 && (short > 0n || close)) actions.push({ kind: "bring", amount: need, why: short > 0n ? "Pay is overdue and the vault can't cover it." : "The vault can't cover the next payday yet." });

  if (close) {
    for (const w of v.workers) {
      if (w.ready && w.rehearsed === v.paydaysPassed + 1) continue;
      const failedBefore = !w.ready && w.rehearsed === v.paydaysPassed + 1;
      if (failedBefore && wallets[w.address] !== "ready") actions.push({ kind: "ask", worker: w.address, why: "Their wallet can't receive dollars yet. They need to open their link and approve." });
      else actions.push({ kind: "rehearse", worker: w.address, why: failedBefore ? "They've approved dollars, so it's worth testing again." : "Payday is close and this wallet hasn't been tested." });
    }
  }
  if (!actions.some((a) => a.kind !== "ask")) actions.push({ kind: "wait", until: close ? v.nextPayday : v.nextPayday - REHEARSE_WITHIN, why: close ? "Everything that can be done before payday is done." : "The rehearsal starts five days before payday." });
  return actions;
}
