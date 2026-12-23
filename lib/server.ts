// Server only: the keys, and everything that signs with them.
//
// There is no database. The blockchain is the record of every vault, and the throwaway accounts a live
// demo needs are derived from its session id and a server secret, so nothing has to be stored.
import { createHash, createHmac } from "node:crypto";
import { Address, Asset, BASE_FEE, Keypair, Operation, StrKey, TransactionBuilder, type xdr } from "@stellar/stellar-sdk";
import deployment from "../deployment.json" with { type: "json" };
import { PASSPHRASE, Refused, USDC, USDC_CONTRACT, arg, call, contractAddress, horizon, ledgerTime, readVault, sendOp, soroban, submit, walletStatus, type VaultState } from "./chain.ts";
import { FREE_PAYDAYS, plan, type Action, type Wallets } from "./plan.ts";
import { arcBalance, attestation, burnToStellar, finishOnStellar } from "./bridge.ts";

function secret(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set`);
  return value;
}
export const treasury = () => Keypair.fromSecret(secret("STELLAR_SECRET_KEY"));
const derive = (label: string) => Keypair.fromRawEd25519Seed(createHmac("sha256", secret("STELLAR_SECRET_KEY")).update("sorapay:" + label).digest());
/** The agent for vaults that businesses create. */
export const agentKey = () => derive("agent");
/**
 * Pay the small deposit a new worker's wallet needs, so workers never have to own any coins. There are
 * several, because two approvals from one account at the same moment collide and one has to start over.
 */
export const SPONSORS = 8;
export const sponsorKey = (n: number) => derive(n === 0 ? "sponsor" : `sponsor:${n}`);

export const isSession = (s: unknown): s is string => typeof s === "string" && /^[0-9a-f]{24}$/.test(s);
export const NAMES = ["Ada", "Ben", "Chi"] as const;
/** Demo pay in test dollars: small, so the free test money lasts for many visitors. */
export const DEMO_PAY = [500_000n, 400_000n, 600_000n];
/** Seconds from creating the demo vault to its first payday. */
export const DEMO_PAYDAY_IN = 75;

export function demoKeys(session: string) {
  return { owner: derive(`demo:${session}:owner`), agent: derive(`demo:${session}:agent`), workers: NAMES.map((n) => derive(`demo:${session}:${n}`)) };
}

const demoSalt = (session: string) => createHash("sha256").update(session).digest();
export const demoVault = (session: string) => contractAddress(demoKeys(session).owner.publicKey(), demoSalt(session));

/** A classic transaction signed by several accounts, retried if another request used the same number. */
async function sendClassic(source: Keypair, ops: xdr.Operation[], signers: Keypair[]): Promise<string> {
  for (let attempt = 1; attempt <= 6; attempt++) {
    const tx = ops.reduce((t, op) => t.addOperation(op), new TransactionBuilder(await soroban.getAccount(source.publicKey()), { fee: String(Number(BASE_FEE) * 100), networkPassphrase: PASSPHRASE })).setTimeout(90).build();
    tx.sign(source, ...signers);
    const hash = await submit(tx);
    if (hash !== "clash") return hash;
    await new Promise((r) => setTimeout(r, 700 * attempt + Math.random() * 1500));
  }
  throw new Error("Stellar is busy. Try again in a moment.");
}

/** Demo step 1: accounts for the owner, the agent and three workers. Chi's wallet can't hold dollars yet. */
export async function openDemoAccounts(session: string): Promise<string> {
  const { owner, agent, workers } = demoKeys(session);
  // The owner gets its own start from Stellar's faucet and opens the rest, so visitors who arrive
  // together never wait for one shared account. If the faucet is down, the treasury does it instead.
  const own = await faucet(owner.publicKey());
  const open = (k: Keypair, xlm: string) => Operation.createAccount({ destination: k.publicKey(), startingBalance: xlm });
  return sendClassic(own ? owner : treasury(), [
    ...(own ? [] : [open(owner, "12")]), open(agent, "12"), ...workers.map((w) => open(w, "3")),
    ...workers.slice(0, 2).map((w) => Operation.changeTrust({ asset: USDC, source: w.publicKey() })),
  ], workers.slice(0, 2));
}

/** Ask Stellar's test faucet to open an account. False if it couldn't, or it isn't visible soon. */
async function faucet(address: string): Promise<boolean> {
  const r = await fetch(`https://friendbot.stellar.org?addr=${address}`, { signal: AbortSignal.timeout(20_000) }).catch(() => null);
  if (!r?.ok) return false;
  for (let i = 0; i < 10; i++) {
    if (await soroban.getAccount(address).then(() => true, () => false)) return true;
    await new Promise((f) => setTimeout(f, 800));
  }
  return false;
}

