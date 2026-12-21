// Runs the website's live payday from the command line, through the same code, with real test USDC:
//   node scripts/live-payday.ts          Chi is fixed before payday
//   node scripts/live-payday.ts --late   Chi is left unready, so the pay is set aside and collected later
import "./env.ts";
import { randomBytes } from "node:crypto";
import { dollars, horizon } from "../lib/chain.ts";
import { NAMES, approveForChi, createDemoVault, demoKeys, openDemoAccounts, step, type Done } from "../lib/server.ts";

const late = process.argv.includes("--late"), session = randomBytes(12).toString("hex"), began = Date.now();
const names = new Map(demoKeys(session).workers.map((w, i) => [w.publicKey(), NAMES[i]]));
const log = (...text: unknown[]) => console.log(`${((Date.now() - began) / 1000).toFixed(0).padStart(3)}s`, ...text);
log("session", session);
log("accounts", await openDemoAccounts(session));
const { hash, vault } = await createDemoVault(session);
log("vault", vault, hash);
let burn: string | undefined, approved = false;
for (let i = 0; i < 90; i++) {
  const { done, vault: v }: { done: Done; vault: Awaited<ReturnType<typeof step>>["vault"] } = await step(vault, session, burn);
  burn = done.pending;
  const a = done.action, who = "worker" in a ? names.get(a.worker) : "";
  if (a.kind !== "wait") log(a.kind, who, "amount" in a ? "$" + dollars(a.amount) : "", done.delivered === undefined ? "" : done.delivered ? "delivered" : "NOT delivered", done.pending ? "left Arc " + done.pending : "", done.hash ?? "", done.error ?? "");
  const paid = v.workers.every((w) => w.nextDue >= 1);
  const chi = v.workers[2];
  if (!approved && chi.rehearsed > 0 && !chi.ready && (late ? paid : v.workers.every((w) => w.rehearsed > 0))) {
    log("Chi approves dollars", await approveForChi(session));
    approved = true;
    continue;
  }
  if (paid && v.workers.every((w) => w.waiting === 0n)) break;
  if (a.kind === "wait") await new Promise((r) => setTimeout(r, 2500));
}
const held = await Promise.all(demoKeys(session).workers.map(async (w) => (await horizon.loadAccount(w.publicKey())).balances.find((b) => "asset_code" in b && b.asset_code === "USDC")?.balance));
log("final balances", held.join(" "));
// Pay plus the test cent, which Chi only gets if the wallet was ready before payday.
const expected = ["0.0600000", "0.0500000", late ? "0.0600000" : "0.0700000"].join(" ");
const ok = held.join(" ") === expected;
console.log(ok ? "PASSED" : `FAILED: expected ${expected}`);
process.exitCode = ok ? 0 : 1;