/** Demo step 2: create the vault, with its workers and a payday just over a minute away. */
export async function createDemoVault(session: string): Promise<{ hash: string; vault: string }> {
  const { owner, agent, workers } = demoKeys(session);
  const { hash: tx } = await sendOp(owner, Operation.createCustomContract({
    address: new Address(owner.publicKey()), wasmHash: Buffer.from(deployment.wasmSha256, "hex"), salt: demoSalt(session),
    constructorArgs: [
      arg.address(owner.publicKey()), arg.address(agent.publicKey()), arg.address(USDC_CONTRACT),
      arg.time((await ledgerTime()) + DEMO_PAYDAY_IN), arg.time(30 * 86_400),
      arg.workers(workers.map((w, i) => ({ address: w.publicKey(), pay: DEMO_PAY[i] }))),
    ],
  }));
  return { hash: tx, vault: demoVault(session) };
}

/** In the demo, Chi opens the link and approves dollars. */
export async function approveForChi(session: string): Promise<string> {
  const chi = demoKeys(session).workers[2];
  return sendClassic(chi, [Operation.changeTrust({ asset: USDC })], []);
}

/** Which key may act as this vault's agent, or null if SoraPay isn't its agent. */
export function agentFor(vault: VaultState, session?: string): Keypair | null {
  const candidates = [agentKey(), ...(isSession(session) ? [demoKeys(session).agent] : [])];
  return candidates.find((k) => k.publicKey() === vault.agent) ?? null;
}

export async function walletsOf(v: VaultState): Promise<Wallets> {
  return Object.fromEntries(await Promise.all(v.workers.map(async (w) => [w.address, await walletStatus(w.address)] as const)));
}

export type Done = { action: Action; hash?: string; from?: string; landed?: boolean; delivered?: boolean; pending?: string; error?: string };
/** The most one vault may draw from the shared test money at a time: half a test dollar. */
export const BRING_LIMIT = 5_000_000n;

/**
 * Do one thing from the plan. `burn` finishes a transfer from Arc that already left; the transfer is
 * two steps because Circle has to confirm the first before the second can happen.
 */
export async function act(v: VaultState, action: Action, signer: Keypair, burn?: string): Promise<Done> {
  switch (action.kind) {
    case "pay": case "rehearse": {
      const r = await call(signer, v.id, action.kind, [arg.address(action.worker)]);
      return { action, hash: r.hash, delivered: r.value === true };
    }
    case "release":
      return { action, hash: (await call(signer, v.id, "release", [arg.address(action.worker)])).hash, delivered: true };
    case "bring": {
      if (burn) {
        const signed = await attestation(burn as `0x${string}`, v.id, 20_000);
        return signed ? { action, from: burn, landed: true, hash: (await finishOnStellar(signer, signed)) ?? undefined } : { action, pending: burn };
      }
      if (v.paydaysPassed >= FREE_PAYDAYS && signer.publicKey() === agentKey().publicKey()) return { action, error: `The shared test money covers a vault's first ${FREE_PAYDAYS} paydays. To carry on, send this vault test USDC.` };
      if (action.amount > BRING_LIMIT) return { action, error: "This vault needs more than the shared test money allows. Send it test USDC directly." };
      // Arc counts six decimals to Stellar's seven, so round up, and add what Circle may charge.
      const amount = (action.amount + 9n) / 10n + 1_000n;
      if ((await arcBalance()) > amount + 50_000n) return { action, pending: await burnToStellar(amount, v.id) };
      // The free test dollars on Arc have run out: use the ones already on Stellar, and say so.
      const r = await call(treasury(), USDC_CONTRACT, "transfer", [arg.address(treasury().publicKey()), arg.address(v.id), arg.amount(action.amount)]);
      return { action, hash: r.hash };
    }
    default: return { action };
  }
}

/** Look at a vault, do the most important thing, and report it with the vault as it is afterwards. */
export async function step(id: string, session?: string, burn?: string): Promise<{ done: Done; vault: VaultState; wallets: Wallets }> {
  const v = await readVault(id);
  const signer = agentFor(v, session);
  if (!signer) throw new Error("SoraPay isn't the agent for this vault.");
  const wallets = await walletsOf(v);
  const actions = plan(v, wallets);
  // A transfer that already left Arc is always finished first, even if the vault no longer needs it.
  const next: Action = burn ? (actions.find((a) => a.kind === "bring") ?? { kind: "bring", amount: 0n, why: "Finishing a transfer that already left Arc." })
    : (actions.find((a) => a.kind !== "ask") ?? actions[0]);
  let done: Done;
  try {
    done = await act(v, next, signer, burn);
  } catch (e) {
    if (!(e instanceof Refused)) throw e;
    done = { action: next, error: e.message, hash: e.hash ?? undefined };
  }
  const after = done.hash || done.landed ? await readVault(id) : v;
  return { done, vault: after, wallets };
}

/**
 * Half of the transaction that gets a worker ready: SoraPay pays the deposit, and the worker signs in
 * their own browser to approve dollars. It works even if the worker's account doesn't exist yet.
 */
export async function sponsoredApproval(worker: string): Promise<string | null> {
  const status = await walletStatus(worker);
  if (status === "ready") return null;
  const sponsor = sponsorKey(Math.floor(Math.random() * SPONSORS));
  if ((await walletStatus(sponsor.publicKey())) === "missing") await faucet(sponsor.publicKey());
  const tx = new TransactionBuilder(await horizon.loadAccount(sponsor.publicKey()), { fee: String(Number(BASE_FEE) * 100), networkPassphrase: PASSPHRASE })
    .addOperation(Operation.beginSponsoringFutureReserves({ sponsoredId: worker }));
  if (status === "missing") tx.addOperation(Operation.createAccount({ destination: worker, startingBalance: "0" }));
  const built = tx.addOperation(Operation.changeTrust({ asset: USDC, source: worker }))
    .addOperation(Operation.endSponsoringFutureReserves({ source: worker })).setTimeout(180).build();
  built.sign(sponsor);
  return built.toXDR();
}

/**
 * Test XLM for a wallet's fees. A sponsor account opens a wallet that doesn't exist yet. One that
 * exists but is nearly empty (a wallet whose account SoraPay opened when it approved dollars starts with
 * none) gets a small top-up from a sponsor account. Testnet only, so this is free money.
 */
export async function gas(address: string): Promise<"funded" | "topped-up" | "enough"> {
  const account = await horizon.loadAccount(address).catch((e: { response?: { status?: number } }) => { if (e.response?.status === 404) return null; throw e; });
  // Stellar's faucet is often slow or busy, so a sponsor opens new accounts too: quick and dependable.
  const xlm = account ? Number(account.balances.find((b) => b.asset_type === "native")?.balance ?? 0) : 0;
  if (account && xlm >= GAS_FLOOR) return "enough";
  for (let attempt = 1; attempt <= 4; attempt++) {
    const sponsor = sponsorKey(Math.floor(Math.random() * SPONSORS));
    if ((await walletStatus(sponsor.publicKey())) === "missing") await faucet(sponsor.publicKey());
    const tx = new TransactionBuilder(await horizon.loadAccount(sponsor.publicKey()), { fee: String(Number(BASE_FEE) * 100), networkPassphrase: PASSPHRASE })
      .addOperation(account ? Operation.payment({ destination: address, asset: Asset.native(), amount: GAS_TOP_UP }) : Operation.createAccount({ destination: address, startingBalance: GAS_TOP_UP })).setTimeout(90).build();
    tx.sign(sponsor);
    if ((await submit(tx)) !== "clash") return account ? "topped-up" : "funded";
    if (!account && (await walletStatus(address)) !== "missing") return "funded"; // opened meanwhile
  }
  throw new Error("Stellar is busy. Try again in a moment.");
}
/** Below this many XLM a wallet gets a top-up; creating a payroll costs well under one. */
export const GAS_FLOOR = 5;
const GAS_TOP_UP = "10";

// ---- which vaults the agent looks after, kept on its own Stellar account ----

const PREFIX = "vault:";
export async function watchedVaults(): Promise<string[]> {
  try {
    const { data_attr } = await horizon.loadAccount(agentKey().publicKey());
    return Object.entries(data_attr as Record<string, string>).filter(([k]) => k.startsWith(PREFIX)).map(([, v]) => Buffer.from(v, "base64").toString()).filter((v) => StrKey.isValidContract(v));
  } catch {
    return [];
  }
}
export async function watch(vault: string): Promise<void> {
  const agent = agentKey();
  if ((await walletStatus(agent.publicKey())) === "missing") await faucet(agent.publicKey());
  if ((await watchedVaults()).includes(vault)) return;
  await sendClassic(agent, [Operation.manageData({ name: PREFIX + vault.slice(-12), value: vault })], []);
}
